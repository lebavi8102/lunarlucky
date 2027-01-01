const fs = require('fs');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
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
const { todayVN, ymd, ngayGio, tenNgay } = require('../lib/format');
const tinhTrang = require('../lib/tinh-trang'); const may = require('../lib/may'); const khoaSo = require('../lib/khoa-so'); const nhatKy = require('../lib/nhat-ky'); const baoCaoThang = require('../lib/bao-cao-thang');
const { bao } = require('../lib/bao');
const banSao = require('../lib/ban-sao');
const tuSaoLuu = require('../lib/tu-sao-luu');
const vietqr = require('../lib/vietqr');

const router = express.Router();
/** Lưu xong thì về đúng mục vừa bấm. */
const VE = [[/^\/cai-dat$/, 'cua-hang'], [/\/ck$/, 'nhan-tien'], [/\/(nguoi|mat-khau)/, 'nguoi-dung'], [/\/(tu-sao-luu|sao-luu-ngay)$/, 'sao-luu'], [/\/khoa-so$/, 'khoa-so'], [/\/may\//, 'may'], [/\/nhat-ky\//, 'nhat-ky'], [/\/gmail-vat$/, 'ket-noi#gmail-vat'], [/\/bot$/, 'ket-noi#bot-chi'], [/\/ai$/, 'ket-noi#ai'], [/./, 'ket-noi#don-web']];
const ve = (req, res, r, xong) => { bao(req, r.error ? 'error' : 'success', r.error || xong); res.redirect(duoc(req.user, 'chu') ? `/cai-dat/${VE.find(([x]) => x.test(req.path))[1]}` : '/cai-dat'); };

router.get('/cai-dat', async (req, res) => (duoc(req.user, 'chu') ? res.render('cai-dat', { title: 'Cài đặt', MUC: tinhTrang.MUC, ...(await tinhTrang.xem(req.sessionID)) }) : res.render('tai-khoan', { title: 'Tài khoản', VAI })));
/** Từng mục: đường dẫn → số liệu cho trang đó. */
const TRANG = {
  'cua-hang': async () => ({}),
  'nhan-tien': async () => ({ ck: await vietqr.taiKhoan(), NGAN_HANG: vietqr.NGAN_HANG }),
  'nguoi-dung': async () => ({ VAI, nguoi: await db('users').orderBy('id') }),
  may: async (req) => ({ may: await may.danhSach(req.sessionID) }),
  'ket-noi': async () => ({ noi: web.daNoi(), khoaAi: await gemini.duoiKhoa(), noiGmail: await thuVat.daNoi(), noiBot: await botChi.daNoi(), homNay: todayVN(), soMau: Number((await db('products').count({ n: '*' }).first()).n) }),
  'sao-luu': async () => ({ noiGmail: await thuVat.daNoi(), trong: await banSao.conTrong(), sl: (await settings.all()).sl_bat === '1', HOP_SL: tuSaoLuu.HOP }),
  'khoa-so': async () => ({ thang: await baoCaoThang.cacThang() }),
  'nhat-ky': async (req) => {
    const chu = (v, n = 80) => String(v || '').trim().slice(0, n); const loc = { q: chu(req.query.q), nguoi: chu(req.query.nguoi), nhom: chu(req.query.nhom, 10), ngay: laNgay(req.query.ngay) ? req.query.ngay : '' }; const trang = Math.max(1, Math.min(100000, Number.parseInt(req.query.trang, 10) || 1));
    const r = await nhatKy.danhSach({ ...loc, nhom: loc.nhom === 'xoa' ? '' : loc.nhom, xoa: loc.nhom === 'xoa', tu: loc.ngay, den: loc.ngay, trang }); const ngay = []; for (const x of r.rows) { if (ngay.at(-1)?.[2] !== x.ngay) ngay.push([tenNgay(x.ngay), [], x.ngay]); ngay.at(-1)[1].push({ ...x, gio: ngayGio(x.created_at).split(' ')[1] }); }
    return { loc, coLoc: Object.values(loc).some(Boolean), NHOM: nhatKy.NHOM, nguoi: await nhatKy.nguoiCo(), ngay, trang, trangCuoi: r.trangCuoi, sangTrang: (n) => `/cai-dat/nhat-ky?${new URLSearchParams(Object.entries({ ...loc, trang: n }).filter(([, v]) => v))}` };
  },
};
for (const [muc, title] of tinhTrang.MUC) router.get(`/cai-dat/${muc}`, async (req, res) => res.render(`cd-${muc}`, { title, muc, MUC: tinhTrang.MUC, ...(await TRANG[muc](req)) }));

router.post('/cai-dat/khoa-so', async (req, res) => { const khoa = req.body.khoa === '1'; const r = await khoaSo.dat(req.body.thang, khoa); ve(req, res, r, r.den ? `${khoa ? 'Đã khóa sổ đến hết' : 'Đã mở khóa. Sổ còn khóa đến hết'} ${ymd(r.den)}.` : 'Đã mở khóa. Không còn tháng nào bị khóa.'); });
router.post('/cai-dat/may/:ma/ra', async (req, res) => { const r = await may.dangXuat(req.params.ma, req.sessionID); ve(req, res, r, `Đã đăng xuất máy ${r.may || 'lạ'} của ${r.nguoi}.`); });
router.post('/cai-dat/nhat-ky/:id/lai', async (req, res) => { const r = await nhatKy.layLai(Number(req.params.id) || 0, req.user.ten); ve(req, res, r, `Đã lấy lại ${r.ten}.`); });
router.post('/cai-dat', async (req, res) => {
  const b = req.body; const si = Number(b.don_si_tu); const han = Number(b.han_toi_thieu ?? 90); const it = Number(b.sap_het ?? (await settings.all()).sap_het); const ten = String(b.shop_name || '').trim().slice(0, 80); const vat = Number(b.vat_tu_2027 ?? (await settings.all()).vat_tu_2027);
  const error = !ten ? 'Ghi tên cửa hàng.' : !Number.isInteger(si) || si < 2 || si > 1000 ? 'Số hộp tính là đơn sỉ phải từ 2 đến 1000.' : !Number.isInteger(han) || han < 0 || han > 1000 ? 'Số ngày còn hạn phải từ 0 đến 1000.' : !Number.isInteger(it) || it < 0 || it > 10000 ? 'Mức nhắc sắp hết phải từ 0 đến 10000.' : ![8, 10].includes(vat) ? 'Mức VAT là 8 hoặc 10.' : vat !== Number((await settings.all()).vat_tu_2027) && (await khoaSo.den()) > '2026-12-31' ? 'Đã khóa sổ tháng có đơn tính mức VAT này. Mở khóa rồi mới đổi được.' : null;
  if (!error) await settings.save({ vat_tu_2027: vat, shop_name: ten, shop_phone: String(b.shop_phone || '').trim().slice(0, 40), don_si_tu: si, han_toi_thieu: han, sap_het: it });
  ve(req, res, { error }, 'Đã lưu.');
});
/* Tài khoản nhận tiền: làm mã QR cho khách chuyển khoản. Chỉ chủ xem và sửa trang này */
router.post('/cai-dat/ck', async (req, res) => {
  const xoa = req.body.xoa === '1'; const r = xoa ? { bin: '', so: '', ten: '' } : vietqr.kiem(req.body); if (!r.error) await settings.save({ ck_bin: r.bin, ck_so: r.so, ck_ten: r.ten });
  ve(req, res, r, xoa ? 'Đã bỏ tài khoản. Hóa đơn không còn mã QR.' : 'Đã lưu. Dùng app ngân hàng quét thử mã bên dưới.');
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
router.get('/cai-dat/ban-sao', async (req, res) => { const f = await banSao.raFile(); res.download(f, `ban-sao-lunar-${todayVN()}.qlsao`, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } }, () => banSao.boFile(f)); });
/** Nhận file vào đĩa rồi mới đọc từng dòng, nên file to mấy cũng không chiếm bộ nhớ của máy chủ. */
const TOI_DA = 500 * 1024 * 1024;
router.post('/cai-dat/nap-ban-sao', async (req, res) => {
  const f = banSao.tam(); let dai = 0; let r;
  try {
    await pipeline(req, new Transform({ transform(b, _, xong) { dai += b.length; xong(dai > TOI_DA ? Object.assign(new Error('to'), { status: 413 }) : null, b); } }), fs.createWriteStream(f));
    r = dai ? await banSao.nap(f, { thieuAnh: req.query.thieu === '1' }) : { error: 'Chưa chọn file.' };
  } finally { await banSao.boFile(f); }
  res.json(r.error ? { loi: [r.error], thieu: r.thieu || 0 } : { loi: [], ...r });
});
/* Tự sao lưu mỗi đêm vào Gmail đang nối */
const lamNgay = () => Promise.race([tuSaoLuu.lam(), new Promise((z) => { setTimeout(z, 20000, { dang: true }).unref(); })]); // ảnh nhiều thì để chạy tiếp phía sau
const xongSl = (r) => (r.dang ? 'Đang gửi bản sao, khoảng 1 phút nữa mở lại trang này để xem.' : 'Đã sao lưu vào Gmail.');
router.post('/cai-dat/tu-sao-luu', async (req, res) => {
  if (req.body.bat !== '1') { await tuSaoLuu.bat(false); return ve(req, res, {}, 'Đã tắt tự sao lưu. Các bản đã gửi vẫn còn trong Gmail.'); }
  if (!(await thuVat.daNoi())) return ve(req, res, { error: 'Nối Gmail nhận hóa đơn trước, rồi bật tự sao lưu.' });
  await tuSaoLuu.bat(true); const r = await lamNgay(); ve(req, res, r, `Đã bật tự sao lưu. ${xongSl(r)}`);
});
router.post('/cai-dat/sao-luu-ngay', async (req, res) => { const r = await lamNgay(); ve(req, res, r, xongSl(r)); });
module.exports = router;
