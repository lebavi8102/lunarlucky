/** Kỳ xem có sẵn → { from, to } (tính cả 2 đầu, giờ Việt Nam) + nhóm chi phí. */
const { todayVN } = require('./format');

const NHOM_CHI_PHI = ['Phí vận chuyển thực trả', 'Bao bì, hộp, thiệp', 'Quảng cáo (Facebook, Zalo...)', 'Hosting & phần mềm', 'Nhân công', 'Phí ngân hàng', 'Lương, thưởng', 'Kế toán, dịch vụ, pháp lý', 'Mặt bằng, điện nước', 'Thuế, phí khác', 'Đi lại, xăng xe', 'Điện thoại, internet', 'Thiết bị, đồ dùng', 'Thiết kế, hình ảnh', 'Tiếp khách, quà biếu', 'Khác'];
const laNgay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

function ky(key, nay = todayVN()) {
  const lui = (n) => new Date(Date.parse(nay) - n * 86400000).toISOString().slice(0, 10);
  if (key === 'hom-nay') return { from: nay, to: nay };
  if (key === 'hom-qua') return { from: lui(1), to: lui(1) };
  if (key === '7-ngay') return { from: lui(6), to: nay };
  if (key === '30-ngay') return { from: lui(29), to: nay };
  if (key === 'nam-nay') return { from: `${nay.slice(0, 4)}-01-01`, to: nay };
  if (key === 'thang-truoc') { const den = new Date(Date.parse(`${nay.slice(0, 7)}-01`) - 86400000).toISOString().slice(0, 10); return { from: `${den.slice(0, 7)}-01`, to: den }; }
  return { from: `${nay.slice(0, 7)}-01`, to: nay };
}
module.exports = { ky, laNgay, NHOM_CHI_PHI };
