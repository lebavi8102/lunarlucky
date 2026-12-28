/**
 * Ghi mỗi khoản bot kế toán đã ✅ Lưu sang Google Sheet "Thu chi Lunar Lucky" (trang Nhập thu chi) để chủ shop đối chiếu.
 * Sheet nhận qua Apps Script (scripts/google-sheet-ke-toan.gs) — kết nối bằng lệnh /ketnoisheet URL KHÓA.
 * Ảnh hóa đơn được Apps Script lưu vào Drive "Chứng từ Lunar Lucky", link ghi ở cột Ghi chú.
 */
const db = require('../db');
const settings = require('./settings');

// nhóm của bot → nhóm trong file Sheet (trang Danh mục)
const NHOM_CHI = {
  'Phí vận chuyển thực trả': 'Ship, vận chuyển',
  'Bao bì, hộp, thiệp': 'Hộp, giỏ, phụ kiện',
  'Quảng cáo (Facebook, Zalo...)': 'Quảng cáo',
  'Hosting & phần mềm': 'Chi khác',
  'Nhân công': 'Lương',
  'Lương, thưởng': 'Lương',
  'Phí ngân hàng / SePay': 'Nộp thuế khác, phí',
  'Kế toán, dịch vụ, pháp lý': 'Kế toán, dịch vụ',
  'Mặt bằng, điện nước': 'Mặt bằng, điện nước',
  'Thuế, phí khác': 'Nộp thuế khác, phí',
  'Khác': 'Chi khác',
};

function toRow(x) {
  const loai = x.loai || 'chi_phi';
  const thu = ['gop_von', 'thu_khac'].includes(loai);
  const nhom = loai === 'chi_phi' ? NHOM_CHI[x.category] || 'Chi khác'
    : loai === 'nhap_hang' ? 'Nhập hàng'
    : loai === 'nop_thue' ? (x.category === 'Thuế VAT' ? 'Nộp thuế VAT' : 'Nộp thuế khác, phí')
    : loai === 'gop_von' ? 'Góp vốn'
    : loai === 'rut_tien' || loai === 'hoan_ung' ? 'Tạm ứng' // trả lại tiền ứng: không phải chi phí mới
    : 'Thu khác';
  const ai = `${x.paid_by || ''} ${x.created_by || ''}`;
  const nguoi = /huy[eề]n/i.test(ai) ? 'Huyền' : /v[ĩi]\b/i.test(ai) ? 'Vĩ' : 'Khác';
  return {
    ma: x.id, loai, ngay: x.spent_on, thuChi: thu ? 'Thu' : 'Chi', nhom, noiDung: x.note || x.category, soTien: Number(x.amount),
    nguoi, taiKhoan: x.account || 'TK công ty', coHoaDon: !!x.has_invoice, thueSuat: x.has_invoice && x.vat_rate != null ? `${x.vat_rate}%` : '',
    soHoaDon: x.invoice_no || '', ncc: x.supplier || '', ghiChu: x.created_by ? `ghi bởi ${x.created_by}` : '',
  };
}

async function cfg() {
  const s = await settings.all();
  return { url: String(s.ke_toan_sheet_url || '').trim(), key: String(s.ke_toan_sheet_key || '').trim() };
}

async function post(body) {
  const { url, key } = await cfg();
  if (!url || !key) return { ok: false, chuaKetNoi: true };
  // Apps Script trả 302 sang googleusercontent → fetch tự theo
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, khoa: key }), redirect: 'follow', signal: AbortSignal.timeout(45000) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { ok: false, loi: `Sheet trả về không đúng (${r.status}) — kiểm tra lại link triển khai Apps Script` }; }
}

async function ping() { return post({ ping: true }); }

/** Gửi 1 khoản (id trong expenses) sang Sheet. */
async function push(id) {
  const x = await db('expenses').where({ id }).first();
  if (!x) return { ok: false, loi: 'Không thấy khoản' };
  let anh = null;
  if (x.receipt_id) {
    const i = await db('ke_toan_chung_tu').where({ id: x.receipt_id }).first();
    if (i) anh = { base64: Buffer.from(i.data).toString('base64'), mime: i.mime, ten: `chungtu_${x.id}_${x.spent_on}.${i.mime.split('/')[1].replace('jpeg', 'jpg')}` };
  }
  const r = await post({ dong: toRow(x), anh });
  if (r && r.ok) await db('expenses').where({ id }).update({ sheet_ok: true });
  return r;
}

