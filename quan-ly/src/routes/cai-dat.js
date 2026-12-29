const express = require('express');
const db = require('../db');
const tk = require('../lib/tai-khoan');
const { VAI, PHU, duoc } = require('../lib/quyen');
const web = require('../lib/web');
const gemini = require('../lib/gemini');
const thuVat = require('../lib/doc-thu');
const botChi = require('../lib/bot-chi');
const settings = require('../lib/settings');
const { laNgay } = require('../lib/ky');
const { todayVN } = require('../lib/format');
const { bao } = require('../lib/bao');
const banSao = require('../lib/ban-sao');
const vietqr = require('../lib/vietqr');

const router = express.Router();
const ve = (req, res, r, xong) => { bao(req, r.error ? 'error' : 'success', r.error || xong); res.redirect('/cai-dat'); };

router.get('/cai-dat', async (req, res) => (!duoc(req.user, 'chu') ? res.render('tai-khoan', { title: 'Tài khoản', VAI }) : res.render('cai-dat', { VAI, title: 'Cài đặt', nguoi: await db('users').orderBy('id'), noi: web.daNoi(), khoaAi: await gemini.duoiKhoa(), noiGmail: await thuVat.daNoi(), noiBot: await botChi.daNoi(), homNay: todayVN(), ck: await vietqr.taiKhoan(), NGAN_HANG: vietqr.NGAN_HANG, trong: await banSao.conTrong(), soMau: Number((await db('products').count({ n: '*' }).first()).n) })));
router.post('/cai-dat', async (req, res) => {
  const b = req.body; const si = Number(b.don_si_tu); const han = Number(b.han_toi_thieu ?? 90); const it = Number(b.sap_het ?? (await settings.all()).sap_het); const ten = String(b.shop_name || '').trim().slice(0, 80); const vat = Number(b.vat_tu_2027 ?? (await settings.all()).vat_tu_2027);
  const error = !ten ? 'Ghi tên cửa hàng.' : !Number.isInteger(si) || si < 2 || si > 1000 ? 'Số hộp tính là đơn sỉ phải từ 2 đến 1000.' : !Number.isInteger(han) || han < 0 || han > 1000 ? 'Số ngày còn hạn phải từ 0 đến 1000.' : !Number.isInteger(it) || it < 0 || it > 10000 ? 'Mức nhắc sắp hết phải từ 0 đến 10000.' : ![8, 10].includes(vat) ? 'Mức VAT là 8 hoặc 10.' : null;
  if (!error) await settings.save({ vat_tu_2027: vat, shop_name: ten, shop_phone: String(b.shop_phone || '').trim().slice(0, 40), don_si_tu: si, han_toi_thieu: han, sap_het: it });
  ve(req, res, { error }, 'Đã lưu.');
});
/* Tài khoản nhận tiền: làm mã QR cho khách chuyển khoản. Chỉ chủ xem và sửa trang này */
router.post('/cai-dat/ck', async (req, res) => {
  const xoa = req.body.xoa === '1'; const r = xoa ? { bin: '', so: '', ten: '' } : vietqr.kiem(req.body); if (!r.error) await settings.save({ ck_bin: r.bin, ck_so: r.so, ck_ten: r.ten });
  bao(req, r.error ? 'error' : 'success', r.error || (xoa ? 'Đã bỏ tài khoản. Hóa đơn không còn mã QR.' : 'Đã lưu. Dùng app ngân hàng quét thử mã bên dưới.')); res.redirect('/cai-dat#ck');
});
router.get('/cai-dat/qr', async (req, res) => { const ck = await vietqr.taiKhoan(); if (!ck) return res.status(404).end(); res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).send(vietqr.svg(ck, 0, '')); });
router.post('/cai-dat/ai', async (req, res) => { const xoa = req.body.xoa === '1'; const r = xoa ? (await gemini.xoaKhoa(), {}) : await gemini.luuKhoa(req.body.khoa); ve(req, res, r, xoa ? 'Đã ngắt Gemini.' : 'Đã nối Gemini. Vào Hỏi số liệu để dùng.'); });
router.post('/cai-dat/gmail-vat', async (req, res) => { const xoa = req.body.xoa === '1'; const r = xoa ? (await thuVat.ngat(), {}) : await thuVat.noi(req.body.email, req.body.mk); ve(req, res, r, xoa ? 'Đã ngắt Gmail và xóa mật khẩu ứng dụng.' : `Đã nối Gmail${r.moi ? `, có ${r.moi} hóa đơn` : ''}.`); });
router.post('/cai-dat/bot', async (req, res) => { const xoa = req.body.xoa === '1'; const r = xoa ? (await botChi.ngat(), {}) : await botChi.noi(req.body.ma); ve(req, res, r, xoa ? 'Đã ngắt bot Telegram. Các khoản đã lấy về vẫn còn.' : `Đã nối bot Telegram${r.moi ? `, lấy về ${r.moi} khoản` : ''}.`); });
router.post('/cai-dat/web', async (req, res) => {
  const bat = req.body.bat === '1'; const ngay = req.body.tu_ngay;
  if (bat && !web.daNoi()) return ve(req, res, { error: 'Chưa có khóa nối với web.' });
  if (bat && (!laNgay(ngay) || ngay > todayVN())) return ve(req, res, { error: 'Chọn ngày bắt đầu, không ở tương lai.' });
  await settings.save(bat ? { web_bat: 1, web_tu_ngay: ngay, web_moc: 0 } : { web_bat: 0, web_loi: '' });
  if (!bat) return ve(req, res, {}, 'Đã tắt nhận đơn từ web.');
  const r = await web.nhanDon({ dayDu: true });
  ve(req, res, r, `Đã bật. Nhận ${r.moi} đơn từ web.`);
});
router.post('/cai-dat/lay-don', async (req, res) => { const r = web.daNoi() ? await web.nhanDon({ dayDu: true }) : { error: 'Chưa có khóa nối với web.' }; ve(req, res, r, `Có ${r.moi} đơn mới, ${r.sua} đơn được cập nhật.`); });
router.post('/cai-dat/chep-mau', async (req, res) => {
  const r = web.daNoi() ? await web.chepMau().catch((e) => ({ error: /fetch|abort|timeout/i.test(e.message) ? 'Không kết nối được với web.' : e.message })) : { error: 'Chưa có khóa nối với web.' };
  ve(req, res, r, `Đã chép thêm ${r.moi} mẫu, ${r.anh} ảnh.${r.loi ? ` ${r.loi} ảnh chưa lấy được, bấm lại để lấy tiếp.` : ''}`);
});
router.post('/cai-dat/nguoi', async (req, res) => {
  const b = req.body; const r = !PHU.includes(b.vai) ? { error: 'Chọn vai trò.' } : await tk.tao({ ten: b.ten, dangNhap: b.dang_nhap, matKhau: b.mat_khau, vai: b.vai, xemVon: b.xem_von === '1' });
  ve(req, res, r, `Đã thêm tài khoản cho ${b.ten}.`);
});
router.post('/cai-dat/nguoi/:id/quyen', async (req, res) => { const r = await tk.doiQuyen(Number(req.params.id) || 0, req.body.vai, req.body.xem_von === '1'); ve(req, res, r, `Đã đổi quyền của ${r.ten}.`); });
router.post('/cai-dat/nguoi/:id/xoa', async (req, res) => {
  const id = Number(req.params.id); const error = id === req.user.id ? 'Không tự xóa tài khoản đang dùng được.' : !(await db('users').where({ id }).del()) ? 'Không tìm thấy tài khoản.' : null;
  ve(req, res, { error }, 'Đã xóa tài khoản.');
});
router.post('/cai-dat/mat-khau', async (req, res) => {
  const b = req.body; const r = b.moi !== b.nhap_lai ? { error: 'Hai lần gõ mật khẩu mới không giống nhau.' } : await tk.doiMatKhau(req.user, b.cu, b.moi);
  if (r.phien) req.session.phien = r.phien; // máy này vẫn đăng nhập, các máy khác phải đăng nhập lại
  ve(req, res, r, 'Đã đổi mật khẩu.');
});
router.get('/cai-dat/sao-luu.xlsx', async (req, res) => {
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="lunar-quan-ly-${todayVN()}.xlsx"` }).send(await require('../lib/sao-luu').excel());
});
router.get('/cai-dat/ban-sao', async (req, res) => { res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="ban-sao-lunar-${todayVN()}.qlsao"` }).send(await banSao.tao()); });
router.post('/cai-dat/nap-ban-sao', express.raw({ type: () => true, limit: '30mb' }), async (req, res) => { const r = Buffer.isBuffer(req.body) ? await banSao.nap(req.body) : { error: 'Chưa chọn file.' }; res.json(r.error ? { loi: [r.error] } : { loi: [], ...r }); });
module.exports = router;
