// Link catalogue PDF kèm mã phiên bản (?v=hash nội dung file) — 01/12/2026.
// Thay file PDF (cùng tên) → mã đổi → trình duyệt/Zalo tải bản mới ngay, không dùng bản cũ đã lưu (trước đây nhớ 7 ngày).
// Chỉ gắn mã cho file nằm trong public/catalogue của chính web; link ngoài (Drive…) giữ nguyên.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = path.join(__dirname, '../../public');
const cache = new Map(); // đường dẫn → { mtime, size, v }

function version(rel) {
  const abs = path.join(DIR, rel);
  if (!abs.startsWith(path.join(DIR, 'catalogue'))) return '';
  let st;
  try { st = fs.statSync(abs); } catch (_) { return ''; }
  const c = cache.get(abs);
  if (c && c.mtime === st.mtimeMs && c.size === st.size) return c.v;
  const v = crypto.createHash('sha1').update(fs.readFileSync(abs)).digest('hex').slice(0, 10);
  cache.set(abs, { mtime: st.mtimeMs, size: st.size, v });
  return v;
}

function catalogueLink(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  let u;
  try { u = new URL(raw, 'https://lunarlucky.vn'); } catch (_) { return raw; }
  if (!/(^|\.)lunarlucky\.vn$|^localhost$|^127\.0\.0\.1$/.test(u.hostname)) return raw;
  if (!u.pathname.startsWith('/catalogue/')) return raw;
  const v = version(decodeURIComponent(u.pathname));
  if (!v) return raw;
  u.searchParams.set('v', v);
  return /^https?:\/\//.test(raw) ? u.toString() : u.pathname + u.search + u.hash;
}

module.exports = { catalogueLink };