/** Gửi lại các khoản bot đã ghi nhưng chưa sang được Sheet. */
async function syncPending(limit = 30) {
  const rows = await db('expenses').where({ source: 'telegram' }).andWhere((q) => q.where('sheet_ok', false).orWhereNull('sheet_ok')).orderBy('id').limit(limit).select('id');
  let ok = 0; let loi = '';
  for (const r of rows) {
    const k = await push(r.id).catch((err) => ({ ok: false, loi: err.message }));
    if (k.ok) ok++; else { loi = k.chuaKetNoi ? 'chưa kết nối Sheet' : k.loi; break; }
  }
  return { tong: rows.length, ok, loi };
}

/** Doanh thu + giá vốn 1 ngày của công ty Lunar (đơn đã thu tiền, đặt trong ngày) chia Bán lẻ / Bán doanh nghiệp. */
async function revenueDay(day) {
  const s = await settings.all();
  if (s.ke_toan_tu_ngay && day < s.ke_toan_tu_ngay) return { le: 0, si: 0, von: { le: 0, si: 0 } };
  const profit = require('./profit');
  const start = new Date(`${day}T00:00:00+07:00`); const end = new Date(start.getTime() + 86400000);
  const orders = (await db('orders').where('created_at', '>=', start).andWhere('created_at', '<', end)
    .select('id', 'status', 'payment_status', 'subtotal', 'discount', 'adjustment', 'shipping_fee', 'created_at', 'phap_nhan')).filter(profit.isPaid);
  const pn = await require('./phap-nhan').classify(orders);
  const lunar = orders.filter((o) => pn.get(o.id) === 'lunar');
  const min = Number(s.wholesale_min_qty) > 1 ? Number(s.wholesale_min_qty) : 10;
  const qty = new Map(); const cost = new Map();
  if (lunar.length) {
    const items = await db('order_items as i').leftJoin('products as p', 'p.id', 'i.product_id')
      .whereIn('i.order_id', lunar.map((o) => o.id)).select('i.order_id', 'i.qty', 'i.unit_cost', 'p.cost_price');
    for (const i of items) {
      qty.set(i.order_id, (qty.get(i.order_id) || 0) + (Number(i.qty) || 0));
      cost.set(i.order_id, (cost.get(i.order_id) || 0) + (Number(i.unit_cost ?? i.cost_price) || 0) * (Number(i.qty) || 0));
    }
  }
  const out = { le: 0, si: 0, von: { le: 0, si: 0 } };
  for (const o of lunar) {
    const k = (qty.get(o.id) || 0) >= min ? 'si' : 'le';
    out[k] += o.subtotal - o.discount + (Number(o.adjustment) || 0) + o.shipping_fee;
    out.von[k] += cost.get(o.id) || 0;
  }
  return out;
}

/** Ghi / cập nhật doanh thu các ngày (mặc định 4 ngày gần nhất — bắt cả đơn trả tiền muộn). */
async function syncRevenue(days) {
  const s = await settings.all();
  const rate = Number(s.ke_toan_vat) >= 0 ? Number(s.ke_toan_vat) : 8;
  let ok = 0; let loi = '';
  for (const day of days) {
    const r = await revenueDay(day);
    for (const [k, nhom] of [['le', 'Bán lẻ'], ['si', 'Bán doanh nghiệp']]) {
      const res = await post({ dong: {
        ma: `DT-${day}-${k}`, capNhat: true, ngay: day, thuChi: 'Thu', nhom, noiDung: `Doanh thu ${nhom.toLowerCase()} ngày ${day.slice(8, 10)}/${day.slice(5, 7)} (đơn web đã thu tiền)`,
        soTien: r[k], giaVon: Math.round(r.von[k]), nguoi: 'Khác', taiKhoan: 'TK công ty', coHoaDon: true, thueSuat: `${rate}%`, soHoaDon: '', ncc: '', ghiChu: 'tự động từ web',
      } }).catch((err) => ({ ok: false, loi: err.message }));
      if (res.ok) ok++; else { loi = res.chuaKetNoi ? 'chưa kết nối Sheet' : res.loi; return { ok, loi }; }
    }
  }
  return { ok, loi };
}

