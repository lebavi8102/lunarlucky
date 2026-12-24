const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const compression = require('compression');
const config = require('./config');
const db = require('./db');
const KnexStore = require('./lib/session-store');
const fmt = require('./lib/format');
const { duoc, gac } = require('./lib/quyen');
const { csrfProtection } = require('./lib/csrf');
const { ORDER_STATUS, PAYMENT_STATUS } = require('./lib/orders');

const app = express();
const root = path.join(__dirname, '..');
const tinh = path.join(root, 'public');
// Đổi CSS/JS thì mã đổi → điện thoại tải bản mới thay vì dùng bản cũ đã lưu
const h = crypto.createHash('sha1');
for (const d of ['css', 'js']) for (const f of fs.readdirSync(path.join(tinh, d)).sort()) h.update(fs.readFileSync(path.join(tinh, d, f)));
const MA = h.digest('hex').slice(0, 10);

app.set('view engine', 'ejs');
app.set('views', path.join(root, 'views'));
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'blob:'], upgradeInsecureRequests: config.isProd ? [] : null,
  } },
  strictTransportSecurity: config.isProd,
}));
app.use(compression());
app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/img/favicon.svg')); // trình duyệt tự xin: trả trước phần phiên, kẻo cookie mới đè lên phiên vừa đăng nhập
app.get('/healthz', async (req, res) => { try { await db.raw('select 1'); res.type('text/plain').send('ok'); } catch { res.status(503).type('text/plain').send('db'); } });
app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'sw.js'))); // không để máy chủ trung gian giữ bản cũ
// Lúc web đổi bản, bản cũ có thể bị hỏi file của bản mới: đừng để máy khách giữ nhầm file cũ cả tháng
app.use((req, res, next) => { if (req.query.v && req.query.v !== MA) res.set('Cache-Control', 'no-store'); next(); });
app.use(express.static(tinh, { maxAge: config.isProd ? '30d' : 0 }));
app.use(express.urlencoded({ extended: false, limit: '2mb' })); // ảnh mẫu hàng gửi kèm trong form
app.use(session({
  name: 'quanly.sid', secret: config.sessionSecret, store: new KnexStore(db), resave: false, saveUninitialized: false, rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 14 * 86400000 },
}));

app.use(async (req, res, next) => {
  const u = req.session.uid ? await db('users').where({ id: req.session.uid }).first() : null;
  req.user = u && u.phien === req.session.phien ? u : null;
  res.locals.chuaXem = req.user && req.method === 'GET' ? await require('./lib/thong-bao').dem(req.user) : 0;
  res.locals.coMay = req.session.may ? 1 : '';
  Object.assign(res.locals, {
    G: '', user: req.user, duoc: (viec) => duoc(req.user, viec), path: req.path, s: await require('./lib/settings').all(), fmt, money: fmt.money, ORDER_STATUS, PAYMENT_STATUS,
    asset: (p) => `${p}?v=${MA}`, vnd: (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0),
    nhung: (x) => JSON.stringify(x).replace(/</g, '\\u003c'), // JSON nhúng trong trang: chặn "</script>" trong tên khách/hàng
    flash: req.session.flash || null,
    voi: (o) => { const q = new URLSearchParams(Object.entries(req.query).filter(([k, v]) => typeof v === 'string' && !['xuat', 'trang', 'in'].includes(k))); for (const [k, v] of Object.entries(o)) if (v) q.set(k, v); else q.delete(k); return `${req.path}?${q}`; }, // đổi 1 mục, giữ các bộ lọc khác
    xuat: (kieu = '1') => { const q = new URLSearchParams(Object.entries(req.query).filter(([k, v]) => typeof v === 'string' && !['xuat', 'trang', 'in'].includes(k))); q.set('xuat', kieu); return `${req.path}?${q}`; }, // link "Xuất file" giữ nguyên bộ lọc
  });
  delete req.session.flash;
  if (req.user) res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(csrfProtection);
app.use(require('./routes/dang-nhap'));
app.use(gac); // từ đây trở xuống: đã đăng nhập và đúng quyền
app.use(require('./routes/cai-dat'));
app.use(require('./routes/thong-bao'));
app.use(require('./routes/hoi'));
app.use(require('./routes/kiem-hang'));
app.use(require('./routes/dong-hop'));
app.use(require('./routes/bao-gia'));
app.use(require('./routes/tao-set'));
app.use(require('./routes/hoa-don-vat'));
app.use(require('./routes/quan-ly'));

app.use((req, res) => res.status(404).render('loi', { title: 'Không tìm thấy', chu: 'Không tìm thấy trang này.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const chu = status === 413 ? 'File hoặc ảnh quá lớn, chọn file khác.' : status < 500 ? err.message : 'Có lỗi xảy ra, thử lại sau ít phút.';
  res.status(status);
  if (/\/((doc|nhap)-file|nap-ban-sao)$/.test(req.path)) return res.json({ loi: [chu] });
  if (!res.locals.asset) return res.type('text/plain').send(chu);
  res.render('loi', { title: 'Có lỗi', chu });
});
module.exports = app;
