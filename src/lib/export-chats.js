/**
 * Tải toàn bộ hội thoại Fanpage (Messenger) để chủ shop học giọng tư vấn. CHỈ ĐỌC: không gửi tin, không đánh dấu đã xem.
 * Không kèm tên hay mã khách; che số điện thoại, email. Gửi dần từng dòng (mỗi dòng 1 cuộc chat, dạng JSON) để không tốn bộ nhớ.
 */
const db = require('../db');

const GRAPH = `https://graph.facebook.com/${process.env.FB_GRAPH_VERSION || 'v23.0'}`;
const mask = (t) => String(t || '')
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
  .replace(/(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g, '[SĐT]')
  .slice(0, 2000);

let getPage = async (after) => {
  const q = new URLSearchParams({ platform: 'messenger', limit: '20', fields: 'messages.limit(100){message,from,created_time}' });
  if (after) q.set('after', after);
  const r = await fetch(`${GRAPH}/me/conversations?${q}`, {
    headers: { Authorization: `Bearer ${process.env.FB_PAGE_TOKEN}` }, signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Facebook ${r.status}: ${String((j.error && j.error.message) || '').slice(0, 200)}`);
  return j;
};
let getMe = async () => {
  const r = await fetch(`${GRAPH}/me?fields=id`, { headers: { Authorization: `Bearer ${process.env.FB_PAGE_TOKEN}` }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Facebook ${r.status}: không đọc được mã trang`);
  return String((await r.json()).id);
};

/** write(dòng) → false/true; stopped() → true khi trình duyệt đã đóng. Dòng cuối luôn cho biết đã đủ hay dừng giữa chừng. */
async function run(write, stopped = () => false, maxChats = 10000) {
  let n = 0;
  let after = '';
  const seen = new Set();
  try {
    const me = await getMe();
    const aiTexts = new Set((await db('conv_log').where({ role: 'ai' }).select('text')).map((x) => x.text.trim()));
    while (!stopped() && n < maxChats) {
      const page = await getPage(after);
      for (const c of page.data || []) {
        const msgs = ((c.messages && c.messages.data) || []).slice().reverse(); // Facebook trả mới nhất trước
        const tin = msgs.filter((m) => m.message || m.from).map((m) => {
          const text = String(m.message || '').trim();
          const shop = m.from && String(m.from.id) === me;
          return { ai: !shop ? 'khach' : text && aiTexts.has(text.slice(0, 1000)) ? 'may' : 'shop', luc: m.created_time, noi_dung: text ? mask(text) : '[ảnh/tệp]' };
        });
        if (!tin.length) continue;
        n++;
        await write(JSON.stringify({ so: n, tin, ...(c.messages && c.messages.paging && c.messages.paging.next ? { con_tin_cu_hon: true } : {}) }) + '\n');
      }
      const next = page.paging && page.paging.next && page.paging.cursors && page.paging.cursors.after;
      if (!next || seen.has(next)) { await write(JSON.stringify({ ket_thuc: 'du', so_cuoc_chat: n }) + '\n'); return n; }
      seen.add(next);
      after = next;
    }
    await write(JSON.stringify({ ket_thuc: 'dung_giua_chung', so_cuoc_chat: n }) + '\n');
  } catch (err) {
    console.error('[tải đoạn chat] lỗi:', err.message);
    await write(JSON.stringify({ ket_thuc: 'loi', so_cuoc_chat: n, loi: err.message }) + '\n');
  }
  return n;
}

module.exports = { run, mask, _set: (f) => { if (f.getPage) getPage = f.getPage; if (f.getMe) getMe = f.getMe; } };
