/** Lô hàng của món lẻ: 1 lô = món + nhãn lô. Nhãn lô (cột han_dung) là hạn sử dụng, kèm màu nếu một món có nhiều màu: 2027-10-31, 2027-10-31~Xanh, ~Xanh.
 *  So như chữ thường vẫn đúng thứ tự hạn, không có hạn thì đứng sau mọi ngày. Hết hạn trước thì dùng trước. */
const db = require('../db');
const { laNgay } = require('./ky');

const gonMau = (v) => { const s = String(v ?? '').normalize('NFC').replace(/[~|<>"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim().toLowerCase(); return s && s[0].toUpperCase() + s.slice(1); };
const ghep = (han, mau) => { const m = gonMau(mau); return `${han || ''}${m ? `~${m}` : ''}` || null; };
const ngay = (nhan) => (/^\d/.test(nhan || '') ? nhan.slice(0, 10) : null);
const tach = (nhan) => ({ han: ngay(nhan), mau: String(nhan || '').split('~')[1] || '' });
const hopLe = (nhan) => { const { han, mau } = tach(nhan); return ghep(han, mau) === nhan && (!han || laNgay(han)); };

const khoa = (id, han) => `${id}|${han || ''}`;
const theoLo = (q, han) => (han ? q.where({ han_dung: han }) : q.whereNull('han_dung'));
const congNgay = (ngay, n) => new Date(Date.parse(ngay) + n * 86400000).toISOString().slice(0, 10);

/** Tồn từng lô, hạn gần đứng trước, không hạn đứng cuối. */
async function tonLo(ids = null, q = db) {
  const rows = await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').where('p.loai', 'mon').modify((s) => ids && s.whereIn('k.product_id', ids))
    .groupBy('k.product_id', 'k.han_dung').select('k.product_id', 'k.han_dung').sum({ n: 'k.delta' });
  return rows.map((r) => ({ id: r.product_id, han: r.han_dung || null, ton: Number(r.n) })).filter((r) => r.ton)
    .sort((a, b) => a.id - b.id || ((x, y) => (x < y ? -1 : x > y ? 1 : 0))(a.han || '~', b.han || '~'));
}

/** Giá mua thật (đã trừ giảm giá trên phiếu nhập). lo(id, hạn): bình quân của hàng đang còn trong lô; moi(id): lần nhập gần nhất, không kể hàng tặng. Chưa nhập lần nào thì lấy giá mua dự kiến. */
async function gia(ids = null, q = db) {
  const mon = await q('products').where({ loai: 'mon' }).modify((s) => ids && s.whereIn('id', ids)).select('id', 'cost_price');
  const rows = await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').leftJoin('phieu_nhap as n', 'n.phieu', 'k.phieu').where('p.loai', 'mon')
    .modify((s) => ids && s.whereIn('k.product_id', ids)).orderBy('k.id').select('k.product_id', 'k.loai', 'k.han_dung', 'k.delta', 'k.gia_nhap', 'n.tien_hang', 'n.giam', 'n.da_huy');
  const duKien = new Map(mon.map((m) => [m.id, m.cost_price])); const moi = new Map(); const lo = new Map();
  for (const r of rows) {
    if (r.da_huy) continue; // phiếu nhập đã hủy: bỏ cả dòng nhập lẫn dòng trừ lại
    const k = khoa(r.product_id, r.han_dung); const x = lo.get(k) || { ton: 0, gia: null };
    if (r.loai === 'nhap' && r.delta > 0 && r.gia_nhap != null) {
      const g = r.gia_nhap * (r.tien_hang ? 1 - r.giam / r.tien_hang : 1); const cu = x.gia == null ? 0 : Math.max(0, x.ton);
      if (g) moi.set(r.product_id, g); x.gia = (cu * (x.gia || 0) + r.delta * g) / (cu + r.delta);
    }
    x.ton += r.delta; lo.set(k, x);
  }
  const lay = (id) => moi.get(id) ?? duKien.get(id) ?? null;
  return { moi: lay, lo: (id, han) => lo.get(khoa(id, han))?.gia ?? lay(id) };
}

/** Lấy `can` cái từ các lô còn hạn tới hanTu, trừ thẳng vào `lo`. → { lay: [{ han, sl }], thieu } */
function chia(lo, id, can, hanTu) {
  const lay = []; let con = can;
  for (const l of lo) {
    if (!con) break;
    if (l.id !== id || l.ton <= 0 || (l.han && l.han < hanTu)) continue;
    const sl = Math.min(con, l.ton); l.ton -= sl; con -= sl; lay.push({ han: l.han, sl });
  }
  return { lay, thieu: con };
}

module.exports = { ghep, ngay, tach, hopLe, khoa, theoLo, congNgay, tonLo, gia, chia };
