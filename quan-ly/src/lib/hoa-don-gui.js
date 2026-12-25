/** Nội dung hóa đơn đưa khách: bản in và ảnh gửi Zalo dùng chung nên số luôn giống nhau. Không có giá vốn, ghi chú nội bộ. */
const tt = require('./thu-tien');
const vietqr = require('./vietqr');
const settings = require('./settings');
const { CONG_TY, bangChu } = require('./cong-ty');
const { date, deliveryWhen } = require('./format');

async function noiDung({ order: o, items }) {
  const conNo = tt.conNo(o); const [s, tk] = await Promise.all([settings.all(), conNo ? vietqr.taiKhoan() : null]); const dong = [['Tiền hàng', Number(o.subtotal)]];
  for (const [ten, n, dau] of [['Giảm giá', o.discount, -1], ['Điều chỉnh', o.adjustment, 1], ['Phí giao hàng', o.shipping_fee, 1], ['Thuế VAT', o.vat_fee, 1]]) if (Number(n)) dong.push([ten, dau * Number(n)]);
  return {
    id: o.id, ma: o.code, ngay: date(o.created_at), tieuDe: o.status === 'completed' ? 'HÓA ĐƠN BÁN HÀNG' : 'PHIẾU ĐẶT HÀNG', huy: o.status === 'cancelled',
    khach: o.customer_name, dt: o.phone || '', dc: [o.address, o.province].filter(Boolean).join(', '), giao: o.status === 'completed' ? '' : deliveryWhen(o),
    hang: items.map((i) => ({ ten: i.name, sl: Number(i.qty), gia: Number(i.price), tien: Number(i.line_total) })), dong: dong.length > 1 ? dong : [], tong: Number(o.total), chu: bangChu(Number(o.total)), daThu: tt.daThu(o), conNo,
    shop: { ten: s.shop_name, sdt: s.shop_phone, web: CONG_TY.web }, ck: tk && { nganHang: tk.nganHang, so: tk.so, ten: tk.ten, nd: vietqr.khongDau(`LUNAR ${o.code}`), qr: `/don-hang/${o.id}/qr?tien=${conNo}` },
  };
}
module.exports = { noiDung };
