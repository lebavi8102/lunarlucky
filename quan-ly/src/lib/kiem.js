/** Phiếu kiểm kho: lưu tạm (in ra đi đếm, ghi dần) → hoàn thành (cân bằng kho) → hủy. */
const db = require('../db');
const kho = require('./kho');
const lo = require('./lo');
const mau = require('./mau');
const { laNgay, ky } = require('./ky');
const { toDate, todayVN } = require('./format');

const TT = { tam: 'Phiếu tạm', xong: 'Đã cân bằng kho', huy: 'Đã hủy' };
const TOI_DA = 2000;
const nem = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const giaCua = (gia, p, han) => { const g = p.loai === 'mon' ? gia.lo(p.id, han) : p.cost_price_si ?? p.cost_price; return g == null ? null : Math.round(g); };

/** lines: [{ id, han, nsx, sl }], sl null = chưa đếm. xong: cân bằng kho, dòng chưa đếm bỏ ra ngoài và giữ nguyên tồn. */
async function luu({ phieu = null, lines, note, by, xong = false, trx: san = null }) {
  let ds = lines.map((l) => ({ id: l.id, han: l.han || null, nsx: laNgay(l.nsx) ? l.nsx : null, sl: l.sl }));
  if (xong) ds = ds.filter((l) => l.sl != null);
  if (!ds.length) return { error: xong ? 'Ghi số đếm được cho ít nhất 1 hàng.' : 'Phiếu chưa có hàng nào.' };
  if (ds.length > TOI_DA) return { error: 'Phiếu quá dài, mỗi phiếu tối đa 2.000 dòng.' };
  if (ds.some((l) => l.sl != null && (!Number.isInteger(l.sl) || l.sl < 0 || l.sl > 100000))) return { error: 'Có dòng số lượng không hợp lệ.' };
  if (ds.some((l) => l.han && !lo.hopLe(l.han))) return { error: 'Có dòng hạn sử dụng không hợp lệ.' };
  if (new Set(ds.map((l) => lo.khoa(l.id, l.han))).size !== ds.length) return { error: 'Có hàng bị trùng dòng cùng hạn sử dụng.' };
  const chu = String(note || '').trim().slice(0, 200) || null;
  if (!san) await kho.dongBoDon();
  const ghi = async (trx) => {
    let ma = phieu;
    if (ma) {
      const cu = await trx('phieu_kiem').where({ phieu: ma }).modify((q) => db.isMysql && q.forUpdate()).first('trang_thai');
      if (!cu) nem('Không tìm thấy phiếu kiểm này.'); if (cu.trang_thai !== 'tam') nem(`Phiếu ${ma} ${cu.trang_thai === 'xong' ? 'đã cân bằng kho' : 'đã hủy'}, không sửa được nữa.`);
    } else {
      const [id] = await trx('phieu_kiem').insert({ phieu: `tam-${Date.now()}-${Math.random()}`.slice(0, 40), ds: '[]', created_by: by || null });
      ma = `KK${String(id).padStart(6, '0')}`; await trx('phieu_kiem').where({ id }).update({ phieu: ma });
    }
    if (xong) for (const l of await mau.loGop(trx, ds)) ds.push({ id: l.id, han: l.han, nsx: null, sl: 0 }); // đếm riêng từng màu thì số cũ ghi gộp về 0
    const sp = new Map((await trx('products').whereIn('id', ds.map((l) => l.id)).select('id', 'loai', 'name', 'cost_price', 'cost_price_si')).map((p) => [p.id, p]));
    for (const l of ds) { const p = sp.get(l.id); if (!p) nem('Có hàng không còn trong danh sách.'); if (p.loai !== 'mon' && l.han) nem(`${p.name} không ghi hạn sử dụng, chỉ ghi cho món lẻ.`); }
    if (xong) {
      const gia = await lo.gia([...sp.keys()], trx);
      const r = await kho.ghiPhieu({ loai: 'kiem', lines: ds.map((l) => ({ productId: l.id, qty: l.sl, han: l.han })), note: chu, by, trx, ma }); if (r.error) nem(r.error);
      ds = ds.map((l) => ({ ...l, ton: r.truoc.get(lo.khoa(l.id, l.han)), gia: giaCua(gia, sp.get(l.id), l.han) }));
    }
    await trx('phieu_kiem').where({ phieu: ma }).update({ ds: JSON.stringify(ds), note: chu, ...(xong ? { trang_thai: 'xong', xong_by: by || null, xong_luc: new Date() } : {}) });
    return { phieu: ma };
  };
  if (san) return ghi(san);
  try { return await db.transaction(ghi); } catch (err) { if (err.nguoiDung) return { error: err.message }; throw err; }
}