/** Danh sách đơn khách CHƯA THU ĐỦ (mọi bên bán, 120 ngày gần nhất) → trang "Công nợ khách" của Sheet. */
async function debtRows() {
  const pay = require('./payment');
  const { ORDER_STATUS } = require('./orders');
  const since = new Date(Date.now() - 120 * 86400000);
  const orders = await db('orders').where('created_at', '>=', since).whereNot('status', 'cancelled').whereNotIn('payment_status', ['paid', 'refunded'])
    .orderBy('delivery_date').orderBy('created_at')
    .select('id', 'code', 'customer_name', 'phone', 'address', 'province', 'is_gift', 'recipient_name', 'recipient_phone', 'recipient_address',
      'delivery_date', 'delivery_slot', 'payment_method', 'payment_status', 'status', 'total', 'deposit_amount', 'needs_vat', 'vat_company', 'vat_tax_code', 'created_at', 'phap_nhan');
  const list = orders.map((o) => ({ ...o, due: pay.amountDue(o) })).filter((o) => o.due > 0);
  if (!list.length) return [];
  const items = await db('order_items').whereIn('order_id', list.map((o) => o.id)).select('order_id', 'name', 'qty');
  const by = new Map();
  for (const i of items) by.set(i.order_id, [...(by.get(i.order_id) || []), `${String(i.name).replace(/^(Giỏ|Hộp quà|Hộp Quà)\s+/, '')} ×${i.qty}`]);
  const pn = await require('./phap-nhan').classify(list);
  const { toDate } = require('./format');
  const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(toDate(d));
  const SLOT = { sang: 'sáng', chieu: 'chiều', toi: 'tối' };
  return list.map((o) => ({
    ngayDat: ymd(o.created_at),
    khach: o.vat_company ? `${o.customer_name} (${o.vat_company})` : o.customer_name,
    sdt: o.phone || '',
    gio: (by.get(o.id) || []).join(', '),
    tong: Number(o.total), daThu: Number(o.total) - o.due, con: o.due,
    ngayGiao: o.delivery_date ? `${o.delivery_date.slice(8, 10)}/${o.delivery_date.slice(5, 7)}${o.delivery_slot ? ` ${SLOT[o.delivery_slot] || o.delivery_slot}` : ''}` : '',
    diaChi: o.is_gift ? (o.recipient_address || o.address || '') : [o.address, o.province].filter(Boolean).join(', '),
    nguoiNhan: o.is_gift ? `${o.recipient_name || ''} ${o.recipient_phone || ''}`.trim() : '',
    trangThai: `${ORDER_STATUS[o.status] || o.status} · ${o.payment_status === 'deposit' ? 'đã cọc' : 'chưa trả'}${o.delivery_date && o.delivery_date < ymd(new Date()) ? ' · ⚠ quá ngày giao' : ''}`,
    ma: o.code, thanhToan: o.payment_method === 'cod' ? 'COD' : 'Chuyển khoản',
    benBan: pn.get(o.id) === 'thanh_anh' ? 'Thành Anh Gift' : 'Công ty Lunar',
    mst: o.vat_tax_code || '',
  }));
}

/** Ghi đè trang "Công nợ khách" (chỉ gửi khi danh sách thay đổi, trừ khi force). */
async function syncDebts(force = false) {
  const rows = await debtRows();
  const hash = require('crypto').createHash('sha1').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
  const s = await settings.all();
  if (!force && s.ke_toan_congno_hash === hash) return { ok: true, khongDoi: true, so: rows.length };
  const r = await post({ congNo: { rows, luc: new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date()) } });
  if (r && r.ok) await settings.save({ ke_toan_congno_hash: hash });
  return { ...r, so: rows.length };
}

module.exports = { post, toRow, ping, push, syncPending, syncRevenue, revenueDay, debtRows, syncDebts, cfg, NHOM_CHI };
