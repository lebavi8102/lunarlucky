const vnd = new Intl.NumberFormat('en-US'); // cùng kiểu số với các bảng

function money(n) {
  return `${vnd.format(Math.round(Number(n) || 0))}₫`;
}

/** Chuyển mọi dạng thời gian từ MySQL/SQLite về Date. */
function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number') return new Date(v);
  const s = String(v);
  if (/^\d+$/.test(s)) return new Date(Number(s));
  // SQLite CURRENT_TIMESTAMP là UTC dạng "YYYY-MM-DD HH:MM:SS"
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return new Date(s.replace(' ', 'T') + 'Z');
  return new Date(s);
}

const dateFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});
const dateTimeFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const longDateFmt = new Intl.DateTimeFormat('vi-VN', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});

function date(v) {
  const d = toDate(v);
  return d ? dateFmt.format(d) : '';
}
function dateTime(v) {
  const d = toDate(v);
  return d ? dateTimeFmt.format(d) : '';
}
function longDate(v) {
  const d = toDate(v);
  return d ? longDateFmt.format(d) : '';
}
/** "2027-01-25" -> "25/01/2027" */
function ymd(s) {
  if (String(s || '').includes('~')) { const [d, mau] = s.split('~'); return [ymd(d), mau].filter(Boolean).join(', '); } // nhãn lô có màu (lib/lo.js)
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/** Đầu nhóm ngày trong danh sách: "Hôm nay 24/12/2026", "Thứ Hai, 14/12/2026" */
const thuFmt = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' });
const tenNgay = (v) => { const d = toDate(v); if (!d) return ''; const s = date(d); return s === date(Date.now()) ? `Hôm nay ${s}` : s === date(Date.now() - 86400000) ? `Hôm qua ${s}` : `${thuFmt.format(d)}, ${s}`; };
/** "24/12/2026 20:15" */
const ngayGio = (v) => { const d = toDate(v); return d ? `${date(d)} ${new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' }).format(d)}` : ''; };

/** Nhãn lô "2027-01-25~Xanh" -> "Xanh, hạn 25/01/2027" */
const nhanLo = (s) => { const [d, mau] = String(s || '').split('~'); return [mau, d && `${mau ? 'hạn' : 'Hạn'} ${ymd(d)}`].filter(Boolean).join(', '); };

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
function todayVN(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
}

/** Mã phiếu ngắn theo số thứ tự: PN000012. maTam: giữ chỗ tới khi có số thứ tự. */
const maSo = (dau, id) => `${dau}${String(id).padStart(6, '0')}`;
const maTam = () => `tam-${require('crypto').randomBytes(7).toString('hex')}`;

function slugify(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

function lines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseJson(text, fallback) {
  if (text == null || text === '') return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

/** Kênh khách đến / kênh chốt đơn. */
const SOURCES = { web: 'Website', ai: 'AI tư vấn', ai_fb: 'AI Fanpage', facebook: 'Facebook', zalo: 'Zalo', instagram: 'Instagram', tiktok: 'TikTok', phone: 'Điện thoại', other: 'Khác' };
const sourceLabel = (s) => SOURCES[s] || SOURCES.web;

/** Buổi giao (Hà Nội). */
const SLOTS = { sang: 'Sáng (8h–12h)', chieu: 'Chiều (13h–17h)', toi: 'Tối (18h–20h)' };
const slotLabel = (s) => SLOTS[s] || '';
/** "20/10/2026 · Sáng (8h–12h)" */
const deliveryWhen = (o) => [ymd(o.delivery_date), slotLabel(o.delivery_slot)].filter(Boolean).join(' · ');

function normalizePhone(p) {
  return String(p || '').replace(/[^\d+]/g, '');
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Chấm màu cạnh tên màu của hàng: "Xanh biển" → mã màu; tên lạ thì không có chấm. */
const CHAM_MAU = [['xanh lá', '#2f8f4e'], ['xanh rêu', '#5d6b34'], ['xanh biển', '#1f6fc4'], ['xanh ngọc', '#1ba39c'], ['xanh', '#2453b8'], ['đỏ', '#c8202f'], ['gold', '#c9a04e'], ['vàng', '#eab82e'], ['trắng', '#ffffff'], ['kem', '#f3e6cb'], ['be', '#dcc7a1'], ['nâu', '#7a4a28'], ['cam', '#ee7a1c'], ['hồng', '#ec7fa5'], ['tím', '#7b4bb0'], ['đen', '#1d1d22'], ['bạc', '#b9bec8'], ['xám', '#8a909c']];
const maMau = (t) => { const s = String(t || '').normalize('NFC').toLowerCase(); return (CHAM_MAU.find(([k]) => s === k || s.startsWith(`${k} `)) || [])[1] || ''; };

module.exports = { esc, maMau, maSo, maTam, tenNgay, ngayGio,
  SLOTS, slotLabel, deliveryWhen, SOURCES, sourceLabel,
  money, toDate, date, dateTime, longDate, ymd, nhanLo, todayVN, slugify, lines, parseJson, truncate,
  normalizePhone,
};
