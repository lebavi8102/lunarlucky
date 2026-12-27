/** Hàng mới về, hai người ghi chung một phiếu nhập: người nhận hàng ghi món, số lượng, hạn (vào kho ngay, chưa có giá);
 *  chủ cửa hàng mở phiếu đó điền giá, nhà cung cấp, tiền trả (tiền vào sổ, hàng không cộng vào kho lần nữa). */
const crypto = require('crypto');
const db = require('../db');
const kho = require('./kho');
const lo = require('./lo');
const mau = require('./mau');
const tb = require('./thong-bao');
const { todayVN } = require('./format');

const nem = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const bay = async (f) => { try { return await f(); } catch (err) { if (err.nguoiDung) return { error: err.message }; throw err; } };
const khoaDong = (q) => q.modify((x) => db.isMysql && x.forUpdate());
const COT = ['id', 'product_id', 'han_dung', 'delta', 'gia_nhap', 'note', 'created_by', 'created_at'];
const dongCua = (q, phieu) => q('kho_so').where({ phieu, loai: 'nhap' }).where('delta', '>', 0).orderBy('id').select(COT);
const khoaLo = (d) => lo.khoa(d.product_id, d.han_dung);
/** Dấu của các dòng trong phiếu: hai người cùng mở một phiếu thì người lưu sau biết phiếu đã đổi, không đè lên nhau. */
const dau = (dong) => crypto.createHash('sha1').update(dong.map((d) => [d.product_id, d.han_dung || '', d.delta, d.gia_nhap ?? ''].join('|')).sort().join()).digest('hex').slice(0, 12);

/** Danh sách gửi lên có đúng như phiếu đang ghi không (không kể giá). */
const nhuCu = (dong, lines) => { const [a, b] = [dong.map((d) => `${khoaLo(d)}:${d.delta}`), lines.map((l) => `${lo.khoa(l.productId, l.han)}:${l.qty}`)].map((x) => x.sort().join()); return a === b; };

/** Còn mở lại để điền giá được không: chưa hủy, chưa ghi nhà cung cấp. Người không được xem giá thì chỉ mở phiếu chưa ai ghi giá. */
const suaDuoc = (x, von) => !!x.nhap && !x.nhap.da_huy && !x.nhap.ncc_id && (von || x.dong.every((d) => d.gia_nhap == null));

/** Các phiếu chờ điền giá, mới nhất đứng trước. cua: chỉ phiếu người này ghi mà chưa ai điền giá (để người nhận hàng sửa lại số). */
async function choGia(cua = null) {
  const thieu = db('kho_so').where({ loai: 'nhap' }).whereNull('gia_nhap').where('delta', '>', 0).whereNotNull('phieu').select('phieu');
  const ds = await db('phieu_nhap').where({ da_huy: false }).whereNull('ncc_id').whereIn('phieu', thieu).orderBy('id', 'desc').limit(50).pluck('phieu'); if (!ds.length) return [];
  const rows = await db('kho_so').whereIn('phieu', ds).where({ loai: 'nhap' }).where('delta', '>', 0).orderBy('id').select('phieu', ...COT);
  return ds.map((phieu) => { const dong = rows.filter((r) => r.phieu === phieu); const [d] = dong; return { phieu, dong, luc: d.created_at, nguoi: d.created_by || '', note: d.note || '', soMon: new Set(dong.map((r) => r.product_id)).size, sl: dong.reduce((t, r) => t + r.delta, 0), ban: dau(dong) }; })
    .filter((p) => !cua || (p.nguoi === cua && p.dong.every((d) => d.gia_nhap == null)));
}

const tin = (lines, note) => ({ ten: `Hàng mới về: ${new Set(lines.map((l) => l.productId)).size} mặt hàng`, chu: `Số lượng ${tb.so(lines.reduce((t, l) => t + l.qty, 0))}, chờ điền giá${note ? `\n${note}` : ''}` });
const gonChu = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 200);
/** Món ghi hạn lần đầu thì từ nay theo dõi hạn. */
const nhoHan = (trx, lines) => { const ids = lines.filter((l) => lo.ngay(l.han)).map((l) => l.productId); return ids.length ? trx('products').whereIn('id', ids).where({ loai: 'mon', co_han: false }).update({ co_han: true }) : 0; };

