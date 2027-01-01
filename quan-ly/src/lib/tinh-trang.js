/** Tình trạng từng phần của phần mềm, cho trang đầu Cài đặt: phần nào đang chạy, phần nào cần để ý. */
const db = require('../db'); const settings = require('./settings'); const { ymd, dateTime, todayVN } = require('./format');

const MUC = [
  ['cua-hang', 'Cửa hàng', 'building'], ['nhan-tien', 'Tài khoản nhận tiền', 'wallet'], ['nguoi-dung', 'Người dùng', 'users'], ['may', 'Máy đang đăng nhập', 'maytinh'],
  ['nhat-ky', 'Lịch sử thao tác', 'lichsu'], ['khoa-so', 'Khóa sổ tháng', 'khoa'], ['sao-luu', 'Sao lưu', 'saoluu'], ['ket-noi', 'Kết nối', 'noi'],
];
const LAU = 2 * 86400000;
const luc = (v) => (Number(v) ? dateTime(Number(v)) : 'chưa có lần nào');
/** { mục: { chu, nhan: [chữ, màu] } } và can: [[chữ, đường dẫn]] là những việc cần để ý. */
async function xem(sid) {
  const [s, gmail, bot, ai, ck, may, nguoi, viec] = await Promise.all([settings.all(), require('./doc-thu').daNoi(), require('./bot-chi').daNoi(), require('./gemini').duoiKhoa(), require('./vietqr').taiKhoan(), require('./may').danhSach(sid), db('users').count({ n: '*' }).first(), db('nhat_ky').where({ ngay: todayVN() }).count({ n: '*' }).first()]);
  const web = require('./web').daNoi(); const webBat = web && s.web_bat === '1'; const bat = s.sl_bat === '1'; const tre = bat && Date.now() - Math.max(Number(s.sl_lan_cuoi), Number(s.sl_tu)) > LAU; const can = [];
  const noi = (co, loi, chay, tat) => (loi && co ? ['Có lỗi', 'do'] : co ? [chay, 'completed'] : [tat, 'cancelled']);
  if (!bat) can.push(['Chưa bật tự sao lưu, số liệu đang chỉ nằm trên web', '/cai-dat/sao-luu']); else if (s.sl_loi || tre) can.push([s.sl_loi || 'Đã hơn 2 ngày chưa sao lưu được', '/cai-dat/sao-luu']);
  if (webBat && s.web_loi) can.push([s.web_loi, '/cai-dat/ket-noi#don-web']); if (gmail && s.vat_loi) can.push([s.vat_loi, '/cai-dat/ket-noi#gmail-vat']); if (bot && s.bot_loi) can.push([s.bot_loi, '/cai-dat/ket-noi#bot-chi']); if (!ck) can.push(['Chưa có tài khoản nhận tiền, hóa đơn chưa có mã QR', '/cai-dat/nhan-tien']);
  return { can, tt: {
    'cua-hang': { chu: s.shop_name }, 'nhan-tien': { chu: ck ? `${ck.nganHang}, đuôi ${String(ck.so).slice(-4)}` : 'Chưa có' },
    'nguoi-dung': { chu: `${Number(nguoi.n)} người` }, may: { chu: `${may.length || 1} máy` }, 'nhat-ky': { chu: Number(viec.n) ? `Hôm nay ${Number(viec.n)} việc` : 'Hôm nay chưa có việc nào' },
    'khoa-so': { chu: s.khoa_so ? `Đã khóa đến hết ${ymd(s.khoa_so)}` : 'Chưa khóa tháng nào' },
    'sao-luu': { chu: bat ? `Lần gần nhất: ${luc(s.sl_lan_cuoi)}` : 'Chưa tự chạy', nhan: noi(bat, s.sl_loi || tre, 'Đang chạy', 'Đang tắt') },
    'don-web': { chu: webBat ? `Lần gần nhất: ${luc(s.web_lan_cuoi)}` : 'Không nhận đơn từ web', nhan: noi(webBat, s.web_loi, 'Đang nhận', 'Đang tắt') },
    'gmail-vat': { chu: gmail ? s.vat_gmail : 'Chưa nối', nhan: noi(gmail, s.vat_loi, 'Đang đọc', 'Chưa nối') }, 'bot-chi': { chu: bot ? `Lần gần nhất: ${luc(s.bot_lan_cuoi)}` : 'Chưa nối', nhan: noi(bot, s.bot_loi, 'Đang lấy', 'Chưa nối') }, ai: { chu: ai ? 'Trả lời câu hỏi số liệu' : 'Chưa nối', nhan: noi(!!ai, '', 'Đã nối', 'Chưa nối') },
  } };
}
module.exports = { MUC, xem };
