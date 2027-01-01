const express = require('express');
const crypto = require('crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const tk = require('../lib/tai-khoan');
const nk = require('../lib/nhat-ky');
const may = require('../lib/may');

const router = express.Router();
const gioiHan = rateLimit({ windowMs: 10 * 60000, limit: 10, keyGenerator: (req) => ipKeyGenerator((config.isProd && req.get('cf-connecting-ip')) || req.ip), skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, requestWasSuccessful: (req, res) => res.statusCode < 400,
  handler: (req, res) => res.status(429).render('loi', { title: 'Thử lại sau', chu: 'Đăng nhập sai nhiều lần. Chờ 10 phút rồi thử lại.' }) });
const vao = (req, u) => new Promise((ok, loi) => { req.session.regenerate((e) => { if (e) return loi(e); req.session.uid = u.id; req.session.phien = u.phien; ok(); }); });
const chuaCo = async () => !(await db('users').first('id'));
const giong = (a, b) => { const x = (s) => crypto.createHash('sha256').update(String(s)).digest(); return crypto.timingSafeEqual(x(a), x(b)); };
const den = (v) => (/^\/(?![/\\])[^\s\\]*$/.test(String(v || '')) ? String(v) : '/');

router.get('/dang-nhap', async (req, res) => {
  if (req.user) return res.redirect('/');
  if (await chuaCo()) return res.redirect('/lan-dau');
  res.render('dang-nhap', { title: 'Đăng nhập', loi: null, dangNhap: '', den: den(req.query.den) });
});
router.post('/dang-nhap', gioiHan, async (req, res) => {
  const u = await tk.kiemTra(req.body.dang_nhap, req.body.mat_khau);
  if (!u) { const co = await tk.coTen(req.body.dang_nhap); if (co) nk.tu({ nguoi: co.ten, nhom: 'vao', viec: `Gõ sai mật khẩu trên ${may.ten(req.get('user-agent'))}` }); }
  if (!u) return res.status(401).render('dang-nhap', { title: 'Đăng nhập', loi: 'Tên đăng nhập hoặc mật khẩu chưa đúng.', dangNhap: String(req.body.dang_nhap || '').slice(0, 60), den: den(req.body.den) });
  await vao(req, u); nk.tu({ nguoi: u.ten, nhom: 'vao', viec: `Đăng nhập trên ${may.ten(req.get('user-agent'))}` });
  res.redirect(den(req.body.den));
});

// Lần đầu mở phần mềm: tạo tài khoản chủ. Có 1 tài khoản rồi thì trang này đóng hẳn.
router.get('/lan-dau', async (req, res) => ((await chuaCo()) ? res.render('lan-dau', { title: 'Tạo tài khoản đầu tiên', loi: null, b: {}, canMa: !!config.maCaiDat }) : res.redirect('/dang-nhap')));
router.post('/lan-dau', gioiHan, async (req, res) => {
  if (!(await chuaCo())) return res.redirect('/dang-nhap');
  const b = req.body; const sai = config.maCaiDat && !giong(b.ma, config.maCaiDat);
  const r = sai ? { error: 'Mã cài đặt chưa đúng.' } : b.mat_khau !== b.nhap_lai ? { error: 'Hai lần gõ mật khẩu không giống nhau.' } : await tk.tao({ ten: b.ten, dangNhap: b.dang_nhap, matKhau: b.mat_khau, vai: 'chu' });
  if (r.error) return res.status(422).render('lan-dau', { title: 'Tạo tài khoản đầu tiên', loi: r.error, b: { ten: b.ten, dang_nhap: b.dang_nhap }, canMa: !!config.maCaiDat });
  await vao(req, r.user);
  res.redirect('/');
});
router.post('/dang-xuat', async (req, res) => { await require('../lib/thong-bao').boMay(req.session.may); req.session.destroy(() => res.clearCookie('quanly.sid').redirect('/dang-nhap')); }); // đăng xuất thì máy này thôi nhận thông báo

router.use((req, res, next) => (req.user ? next() : req.method === 'GET' ? res.redirect(`/dang-nhap${req.originalUrl === '/' ? '' : `?den=${encodeURIComponent(req.originalUrl)}`}`) : res.redirect('/dang-nhap')));
module.exports = router;
