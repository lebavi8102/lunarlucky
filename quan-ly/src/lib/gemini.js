/**
 * Gemini gói miễn phí: chỉ dùng để hiểu câu hỏi. Google có thể đọc và dùng nội dung gửi lên,
 * nên chỉ gửi câu hỏi đã che tên, số điện thoại, email; KHÔNG gửi số liệu hay kết quả tra.
 */
const db = require('../db'); const config = require('../config'); const settings = require('./settings');
const { KHAI } = require('./hoi'); const { slugify, todayVN } = require('./format');

const MAU = ['gemini-3.5-flash-lite', 'gemini-3.8-flash']; // mẫu đầu hết lượt hoặc bận thì thử mẫu sau
const KHOA = 'mat_gemini';
const LOI = {
  khoa: 'Khóa Gemini không dùng được. Chủ cửa hàng kiểm tra lại trong Cài đặt.',
  luot: 'Đã hết lượt hỏi miễn phí lúc này. Đợi 1 phút rồi thử lại; vẫn báo vậy thì hết lượt trong ngày, khoảng 15 giờ sẽ có lại. Các câu bấm sẵn vẫn dùng được.',
  mang: 'Chưa hỏi được Gemini, thử lại sau ít phút. Các câu bấm sẵn vẫn dùng được.',
};

/* ---------- Che thông tin riêng ---------- */
const bo = (s) => slugify(s).replace(/-/g, '');
const THUONG = new Set('khach hang mau cong ty tnhh cty tm thuong mai dich vu anh chi co chu bac em ong ba ban no nao nay con da chua giao don kho hop gio tien bao nhieu ai het sap thu ngay hom qua tuan thang nam moi mua dat lay coc tra tong nha cung cap ncc nguoi gi la va cua cho voi tu den ton dong can thieu le si xem kiem tra tim danh sach sang chieu toi may minh shop cua so han su dung mon tim cac nhung duoc bi roi khong ko k huy dang nhat nhieu lon tat ca ngan'.split(' ')); THUONG.delete('mai');
const XUNG = new Set(['anh', 'chi', 'co', 'chu', 'bac', 'em', 'ong', 'ba', 'ban', 'khach', 'ty', 'cty', 'shop', 'cap', 'ncc', 'truong', 'me', 'di', 'cau']);
async function tenBiet() {
  const [o, n, u, c, k, ds] = await Promise.all([db('orders').distinct('customer_name', 'nguoi_nhan'), db('nha_cung_cap').select('ten'), db('users').select('ten'), db('expenses').distinct('nguoi', 'nguoi_ung'), db('khach_hang').pluck('ten'), require('./nguoi-chi').ds()]);
  const doi = new Set(); const le = new Set(); const mot = new Set();
  for (const t of [...o.flatMap((x) => [x.customer_name, String(x.nguoi_nhan || '').split('·')[0]]), ...n.map((x) => x.ten), ...u.map((x) => x.ten), ...c.flatMap((x) => [x.nguoi, x.nguoi_ung]), ...k, ...ds].filter(Boolean)) {
    const w = slugify(t).split('-').filter(Boolean); w.forEach((x, i) => { if (!THUONG.has(x) && x.length > 1) le.add(x); if (w[i + 1] && !(THUONG.has(x) && THUONG.has(w[i + 1]))) doi.add(`${x} ${w[i + 1]}`); });
    const rieng = w.filter((x) => !THUONG.has(x)); if (rieng.length === 1) mot.add(rieng[0]);
  }
  const hang = new Set((await db('products').select('name')).flatMap((p) => slugify(p.name).split('-')));
  return { doi, le, mot, hang };
}
/** Thay tên, số điện thoại, email bằng TEN1, TEN2... Thà che thừa: phần mềm tự đổi lại trước khi tra. ten: danh sách chữ đã che, dùng chung cho cả cuộc hỏi. */
async function che(cau, ten) {
  const ma = (s) => { let i = ten.indexOf(s); if (i < 0) i = ten.push(s) - 1; return `TEN${i + 1}`; };
  const doan = []; const giu = (r) => { for (const m of cau.matchAll(r)) if (!doan.some(([a, b]) => m.index < b && m.index + m[0].length > a)) doan.push([m.index, m.index + m[0].length]); };
  giu(/[^\s@]+@[^\s@]+\.[^\s@]+/g); giu(/\+?\d(?:[ .()-]{0,2}\d){8,}/g); giu(/TEN\d+/g);
  const { doi, le, mot, hang } = await tenBiet(); const hoaHet = cau === cau.toUpperCase();
  const w = [...cau.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].filter((m) => !doan.some(([a, b]) => m.index >= a && m.index < b)).map((m) => ({ s: m[0], a: m.index, b: m.index + m[0].length, k: bo(m[0]), hoa: !hoaHet && /^\p{Lu}/u.test(m[0]), so: /\d/.test(m[0]) }));
  w.forEach((x, i) => {
    const t = w[i - 1]; const s = w[i + 1]; if (x.so) return;
    if (s && !s.so && doi.has(`${x.k} ${s.k}`)) { x.che = s.che = true; return; }
    if (x.che || (x.k === 'mai' && t && ['ngay', 'sang', 'chieu', 'toi', 'hom', 'trua'].includes(t.k))) return;
    const goi = t && XUNG.has(t.k); const thuong = THUONG.has(x.k);
    x.che = goi ? (x.hoa && !(thuong && !le.has(x.k))) || (!thuong && le.has(x.k)) : mot.has(x.k) || (!thuong && le.has(x.k) && (x.hoa || !hang.has(x.k))) || (t && x.hoa && !thuong && (t.che || le.has(x.k) || !hang.has(x.k)));
  });
  for (const x of w) if (x.che) { const c = doan.at(-1); if (c && c[2] && /^\s+$/.test(cau.slice(c[1], x.a))) c[1] = x.b; else doan.push([x.a, x.b, 1]); }
  let ra = ''; let o = 0; for (const [a, b] of doan.sort((x, y) => x[0] - y[0])) { ra += cau.slice(o, a) + ma(cau.slice(a, b)); o = b; }
  return ra + cau.slice(o);
}
const moChe = (a, ten) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/TEN(\d+)/gi, (_, i) => ten[i - 1] || '') : v]));

