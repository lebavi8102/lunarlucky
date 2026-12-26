/** Kiểm thử tải đoạn chat Fanpage (Facebook giả lập). Chạy: node test/export-chats.js (database local) */
const db = require('../src/db');
if (db.isMysql) { console.error('Chỉ chạy với database local.'); process.exit(1); }
process.env.FB_PAGE_TOKEN = 'token-gia';
const x = require('../src/lib/export-chats');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fails++; };
const P = `xuat${Date.now()}`;
const msg = (id, message) => ({ from: { id, name: 'Tên Khách' }, message, created_time: '2026-12-20T03:00:00+0000' });
(async () => {
  try {
    await db.migrate.latest();
    await db('conv_log').insert({ psid: P, role: 'ai', text: 'Dạ em là máy', created_ms: Date.now() });
    const pages = { '': { data: [{ id: 't1', messages: { data: [msg('1', 'Dạ em gửi giá ạ'), msg('1', 'Dạ em là máy'), msg('9', 'gọi 0912 345 678, a@b.vn, 50-100 set 450.000 nhé')] } }], paging: { next: 'https://x?access_token=LO', cursors: { after: 'A' } } },
      A: { data: [{ id: 't2', messages: { data: [msg('8', '')] } }], paging: { cursors: { after: 'B' } } } };
    const go = async (stop) => { const out = []; await x.run((l) => out.push(l), stop); return out; };
    x._set({ getMe: async () => '1', getPage: async (a) => pages[a] });
    const out = await go();
    const a = JSON.parse(out[0]);
    ok(a.tin.map((t) => t.ai).join() === 'khach,may,shop', 'Đúng người, đúng thứ tự, tách tin máy với tin người thật');
    ok(a.tin[0].noi_dung === 'gọi [SĐT], [email], 50-100 set 450.000 nhé', 'Che SĐT + email, giữ nguyên giá và số lượng');
    ok(JSON.parse(out[1]).tin[0].noi_dung === '[ảnh/tệp]', 'Tin ảnh');
    ok(JSON.parse(out[2]).ket_thuc === 'du' && JSON.parse(out[2]).so_cuoc_chat === 2, 'Đọc hết các trang, báo đủ');
    ok(!/Tên Khách|access_token|token-gia|t1/.test(out.join('')), 'Không lộ tên hồ sơ, mã khách, mã Facebook');
    x._set({ getPage: async (c) => { if (c) throw new Error('Facebook 400: hết hạn'); return pages['']; } });
    ok(JSON.parse((await go()).at(-1)).ket_thuc === 'loi', 'Facebook lỗi giữa chừng: báo rõ là chưa đủ');
    ok(JSON.parse((await go(() => true)).at(-1)).ket_thuc === 'dung_giua_chung', 'Đóng trình duyệt thì dừng');
  } finally { await db('conv_log').where({ psid: P }).del(); await db.destroy(); }
  console.log(fails ? `${fails} lỗi` : 'Đạt hết'); process.exit(fails ? 1 : 0);
})();
