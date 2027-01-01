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
const may = require('./lib/may');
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
  strictTransportSecurity: config.isProd, referrerPolicy: { policy: 'same-origin' }, // nút quay lại cần biết vừa ở trang nào của phần mềm; trang ngoài không nhận được gì
}));
app.use(compression());
app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/img/favicon.svg')); // trình duyệt tự xin: trả trước phần phiên, kẻo cookie mới đè lên phiên vừa đăng nhập
app.get('/healthz', async (req, res) => { try { await db.raw('select 1'); res.type('text/plain').send('ok'); } catch { res.status(503).type('text/plain').send('db'); } });
// Trang được mở lại ngay từ máy khách: chỉ trang xem và lập phiếu, không có trang đếm hàng, cài đặt, bản in
const GIU = /^\/(|khac|hang-hoa(\/\d+)?|ban-hang|tao-set|don-hang(\/\d+)?|khach-hang(\/[^/]+)?|so-quy|bao-cao|bao-gia|tra-hang|nhap-hang(\/tao)?|nha-cung-cap(\/\d+)?|dong-hop|can-mua|han-dung|kiem-kho)$/;
const SW = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8').replace('/*GIU*/', () => String(GIU));
app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').type('text/javascript').send(SW)); // không để máy chủ trung gian giữ bản cũ
// Lúc web đổi bản, bản cũ có thể bị hỏi file của bản mới: đừng để máy khách giữ nhầm file cũ cả tháng
app.use((req, res, next) => { if (req.query.v && req.query.v !== MA) res.set('Cache-Control', 'no-store'); next(); });
app.use(express.static(tinh, { maxAge: config.isProd ? '30d' : 0 }));
app.use(express.urlencoded({ extended: false, limit: '2mb' })); // ảnh mẫu hàng gửi kèm trong form
app.use((req, res, next) => (req.method === 'GET' ? db.nho.trong(next) : next())); // xem trang thì dùng số đã nhớ, ghi thì luôn đọc thẳng database
app.use(session({
  name: 'quanly.sid', secret: config.sessionSecret, store: new KnexStore(db), resave: false, saveUninitialized: false, rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 14 * 86400000 },
}));

app.use(async (req, res, next) => {
  const u = req.session.uid ? await db('users').where({ id: req.session.uid }).first() : null;
  req.user = u && u.phien === req.session.phien ? u : null; if (req.user) may.cham(req);
  const ban = req.user && req.method === 'GET' ? `${MA}-${fmt.todayVN()}-${req.user.id}-${db.nho.ban()}` : ''; // đổi số liệu, sang ngày mới, đổi bản phần mềm thì khác
  if (req.path === '/ban') return res.set('Cache-Control', 'no-store').status(ban ? 200 : 401).json({ ban });
  const san = !!req.get('x-san'); const flash = san ? null : req.session.flash || null; // tải sẵn thì không lấy mất câu báo của trang thật
  res.locals.ban = ban && !flash && GIU.test(req.path) && !req.query.xuat && !req.query.xong ? ban : ''; if (res.locals.ban) res.set('X-Ban', ban);
  res.locals.theoBan = ban && !req.query.xuat && !req.query.xong ? ban : ''; res.locals.coSo = GIU.test(req.path); // để trang đang mở tự biết khi có số mới, bản mới (js/nhanh.js)
  res.locals.chuaXem = req.user && req.method === 'GET' ? await require('./lib/thong-bao').dem(req.user) : 0;
  res.locals.coMay = req.session.may ? 1 : '';
  Object.assign(res.locals, {
    G: '', user: req.user, duoc: (viec) => duoc(req.user, viec), path: req.path, s: await require('./lib/settings').all(), fmt, money: fmt.money, ORDER_STATUS, PAYMENT_STATUS,
    asset: (p) => `${p}?v=${MA}`, vnd: (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0),
    nhung: (x) => JSON.stringify(x).replace(/</g, '\\u003c'), // JSON nhúng trong trang: chặn "</script>" trong tên khách/hàng
    flash,
    voi: (o) => { const q = new URLSearchParams(Object.entries(req.query).filter(([k, v]) => typeof v === 'string' && !['xuat', 'trang', 'in'].includes(k))); for (const [k, v] of Object.entries(o)) if (v) q.set(k, v); else q.delete(k); return `${req.path}?${q}`; }, // đổi 1 mục, giữ các bộ lọc khác
    xuat: (kieu = '1') => { const q = new URLSearchParams(Object.entries(req.query).filter(([k, v]) => typeof v === 'string' && !['xuat', 'trang', 'in'].includes(k))); q.set('xuat', kieu); return `${req.path}?${q}`; }, // link "Xuất file" giữ nguyên bộ lọc
  });
  if (flash) delete req.session.flash;
  if (req.user) res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(csrfProtection);
app.use(require('./routes/dang-nhap'));
app.use(gac); // từ đây trở xuống: đã đăng nhập và đúng quyền
app.use(require('./lib/nhat-ky').theoDoi); // ghi lại ai làm gì, cho mọi đường ghi ở dưới
app.use(require('./routes/cai-dat'));
app.use(require('./routes/thong-bao'));
app.use(require('./routes/hoi'));
app.use(require('./routes/kiem-hang'));
app.use(require('./routes/hang-ve'));
app.use(require('./routes/gia-nhap'));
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