/** Hủy: phiếu tạm thì bỏ, phiếu đã cân bằng thì trả tồn về như trước (hàng đã kiểm lại sau đó giữ nguyên). */
async function huy(phieu, by) {
  try {
    return await db.transaction(async (trx) => {
      const p = await trx('phieu_kiem').where({ phieu }).modify((q) => db.isMysql && q.forUpdate()).first();
      if (!p || p.trang_thai === 'huy') nem('Phiếu này không có hoặc đã hủy.');
      let giu = [];
      if (p.trang_thai === 'xong') {
        const ids = [...new Set(JSON.parse(p.ds).map((l) => l.id))];
        if (db.isMysql) await trx('products').whereIn('id', ids).orderBy('id').forUpdate().select('id');
        giu = await kho.daoPhieu(trx, phieu, by);
        const am = (await lo.tonLo(ids, trx)).find((l) => l.ton < 0);
        if (am) nem(`${(await trx('products').where({ id: am.id }).first('name')).name} của phiếu này đã dùng ${-am.ton} cái, không hủy được.`);
      }
      await trx('phieu_kiem').where({ phieu }).update({ trang_thai: 'huy' });
      return { giu, tam: p.trang_thai === 'tam' };
    });
  } catch (err) { if (err.nguoiDung) return { error: err.message }; throw err; }
}

/** Phiếu kèm từng dòng: tồn, thực tế, lệch, giá trị lệch và các số tổng. */
async function chiTiet(ds) {
  const doc = ds.map((p) => ({ ...p, ds: JSON.parse(p.ds) })); const tam = doc.some((p) => p.trang_thai !== 'xong');
  const [sp, lots, tong, gia] = await Promise.all([
    db('products').select('id', 'sku', 'name', 'don_vi', 'nhom', 'loai', 'cost_price', 'cost_price_si').then((x) => new Map(x.map((p) => [p.id, p]))),
    tam ? lo.tonLo().then((x) => new Map(x.map((l) => [lo.khoa(l.id, l.han), l.ton]))) : new Map(),
    tam ? db('kho_so').groupBy('product_id').select('product_id').sum({ n: 'delta' }).then((x) => new Map(x.map((l) => [l.product_id, Number(l.n)]))) : new Map(), tam ? lo.gia() : null,
  ]);
  return doc.map((p) => {
    const dong = p.ds.map((l) => {
      const h = sp.get(l.id) || { name: 'Hàng đã xóa', loai: 'mon' }; const ton = l.ton ?? (h.loai === 'mon' ? lots.get(lo.khoa(l.id, l.han)) : tong.get(l.id)) ?? 0;
      const lech = l.sl == null ? null : l.sl - ton; const g = l.ton == null && gia && h.id ? giaCua(gia, h, l.han) : l.gia ?? null;
      return { ...l, ma: h.sku || '', ten: h.name, dvt: h.don_vi || '', nhom: h.nhom || '', loai: h.loai, ton, lech, gt: lech == null || g == null ? null : lech * g };
    });
    const cong = (f) => dong.reduce((t, l) => t + (f(l) || 0), 0);
    return { ...p, dong, thucTe: cong((l) => l.sl), lech: cong((l) => l.lech), tang: cong((l) => Math.max(0, l.lech)), giam: cong((l) => Math.min(0, l.lech)), gtTang: cong((l) => Math.max(0, l.gt)), gtGiam: cong((l) => Math.min(0, l.gt)), chuaDem: dong.filter((l) => l.sl == null).length };
  });
}
async function danhSach({ q = '', tt = '', kyXem = '', limit = 200 } = {}) {
  let rows = await db('phieu_kiem').modify((s) => { if (q) s.where('phieu', 'like', `%${q}%`); if (tt) s.where({ trang_thai: tt }); else s.whereNot({ trang_thai: 'huy' }); }).orderBy('id', 'desc').limit(limit);
  if (kyXem) { const r = ky(kyXem); rows = rows.filter((p) => { const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(toDate(p.created_at)); return d >= r.from && d <= (r.to || todayVN()); }); }
  return chiTiet(rows);
}
const mot = async (phieu) => { const p = await db('phieu_kiem').where({ phieu: String(phieu) }).first(); return p ? (await chiTiet([p]))[0] : null; };

module.exports = { TT, TOI_DA, luu, huy, danhSach, mot };
