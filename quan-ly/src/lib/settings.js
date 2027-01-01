const db = require('../db');

const DEFAULTS = {
  shop_name: 'Lunar Lucky', shop_phone: '091 800 09 10', // in trên hóa đơn
  don_si_tu: '10', // từ bao nhiêu hộp là đơn sỉ (dùng giá nhập sỉ)
  han_toi_thieu: '90', // món đóng hộp phải còn hạn ít nhất bấy nhiêu ngày sau ngày giao
  vat_tu_2027: '10', // VAT bán ra của món thường khi giao từ 01/01/2027; nhà nước gia hạn giảm thuế thì chủ đổi về 8
  sap_het: '10', // còn từ bấy nhiêu trở xuống thì nhắc sắp hết
  quy_tu_ngay: '', quy_dau_tien_mat: '0', quy_dau_ngan_hang: '0',
  web_bat: '0', web_tu_ngay: '', web_moc: '0', web_day_du: '0', web_lan_cuoi: '0', web_loi: '',
  vat_gmail: '', vat_moc: '', vat_lan_cuoi: '0', vat_loi: '', vat_dung: '0', // Gmail nhận hóa đơn VAT; vat_dung: Gmail từ chối mật khẩu nên thôi tự đọc
  sl_bat: '0', sl_tu: '0', sl_lan_cuoi: '0', sl_loi: '', sl_moc: '', // tự sao lưu mỗi đêm vào Gmail đang nối; sl_moc: đã gửi tới ảnh nào
  ck_bin: '', ck_so: '', ck_ten: '', // tài khoản nhận tiền, để làm mã QR cho khách chuyển khoản
  khoa_so: '', // sổ khóa tới hết ngày này, xem lib/khoa-so.js
  nhom_hang: '', // nhóm hàng tạo sẵn mà chưa có hàng nào, cách nhau dấu |
  nguoi_chi: '', // người hay bỏ tiền chi cho công ty, cách nhau dấu phẩy
  nhap_da_dem: '', // khoản nhập hàng bot ghi mà hàng đã vào kho bằng cách đếm, không lập phiếu nhập (mã của bot, cách nhau dấu phẩy)
  bot_lan_cuoi: '0', bot_loi: '', bot_dung: '0', // chi phí từ bot Telegram; bot_dung: mã nối bị từ chối nên thôi tự lấy
};
let cache = null; let cacheAt = 0;

async function all() {
  if (cache && Date.now() - cacheAt < 30000) return cache;
  const out = { ...DEFAULTS };
  for (const r of await db('settings').select('key', 'value')) if (!r.key.startsWith('mat_')) out[r.key] = r.value; // khóa bí mật không đi vào trang
  cache = out; cacheAt = Date.now();
  return out;
}
async function save(values) {
  for (const [key, v] of Object.entries(values)) {
    if (!(key in DEFAULTS)) throw new Error(`Không có cài đặt ${key}`);
    await db('settings').insert({ key, value: v == null ? '' : String(v) }).onConflict('key').merge();
  }
  cache = null; if (Object.keys(values).some((k) => !/_(lan_cuoi|loi|moc|dung)$/.test(k))) db.nho.doi(); // việc chạy ngầm chỉ ghi giờ và lỗi thì không bắt trang tải lại
}
/** Khóa bí mật (mat_...): để riêng, không có trong all(). null = xóa. */
const mat = async (key) => (await db('settings').where({ key }).first('value'))?.value || '';
async function luuMat(key, v) {
  if (!key.startsWith('mat_')) throw new Error('Khóa bí mật phải có tên mat_...');
  if (v == null) await db('settings').where({ key }).del(); else await db('settings').insert({ key, value: v }).onConflict('key').merge();
}
module.exports = { all, save, mat, luuMat };