/** Người nhận hàng bấm Xong. khoa: mã riêng của lần ghi này; mạng rớt rồi bấm lại thì vẫn là phiếu cũ, kho không cộng hai lần. → { phieu, giu } */
const ghi = ({ lines: goc, note, by, khoa }) => bay(async () => {
  const lines = await mau.dungMa(db, goc);
  const ma = String(khoa || ''); if (!/^[a-z0-9-]{8,40}$/.test(ma)) nem('Chưa ghi được. Tải lại trang rồi bấm Xong lần nữa.');
  const cuaKhoa = async () => (await db('da_nhac').where('khoa', 'like', `vp:${ma}:%`).first('khoa'))?.khoa.split(':')[2]; const chu = gonChu(note);
  /** Lần ghi này đã vào kho từ trước (mạng rớt nên máy chưa biết): giống hệt thì thôi, có đổi thì sửa phiếu đó. */
  const lanTruoc = async (phieu) => (nhuCu(await dongCua(db, phieu), lines) ? { phieu, giu: [] } : sua({ phieu, lines, note: chu, by }));
  const co = await cuaKhoa(); if (co) return lanTruoc(co);
  await kho.dongBoDon(); let r;
  try {
    r = await db.transaction(async (trx) => {
      await trx('da_nhac').insert({ khoa: `ve:${ma}`, created_at: new Date() });
      const x = await kho.ghiPhieu({ loai: 'nhap', lines, note: chu, by, trx, khongHan: true }); if (x.error) nem(x.error);
      await nhoHan(trx, lines); await trx('da_nhac').insert({ khoa: `vp:${ma}:${x.phieu}`, created_at: new Date() }); return x;
    });
  } catch (e) { const da = /unique|duplicate/i.test(e.message) && await cuaKhoa(); if (da) return lanTruoc(da); throw e; } // hai lần bấm tới cùng lúc
  await db('da_nhac').where((q) => q.where('khoa', 'like', 've:%').orWhere('khoa', 'like', 'vp:%')).where('created_at', '<', new Date(Date.now() - 7 * 86400000)).del();
  await tb.ghi('nhap_cho', { ...tin(lines, chu), href: `/nhap-hang/${r.phieu}/gia`, by }); return { phieu: r.phieu, giu: [] };
});

/** Đổi phiếu chưa ghi nhà cung cấp. Không có tien: người nhận hàng sửa số mình đã ghi (cua: tên người đó). Có tien { nccId, layHd, giam, tra, cach }: điền giá.
 *  Dòng cũ giữ nguyên chỗ trong sổ kho, chỉ đổi số. Lô đã kiểm sau khi hàng về thì tồn giữ đúng số đếm được (giu: các món đó). ban: dấu của phiếu lúc mở ra. */
