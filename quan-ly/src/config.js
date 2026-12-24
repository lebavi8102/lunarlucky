const path = require('path');

const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });

const isProd = process.env.NODE_ENV === 'production';
// Chạy chung tiến trình với web (QUAN_LY_HOST): mọi biến của phần mềm có chữ QUAN_LY_ đứng trước, không dùng nhầm biến của web
const nhung = !!process.env.QUAN_LY_HOST;
const bien = (ten) => process.env[nhung ? `QUAN_LY_${ten}` : ten];
const batBuoc = (ten, macDinh) => {
  if (bien(ten)) return bien(ten);
  if (isProd) throw new Error(`Thiếu biến môi trường bắt buộc: ${nhung ? 'QUAN_LY_' : ''}${ten}`);
  return macDinh;
};

/** DATABASE_URL dạng mysql://user:pass@host:port/ten?ssl-mode=REQUIRED. Không có thì dùng file SQLite trên máy. */
function ketNoi() {
  // Chạy chung: không đặt riêng thì dùng máy chủ database của web nhưng ở database tên quan_ly
  const url = bien('DATABASE_URL') || (nhung && process.env.DATABASE_URL ? process.env.DATABASE_URL.trim().replace(/^(mysql:\/\/[^/]+)\/[^?]*/, '$1/quan_ly') : '');
  if (!url) {
    if (isProd) throw new Error('Thiếu biến môi trường bắt buộc: DATABASE_URL');
    return { client: 'better-sqlite3', connection: { filename: path.resolve(root, bien('SQLITE_FILE') || './data/quan-ly.sqlite') } };
  }
  let u = null;
  try { u = new URL(url.trim()); } catch { /* báo bên dưới */ }
  if (!u || u.protocol !== 'mysql:') throw new Error('DATABASE_URL không hợp lệ, cần dạng mysql://...');
  if (nhung && process.env.DATABASE_URL) { const w = new URL(process.env.DATABASE_URL.trim()); if (w.host === u.host && w.pathname === u.pathname) throw new Error('Database của phần mềm trùng database của web, phải để riêng.'); }
  const ssl = /required|verify/i.test(u.searchParams.get('ssl-mode') || '') || (nhung && process.env.DB_SSL === 'true');
  return {
    client: 'mysql2',
    connection: {
      host: u.hostname, port: Number(u.port) || 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, ''), charset: 'utf8mb4', connectTimeout: 10000, enableKeepAlive: true, keepAliveInitialDelay: 10000,
      ssl: ssl ? { rejectUnauthorized: true, ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, '\n') } : {}) } : undefined,
    },
  };
}

module.exports = {
  isProd,
  nhung,
  port: Number(process.env.PORT) || 3080,
  sessionSecret: batBuoc('SESSION_SECRET', 'chi-dung-tren-may-thu'),
  maCaiDat: batBuoc('MA_CAI_DAT', ''), // phải gõ đúng mã này mới tạo được tài khoản đầu tiên
  webUrl: (bien('WEB_URL') || 'https://lunarlucky.vn').replace(/\/$/, ''),
  webKey: bien('WEB_KEY') || '', // trùng QUAN_LY_KEY bên web; trống = không nối với web
  geminiUrl: (bien('GEMINI_URL') || 'https://generativelanguage.googleapis.com').replace(/\/$/, ''),
  imapUrl: bien('IMAP_URL') || 'imaps://imap.gmail.com:993', // chỉ đổi khi thử trên máy
  db: ketNoi(),
};
