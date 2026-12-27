/** Kỳ xem có sẵn → { from, to } (tính cả 2 đầu, giờ Việt Nam) + nhóm chi phí. */
const { todayVN, toDate } = require('./format');

const NHOM_CHI_PHI = ['Phí vận chuyển thực trả', 'Bao bì, hộp, thiệp', 'Quảng cáo (Facebook, Zalo...)', 'Hosting & phần mềm', 'Nhân công', 'Phí ngân hàng', 'Lương, thưởng', 'Kế toán, dịch vụ, pháp lý', 'Mặt bằng, điện nước', 'Thuế, phí khác', 'Đi lại, xăng xe', 'Điện thoại, internet', 'Thiết bị, đồ dùng', 'Thiết kế, hình ảnh', 'Tiếp khách, quà biếu', 'Khác'];
const laNgay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

function ky(key, nay = todayVN()) {
  const lui = (n) => new Date(Date.parse(nay) - n * 86400000).toISOString().slice(0, 10);
  if (key === 'hom-nay') return { from: nay, to: nay };
  if (key === 'hom-qua') return { from: lui(1), to: lui(1) };
  if (key === '7-ngay') return { from: lui(6), to: nay };
  if (key === '30-ngay') return { from: lui(29), to: nay };
  const thu = (new Date(nay).getUTCDay() + 6) % 7; const quy = (y, q) => { const d = new Date(Date.UTC(y, q * 3, 1)); const c = new Date(Date.UTC(y, q * 3 + 3, 0)); return { from: d.toISOString().slice(0, 10), to: c.toISOString().slice(0, 10) }; }; const y = Number(nay.slice(0, 4)); const q = Math.floor((Number(nay.slice(5, 7)) - 1) / 3);
  if (key === 'tuan-nay') return { from: lui(thu), to: nay };
  if (key === 'tuan-truoc') return { from: lui(thu + 7), to: lui(thu + 1) };
  if (key === 'quy-nay') return { from: quy(y, q).from, to: nay };
  if (key === 'quy-truoc') return quy(y, q - 1);
  if (key === 'nam-truoc') return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (key === 'nam-nay') return { from: `${nay.slice(0, 4)}-01-01`, to: nay };
  if (key === 'thang-truoc') { const den = new Date(Date.parse(`${nay.slice(0, 7)}-01`) - 86400000).toISOString().slice(0, 10); return { from: `${den.slice(0, 7)}-01`, to: den }; }
  return { from: `${nay.slice(0, 7)}-01`, to: nay };
}
/** Các mốc trong ô lọc Thời gian, xếp nhóm như Kiot. */
const KY_LOC = [['Theo ngày và tuần', [['hom-nay', 'Hôm nay'], ['hom-qua', 'Hôm qua'], ['tuan-nay', 'Tuần này'], ['tuan-truoc', 'Tuần trước'], ['7-ngay', '7 ngày qua']]], ['Theo tháng và quý', [['thang-nay', 'Tháng này'], ['thang-truoc', 'Tháng trước'], ['30-ngay', '30 ngày qua'], ['quy-nay', 'Quý này'], ['quy-truoc', 'Quý trước']]], ['Theo năm', [['nam-nay', 'Năm nay'], ['nam-truoc', 'Năm trước'], ['tat', 'Toàn thời gian']]]];
const TEN_KY = Object.fromEntries(KY_LOC.flatMap(([, ds]) => ds));
/** Đọc ?ky=&tu=&den= → { ky, tu, den, chu, trong(giờ) }. mac: mốc khi chưa chọn gì. */
function locKy(query, mac = 'tat') {
  let k = String(query.ky || ''); let tu = laNgay(query.tu) ? query.tu : ''; let den = laNgay(query.den) ? query.den : ''; if (k === 'tuy' ? !tu && !den : !Object.hasOwn(TEN_KY, k)) k = mac; if (k === 'tuy' && tu && den && tu > den) [tu, den] = [den, tu];
  if (k !== 'tuy') { const r = k === 'tat' ? { from: '', to: '' } : ky(k); tu = r.from; den = r.to; } const ngay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(toDate(d)); const n = (d) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  return { ky: k, tu, den, mac, tenMac: TEN_KY[mac], chu: k === 'tuy' ? [tu && `từ ${n(tu)}`, den && `đến ${n(den)}`].filter(Boolean).join(' ') : TEN_KY[k], trong: (d) => { if (!tu && !den) return true; const x = d && ngay(d); return !!x && (!tu || x >= tu) && (!den || x <= den); } };
}
module.exports = { KY_LOC, TEN_KY, locKy, ky, laNgay, NHOM_CHI_PHI };
