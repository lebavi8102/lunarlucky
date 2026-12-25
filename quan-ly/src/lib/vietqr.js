/** Mã QR chuyển khoản chuẩn VietQR (NAPAS): khách quét bằng app ngân hàng nào cũng ra đúng tài khoản, số tiền, nội dung. */
const settings = require('./settings');
const qr = require('./qr');

// [mã NAPAS, tên], tra ở danh sách ngân hàng của VietQR ngày 25/12/2026
const NGAN_HANG = [
  ['970425', 'ABBANK'], ['970416', 'ACB'], ['970405', 'Agribank'], ['970409', 'BacABank'], ['970438', 'BaoVietBank'], ['970418', 'BIDV'], ['546034', 'CAKE'], ['970444', 'CBBank'], ['422589', 'CIMB'], ['970446', 'Co-opBank'], ['970431', 'Eximbank'], ['970437', 'HDBank'], ['970434', 'Indovina Bank'], ['668888', 'KBank'], ['970452', 'KienlongBank'], ['970463', 'Kookmin HCM'], ['970462', 'Kookmin Hà Nội'], ['970449', 'LPBank'], ['970422', 'MB Bank'], ['970414', 'MBV'], ['970426', 'MSB'], ['970428', 'Nam A Bank'], ['970419', 'NCB'], ['970448', 'OCB'], ['970430', 'PGBank'], ['970412', 'PVcomBank'], ['970403', 'Sacombank'], ['970400', 'SaigonBank'], ['970429', 'SCB'], ['970440', 'SeABank'], ['970443', 'SHB'], ['970424', 'Shinhan Bank'], ['970407', 'Techcombank'], ['963388', 'Timo'], ['970423', 'TPBank'], ['546035', 'Ubank'], ['970441', 'VIB'], ['970427', 'VietABank'], ['970433', 'VietBank'], ['970454', 'BVBank (Bản Việt)'], ['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970432', 'VPBank'], ['970457', 'Woori Bank'],
].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
const tenNganHang = (bin) => (NGAN_HANG.find(([b]) => b === bin) || [])[1] || '';

const o = (ma, chu) => `${ma}${String(chu.length).padStart(2, '0')}${chu}`;
function crc(s) { let c = 0xffff; for (const b of Buffer.from(s, 'ascii')) { c ^= b << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; } return c.toString(16).toUpperCase().padStart(4, '0'); }
/** Nội dung chuyển khoản: chữ không dấu, không ký tự lạ, tối đa 25 chữ để ngân hàng nào cũng nhận đủ */
const khongDau = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 25).trim();
/** Chuỗi trong mã QR. tien = 0: khách tự gõ số tiền */
function chuoi({ bin, so }, tien = 0, noiDung = '') {
  const nd = khongDau(noiDung); const s = `${o('00', '01')}${o('01', tien ? '12' : '11')}${o('38', o('00', 'A000000727') + o('01', o('00', bin) + o('01', so)) + o('02', 'QRIBFTTA'))}${o('53', '704')}${tien ? o('54', String(tien)) : ''}${o('58', 'VN')}${nd ? o('62', o('08', nd)) : ''}6304`;
  return s + crc(s);
}
/** Tài khoản nhận tiền chủ đã ghi trong Cài đặt, chưa ghi thì null */
async function taiKhoan() {
  const s = await settings.all(); return s.ck_bin && s.ck_so ? { bin: s.ck_bin, so: s.ck_so, ten: s.ck_ten, nganHang: tenNganHang(s.ck_bin) } : null;
}
/** Kiểm tra trước khi lưu: { error } hoặc { bin, so, ten } */
function kiem({ bin, so, ten }) {
  const s = String(so || '').replace(/[\s.-]/g, '').toUpperCase(); const t = String(ten || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!tenNganHang(bin)) return { error: 'Chọn ngân hàng.' };
  if (!/^[A-Z0-9]{5,19}$/.test(s)) return { error: 'Số tài khoản gồm 5 đến 19 chữ số, không có dấu.' };
  return t ? { bin, so: s, ten: t } : { error: 'Ghi tên chủ tài khoản.' };
}
const svg = (tk, tien, noiDung) => qr.svg(chuoi(tk, tien, noiDung));
module.exports = { NGAN_HANG, chuoi, taiKhoan, kiem, svg, khongDau };