/* ---------- Gọi Gemini ---------- */
async function goi(duong, khoa, body) {
  try {
    const r = await fetch(`${config.geminiUrl}/v1beta/models/${duong}`, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'x-goog-api-key': khoa, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) { /* không phải JSON */ }
    if (r.ok && j) return { j };
    if (r.status === 401 || r.status === 403 || /API_KEY_INVALID/.test(t)) return { loi: 'khoa' };
    console.error(`[gemini] ${duong}: ${r.status} ${j?.error?.status || ''}`);
    return { loi: r.status === 429 ? 'luot' : 'mang' };
  } catch (e) { console.error(`[gemini] ${duong}: ${e.name}`); return { loi: 'mang' }; }
}
const DAN = () => { const nay = todayVN(); const thu = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  return `Bạn chọn hàm tra sổ cho phần mềm bán hộp quà ở Việt Nam. Hôm nay là ${thu}, ${nay}. Tuần bắt đầu từ thứ Hai.
Đọc câu hỏi, gọi hàm phù hợp với đúng điều kiện người hỏi nêu, không tự thêm điều kiện. Hỏi nhiều việc thì gọi nhiều hàm, tối đa 3.
TEN1, TEN2... là tên đã che, có thể là khách, nhà cung cấp hoặc tên hàng; chép nguyên mã vào tham số hợp nghĩa.
Hỏi cách làm hoặc nhờ làm hộ (tạo đơn, nhập hàng, sửa giá) thì gọi cach_lam.
"Nợ" không nói rõ là khách nợ cửa hàng. "Mình nợ", "phải trả" là nợ nhà cung cấp. Câu hỏi có thể gõ không dấu. Câu hỏi nối tiếp thì lấy điều kiện còn thiếu từ các câu trước.`; };

/** → { loi } hoặc { gui: câu đã gửi, ham: [{ ten, a }] }. phien = { ten: [], truoc: [] } của cuộc hỏi đang mở. */
async function hieu(cau, phien) {
  const khoa = await settings.mat(KHOA); if (!khoa) return { loi: 'Chưa nối Gemini. Chủ cửa hàng dán khóa trong Cài đặt; các câu bấm sẵn vẫn dùng được.' };
  const gui = await che(cau, phien.ten);
  const body = { systemInstruction: { parts: [{ text: DAN() }] }, contents: [{ role: 'user', parts: [{ text: `${phien.truoc.length ? `Các câu trước:\n${phien.truoc.join('\n')}\n\n` : ''}Câu hỏi: ${gui}` }] }],
    tools: [{ functionDeclarations: KHAI }], toolConfig: { functionCallingConfig: { mode: 'ANY' } }, generationConfig: { maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'low' } } };
  let r; for (const m of MAU) { r = await goi(`${m}:generateContent`, khoa, body); if (!r.loi || r.loi === 'khoa') break; }
  if (r.loi) return { loi: LOI[r.loi], gui };
  const da = new Set(); const parts = r.j.candidates?.[0]?.content?.parts;
  const ham = (Array.isArray(parts) ? parts : []).filter((p) => p?.functionCall?.name).map((p) => ({ ten: String(p.functionCall.name), goc: p.functionCall.args || {} })).filter((h) => { const k = JSON.stringify(h); return !da.has(k) && da.add(k); }).slice(0, 3);
  phien.truoc = [...phien.truoc, `- ${gui} → ${ham.map((h) => `${h.ten}(${JSON.stringify(h.goc)})`).join(', ').slice(0, 400) || 'không tra được'}`].slice(-3);
  return { gui, ham: ham.length ? ham.map((h) => ({ ten: h.ten, a: moChe(h.goc, phien.ten) })) : [{ ten: 'khong_tra_duoc', a: {} }] };
}

/** Lưu khóa sau khi hỏi thử Google (xem thông tin mẫu AI, không tốn lượt hỏi). */
async function luuKhoa(v) {
  const khoa = String(v || '').trim(); if (!/^[\w.-]{20,300}$/.test(khoa)) return { error: 'Khóa không đúng dạng, chép lại từ Google AI Studio.' };
  const r = await goi(MAU[0], khoa);
  if (r.loi === 'khoa') return { error: 'Google không nhận khóa này. Khóa mới tạo thì đợi 1 phút rồi thử lại.' };
  if (r.loi) return { error: 'Chưa kiểm tra được khóa với Google, thử lại sau ít phút.' };
  await settings.luuMat(KHOA, khoa); return {};
}
const xoaKhoa = () => settings.luuMat(KHOA, null);
const duoiKhoa = async () => { const k = await settings.mat(KHOA); return k ? k.slice(-4) : ''; };
module.exports = { MAU, che, moChe, hieu, luuKhoa, xoaKhoa, duoiKhoa };
