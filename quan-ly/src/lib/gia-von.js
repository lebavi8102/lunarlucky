/** Mẫu có công thức: giá vốn = tổng giá mua các món + công đóng (đóng xong sẽ thay bằng giá thật). Mẫu khác: như dưới.
 *  Giá nhập khóa vào từng dòng hàng lúc đặt: cả đơn đủ số hộp sỉ thì lấy giá nhập sỉ, không thì giá nhập lẻ. */
const db = require('../db');

async function siTu() {
  const n = Number((await require('./settings').all()).don_si_tu);
  return Number.isInteger(n) && n > 1 ? n : 10;
}
async function ganGiaVon(lines) {
  const ids = [...new Set(lines.map((l) => l.product_id).filter(Boolean))];
  const si = lines.reduce((t, l) => t + l.qty, 0) >= await siTu();
  const by = new Map((ids.length ? await db('products').whereIn('id', ids) : []).map((p) => [p.id, p]));
  const dh = require('./dong-hop'); const ct = await dh.congThuc(ids); const gia = ct.size ? await require('./lo').gia() : null;
  const vonCT = new Map(); for (const [id, c] of ct) vonCT.set(id, await dh.vonChuaDong(id, c, gia));
  return lines.map((l) => { if (ct.has(l.product_id)) return { ...l, unit_cost: l.unit_cost ?? vonCT.get(l.product_id) }; const p = by.get(l.product_id); return { ...l, unit_cost: l.unit_cost ?? (p ? (si ? p.cost_price_si : null) ?? p.cost_price : null) ?? null }; });
}
module.exports = { siTu, ganGiaVon };
