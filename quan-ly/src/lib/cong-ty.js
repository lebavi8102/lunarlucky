/** Thông tin công ty in trên báo giá và phiếu giao hàng (theo khung chuẩn bao-gia/mau-lunar), đọc số tiền thành chữ. */
const CONG_TY = {
  ten: 'CÔNG TY TNHH THƯƠNG MẠI LUNAR LUCKY', mst: '0111724079', dia_chi: 'Số 4, ngõ Bé, xóm Mới, tổ dân phố My Hạ, Xã Thanh Oai, Thành phố Hà Nội',
  sdt: '0918 000 910', email: 'lunarlucky.cskh@gmail.com', web: 'lunarlucky.vn',
};

const SO = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function doc3(n, dayDu) {
  const tr = Math.floor(n / 100); const ch = Math.floor(n / 10) % 10; const dv = n % 10; const w = [];
  if (dayDu || tr) w.push(SO[tr], 'trăm');
  if (!ch) { if (dv) { if (dayDu || tr) w.push('linh'); w.push(SO[dv]); } } else if (ch === 1) { w.push('mười'); if (dv) w.push(dv === 5 ? 'lăm' : SO[dv]); } else { w.push(SO[ch], 'mươi'); if (dv) w.push({ 1: 'mốt', 5: 'lăm' }[dv] || SO[dv]); }
  return w;
}
/** 40375000 → "Bốn mươi triệu ba trăm bảy mươi lăm nghìn đồng" */
function bangChu(n) {
  if (!n) return 'Không đồng';
  const nhom = []; for (let x = n; x; x = Math.floor(x / 1000)) nhom.push(x % 1000);
  const w = [];
  for (let i = nhom.length - 1; i >= 0; i--) if (nhom[i]) { w.push(...doc3(nhom[i], i !== nhom.length - 1)); if (i) w.push(['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'][i]); }
  const s = `${w.join(' ')} đồng`; return s[0].toUpperCase() + s.slice(1);
}
module.exports = { CONG_TY, bangChu };
