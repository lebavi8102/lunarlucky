/** Tạo đơn từ màn Bán hàng: bán ngay (khách lấy luôn) hoặc đặt hàng giao sau. */
const db = require('../db');
const { todayVN, normalizePhone } = require('./format');
const { laNgay } = require('./ky');
const { themLog } = require('./orders');
const { ganGiaVon } = require('./gia-von');
const tb = require('./thong-bao');

const TINH = ['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế', 'An Giang', 'Bắc Ninh', 'Cà Mau', 'Cao Bằng', 'Đắk Lắk', 'Điện Biên', 'Đồng Nai', 'Đồng Tháp', 'Gia Lai', 'Hà Tĩnh', 'Hưng Yên', 'Khánh Hòa', 'Lai Châu', 'Lâm Đồng', 'Lạng Sơn', 'Lào Cai', 'Nghệ An', 'Ninh Bình', 'Phú Thọ', 'Quảng Ngãi', 'Quảng Ninh', 'Quảng Trị', 'Sơn La', 'Tây Ninh', 'Thái Nguyên', 'Thanh Hóa', 'Tuyên Quang', 'Vĩnh Long'];
const laSoDt = (p) => /^(0|\+84)([35789]\d{8}|2\d{8,9})$/.test(p); // số bàn của công ty có 11 số
const chu = (v, n) => String(v ?? '').normalize('NFC').trim().slice(0, n);
const nguyen = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;

/** hang: [{ id | 'khac', ten, sl, gia, von }]; tien: số đã đổi ra number. kem(trx, id): việc ghi chung giao dịch, trả về câu lỗi thì không tạo đơn. */
async function taoDon({ hang, banNgay, ten, dt, tinh, dc, ngay, ghiChu, giam, ship, tra, cach, xuatVat = false }, by, kem = null) {
  if (!hang.length || hang.length > 100) return { error: 'Chưa chọn hàng nào.' };
  const sp = new Map((await db('products').whereIn('id', hang.map((l) => l.id).filter(Number.isInteger))).map((p) => [p.id, p]));
  let dong = [];
  for (const l of hang) {
    const p = l.id === 'khac' ? { id: null, name: chu(l.ten, 200) } : sp.get(l.id);
    if (!p) return { error: 'Có hàng không còn trong danh sách, chọn lại.' };
    if (p.loai === 'mon') return { error: `${p.name} là món lẻ để đóng hộp, không bán thẳng được.` };
    if (!p.name) return { error: 'Gõ tên cho dòng "Hàng khác".' };
    if (!nguyen(l.sl, 10000) || !l.sl) return { error: `Số lượng "${p.name}" không hợp lệ.` };
    if (!nguyen(l.gia, 100000000) || l.gia < 1000) return { error: `Đơn giá "${p.name}" không hợp lệ.` };
    if (l.von != null && !nguyen(l.von, 100000000)) return { error: `Giá nhập "${p.name}" không hợp lệ.` };
    dong.push({ product_id: p.id, name: p.name, price: l.gia, qty: l.sl, line_total: l.gia * l.sl, unit_cost: l.von ?? null });
  }
  dong = await ganGiaVon(dong);
  const subtotal = dong.reduce((t, l) => t + l.line_total, 0);
  if (subtotal > 2000000000) return { error: 'Tổng tiền quá lớn, kiểm tra lại số lượng và đơn giá.' };
  if (!nguyen(giam, subtotal)) return { error: 'Giảm giá nhiều hơn tiền hàng.' };
  if (!nguyen(ship, 100000000)) return { error: 'Phí giao không hợp lệ.' };
  const total = subtotal - giam + ship;
  if (!nguyen(tra, total)) return { error: 'Tiền khách trả nhiều hơn số cần trả.' };
  const phone = normalizePhone(dt); const customer_name = chu(ten, 120) || (banNgay ? 'Khách lẻ' : '');
  if (phone && !laSoDt(phone)) return { error: 'Số điện thoại chưa đúng (VD: 0912 345 678).' };
  if (!customer_name || (!phone && (!banNgay || tra < total))) return { error: 'Đặt hàng hoặc còn nợ thì cần tên và số điện thoại.' };
  if (!banNgay && !laNgay(ngay)) return { error: 'Chọn ngày giao.' };
  const luc = new Date(); const payment_status = tra >= total ? 'paid' : tra > 0 ? 'deposit' : 'pending';
  const don = {
    code: `tam-${require('crypto').randomUUID().slice(0, 24)}`, source: 'other', customer_name, phone: phone || null, address: chu(dc, 300) || (banNgay ? 'Nhận tại cửa hàng' : null), province: TINH.includes(tinh) ? tinh : 'Hà Nội',
    delivery_date: banNgay ? todayVN() : ngay, note: chu(ghiChu, 500) || null, payment_status, status: banNgay ? 'completed' : 'confirmed',
    subtotal, discount: giam, shipping_fee: ship, total, deposit_amount: payment_status === 'deposit' ? tra : 0, xuat_vat: !!xuatVat,
    paid_at: payment_status === 'paid' ? luc : null, deposit_paid_at: payment_status === 'deposit' ? luc : null, completed_at: banNgay ? luc : null,
    handled_log: themLog({}, 'Tạo đơn', by), created_by: by || null, created_at: luc, updated_at: luc,
  };
  let r; try { r = await db.transaction(async (trx) => {
    const [id] = await trx('orders').insert(don);
    const code = `HD${String(id).padStart(6, '0')}`;
    await trx('orders').where({ id }).update({ code });
    await trx('order_items').insert(dong.map((l) => ({ ...l, order_id: id })));
    if (tra) await trx('thu_tien').insert({ order_id: id, amount: tra, paid_on: todayVN(), method: cach === 'cash' ? 'cash' : 'bank', note: banNgay ? null : 'Đặt cọc', created_by: by || null });
    const loi = kem && await kem(trx, id); if (loi) throw Object.assign(new Error(loi), { nguoiDung: true }); if (xuatVat) await require('./vat').ghiDon(trx, id);
    return { order: { ...don, id, code } };
  }); } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  await tb.ghi('don', { ten: `Đơn mới: ${customer_name}`, chu: `${tb.so(dong.reduce((t, l) => t + l.qty, 0))} hộp, ${tb.so(total)}, ${tra >= total ? 'đã trả đủ' : `còn nợ ${tb.so(total - tra)}`}`, href: `/don-hang/${r.order.id}`, by }); if (!banNgay) require('./nhac').thieuCho(r.order); return r;
}

module.exports = { taoDon, TINH, laSoDt, chu };
