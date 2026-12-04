/**
 * Đơn hàng thuộc pháp nhân nào (04/12/2026).
 *  - Đơn đã gán tay (orders.phap_nhan) → theo gán tay.
 *  - Đơn SỈ (từ wholesale_min_qty giỏ) đặt TRƯỚC ngày công ty Lunar tự ký hợp đồng doanh nghiệp
 *    (cài đặt ke_toan_b2b_tu_ngay; để trống = vẫn ký qua Thành Anh) → Thành Anh Gift.
 *  - Còn lại → Công ty Lunar Lucky.
 * Sổ kế toán công ty (lib/ke-toan.js) chỉ tính đơn Lunar; đơn Thành Anh hiện riêng để theo dõi.
 */
const db = require('../db');
const settings = require('./settings');

const TEN = { lunar: 'Công ty Lunar Lucky', thanh_anh: 'Thành Anh Gift' };
const ymdVN = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(require('./format').toDate(d));

/** orders: [{ id, phap_nhan, created_at }] → Map(id → 'lunar' | 'thanh_anh'). */
async function classify(orders) {
  const out = new Map();
  if (!orders.length) return out;
  const s = await settings.all();
  const min = Number(s.wholesale_min_qty) > 1 ? Number(s.wholesale_min_qty) : 10;
  const b2bTu = /^\d{4}-\d{2}-\d{2}$/.test(String(s.ke_toan_b2b_tu_ngay || '')) ? s.ke_toan_b2b_tu_ngay : null;
  const can = orders.filter((o) => !TEN[o.phap_nhan]).map((o) => o.id);
  const qty = new Map();
  for (let i = 0; i < can.length; i += 500) {
    const rows = await db('order_items').whereIn('order_id', can.slice(i, i + 500)).groupBy('order_id').select('order_id').sum({ q: 'qty' });
    for (const r of rows) qty.set(r.order_id, Number(r.q) || 0);
  }
  for (const o of orders) {
    if (TEN[o.phap_nhan]) { out.set(o.id, o.phap_nhan); continue; }
    const si = (qty.get(o.id) || 0) >= min;
    const truocNgay = !b2bTu || ymdVN(o.created_at) < b2bTu;
    out.set(o.id, si && truocNgay ? 'thanh_anh' : 'lunar');
  }
  return out;
}

async function of(order) {
  return (await classify([order])).get(order.id);
}

module.exports = { TEN, classify, of };