const sua = ({ phieu, ban = null, lines: goc, note, by, tien = null, cua = null }) => bay(async () => {
  const lines = await mau.dungMa(db, goc);
  const luc0 = await dongCua(db, phieu); if (!luc0.length) nem('Không tìm thấy phiếu này.');
  const s = await kho.soatPhieu({ loai: 'nhap', lines, cu: new Set(luc0.map(khoaLo)), khongHan: !tien, ...(tien || {}) }); if (s.error) nem(s.error);
  await kho.dongBoDon(); const chu = gonChu(note); const ids = [...new Set([...luc0.map((d) => d.product_id), ...lines.map((l) => l.productId)])];
  const giu = await db.transaction(async (trx) => {
    if (db.isMysql) await trx('products').whereIn('id', ids).orderBy('id').forUpdate().select('id');
    const n = await khoaDong(trx('phieu_nhap').where({ phieu })).first(); if (!n || n.da_huy) nem(`Phiếu ${phieu} đã hủy.`); const cu = await dongCua(trx, phieu);
    if (n.ncc_id || (!tien && cu.some((d) => d.gia_nhap != null))) nem(tien ? `Phiếu ${phieu} đã ghi tiền rồi.` : 'Phiếu này đã điền giá rồi. Cần sửa số thì báo chủ cửa hàng.');
    if (cua && cu[0].created_by !== cua) nem('Phiếu này do người khác ghi.');
    if ((ban && dau(cu) !== ban && (tien || !nhuCu(cu, lines))) || cu.some((d) => !ids.includes(d.product_id))) nem('Phiếu này vừa được sửa ở máy khác. Xem lại số lượng rồi lưu.');
    const ten = new Map((await trx('products').whereIn('id', ids).select('id', 'name', 'loai')).map((p) => [p.id, p])); const moi = new Map(lines.map((l) => [lo.khoa(l.productId, l.han), l])); const doi = [];
    for (const d of cu) {
      const l = moi.get(khoaLo(d)); moi.delete(khoaLo(d)); if (!l) { await trx('kho_so').where({ id: d.id }).del(); doi.push({ id: d.product_id, han: d.han_dung, d: -d.delta, sl: 0 }); continue; }
      if (l.qty !== d.delta) doi.push({ id: d.product_id, han: d.han_dung, d: l.qty - d.delta, sl: l.qty }); await trx('kho_so').where({ id: d.id }).update({ delta: l.qty, note: chu || null, ...(tien ? { gia_nhap: l.giaNhap ?? null, giam_dong: l.giamDong || null } : {}) });
    }
    for (const l of moi.values()) {
      const han = l.han || null; await mau.bat(trx, [l.productId]); await trx('kho_so').insert({ product_id: l.productId, loai: 'nhap', delta: l.qty, phieu, han_dung: han, gia_nhap: tien ? l.giaNhap ?? null : null, giam_dong: (tien && l.giamDong) || null, note: chu || null, created_by: cu[0].created_by, created_at: cu[0].created_at });
      doi.push({ id: l.productId, han, d: l.qty, sl: l.qty, them: true });
    }
    // Đã đếm lại sau khi hàng về thì số đếm là số thật: phần vừa đổi trên phiếu bù vào lần đếm đó, tồn không nhúc nhích
    const daDem = new Set();
    for (const x of doi) {
      const sau = { product_id: x.id, han_dung: x.han, id: cu[0].id }; const k = await kho.kiemSau(trx, sau); const ca = !k && x.them && await kho.kiemSau(trx, { ...sau, ca: true }); if (!k && !ca) continue; x.dem = true; daDem.add(x.id);
      if (k) await trx('kho_so').where({ id: k.id }).update({ delta: k.delta - x.d }); else await trx('kho_so').insert({ product_id: x.id, loai: 'kiem', delta: -x.d, phieu: ca.phieu, han_dung: x.han, note: ca.note, created_by: by || null });
    }
    const bot = doi.filter((x) => x.d < 0 && !x.dem && ten.get(x.id).loai === 'mon'); const lots = bot.length ? await lo.tonLo(bot.map((x) => x.id), trx) : [];
    for (const x of bot) { const am = -(lots.find((l) => l.id === x.id && l.han === (x.han || null))?.ton || 0); if (am > 0) nem(`${ten.get(x.id).name} đã dùng bớt rồi, số lượng ít nhất phải là ${x.sl + am}.`); }
    await nhoHan(trx, lines);
    if (tien) {
      const nc = tien.nccId ? await trx('nha_cung_cap').where({ id: tien.nccId }).first() : null; if (tien.nccId && !nc) nem('Nhà cung cấp không còn trong danh sách.');
      await trx('phieu_nhap').where({ id: n.id }).update({ ncc_id: nc ? nc.id : null, tien_hang: s.tienHang, giam: tien.giam, lay_hd: !!(nc && tien.layHd) });
      if (tien.tra) await trx('expenses').insert(require('./ncc').dongTra(nc, { amount: tien.tra, paidOn: todayVN(), method: tien.cach, note: `Trả tiền phiếu ${phieu}` }, by));
    }
    return [...daDem];
  });
  if (tien) await kho.baoNhap({ phieu, lines, nccId: tien.nccId, tienHang: s.tienHang, giam: tien.giam, tra: tien.tra, by });
  else await db('thong_bao').where({ loai: 'nhap_cho', href: `/nhap-hang/${phieu}/gia` }).update(tin(lines, chu)); // sửa số thì chuông đổi theo, không kêu thêm lần nữa
  return { phieu, giu };
});

module.exports = { ghi, sua, choGia, suaDuoc, dau };
