/**
 * Kiểm thử bot KẾ TOÁN (giả lập Telegram + Claude — KHÔNG gọi API thật, không tốn tiền):
 * ghi sổ từ tin nhắn / ảnh hóa đơn, nút Lưu / Đổi loại / Bỏ, quyền quản trị viên, báo cáo, VAT, xuất Excel + ảnh,
 * nhập hàng không trừ lãi 2 lần.
 * Chạy: node test/ke-toan.js   (chỉ database local)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
process.env.ANTHROPIC_API_KEY = 'test-key-khong-dung-that';
const db = require('../src/db');
const settings = require('../src/lib/settings');
const config = require('../src/config');
const tg = require('../src/lib/telegram-orders');
const kt = require('../src/lib/ke-toan');
const profit = require('../src/lib/profit');
const { todayVN } = require('../src/lib/format');

if (db.isMysql && !process.env.ALLOW_REMOTE) {
  console.error('Test này ghi dữ liệu — chỉ chạy với database local.');
  process.exit(1);
}

const GROUP = -1007770001;
const THREAD = 4242;
const ADMIN = 101;
const STAFF = 777; // không phải quản trị viên
const sent = [];
const docs = [];
const sheetCalls = [];
config.telegram.token = 'test-token';
global.fetch = async (url, opt = {}) => {
  if (String(url).startsWith('https://script.google.com/')) { // Google Sheet giả
    const body = JSON.parse(opt.body);
    sheetCalls.push(body);
    const okKey = body.khoa === 'khoa-thu';
    return { ok: true, status: 200, text: async () => JSON.stringify(okKey ? { ok: true, dong: 5 + sheetCalls.length } : { ok: false, loi: 'Sai khóa' }) };
  }
  if (!String(url).startsWith('https://api.telegram.org/')) throw new Error(`Test chặn gọi mạng ngoài: ${url}`);
  if (url.includes('/file/bot')) return { ok: true, status: 200, arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0]) };
  const method = url.split('/').pop();
  if (method === 'sendDocument') {
    const fd = opt.body; const f = fd.get('document');
    docs.push({ name: f.name, size: f.size, caption: fd.get('caption'), thread: fd.get('message_thread_id') });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  }
  const body = JSON.parse(opt.body || '{}');
  if (method === 'getChatMember') return { ok: true, status: 200, json: async () => ({ ok: true, result: { status: body.user_id === STAFF ? 'member' : 'administrator' } }) };
  if (method === 'getFile') return { ok: true, status: 200, json: async () => ({ ok: true, result: { file_path: 'photos/hd.jpg' } }) };
  sent.push({ method, ...body });
  return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 900 + sent.length } }) };
};

// Claude giả: đọc chữ trong tin → trả công cụ tương ứng
let aiCalls = 0;
kt._setClient({ messages: { create: async (p) => {
  aiCalls++;
  if (!p.tools) return { content: [{ type: 'text', text: 'Tháng này lãi tạm tính 1.000.000đ ạ.' }] };
  const last = p.messages.at(-1).content;
  const hasImg = last.some((c) => c.type === 'image');
  const t = last.find((c) => c.type === 'text').text;
  const use = (name, input) => ({ content: [{ type: 'tool_use', id: 't1', name, input }] });
  if (hasImg) return use('ghi_so', { loai: 'nhap_hang', so_tien: 10800000, ngay: todayVN(), noi_dung: 'Nhập 200 hộp Danisa', nha_cung_cap: 'NCC Minh Anh', nguoi: 'CTY TNHH THUONG MAI LUNAR', nguon: 'cong_ty', co_hoa_don: true, thue_suat: 8, tien_vat: 800000, so_hoa_don: '0000456' });
  if (/quảng cáo/.test(t)) return use('ghi_so', { loai: 'chi_phi', nhom: 'Quảng cáo (Facebook, Zalo...)', so_tien: 3000000, ngay: todayVN(-1), noi_dung: 'Quảng cáo Facebook', nguoi: 'Vĩ' });
  if (/góp vốn/.test(t)) return use('ghi_so', { loai: 'gop_von', so_tien: 25000000, ngay: todayVN(), noi_dung: 'Góp vốn điều lệ', nguoi: 'Huyền' });
  if (/lãi bao nhiêu/.test(t)) return use('hoi', { cau_hoi: t });
  if (/không rõ tiền/.test(t)) return use('ghi_so', { loai: 'chi_phi', so_tien: 0, ngay: todayVN(), noi_dung: 'chi ship', thieu: 'Ship hết bao nhiêu tiền ạ?' });
  return use('khong_ro', { tra_loi: 'Em chưa hiểu.' });
} } });

let passed = 0; let failed = 0;
const ok = (c, name) => { if (c) { passed++; console.log(`✔ ${name}`); } else { failed++; console.log(`✘ ${name}`); } };
let mid = 5000;
const msg = (text, extra = {}) => ({ update_id: ++mid, message: { message_id: ++mid, chat: { id: GROUP, type: 'supergroup' }, from: { id: ADMIN, first_name: 'Vĩ' }, is_topic_message: true, message_thread_id: THREAD, text, ...extra } });
const lastSend = () => sent.filter((x) => x.method === 'sendMessage').at(-1);
const cbOf = (data, message_id = 901) => ({ update_id: ++mid, callback_query: { id: `cb${mid}`, data, from: { id: ADMIN, first_name: 'Huyền' }, message: { message_id, chat: { id: GROUP, type: 'supergroup' } } } });
const draftId = (m) => Number((/kt:ok:(\d+)/.exec(JSON.stringify(m.reply_markup)) || [])[1]);

(async () => {
  const keep = await settings.all();
  const startCount = Number((await db('expenses').count({ n: '*' }).first()).n);
  await settings.save({ telegram_chat_id: String(GROUP), telegram_ketoan_thread: String(THREAD), ke_toan_tu_ngay: todayVN(-40), telegram_admin_only: '1' });
  const made = [];
  const madeOrders = [];
  try {
    // 1) Nhân viên (không phải quản trị viên) nhắn vào chủ đề KẾ TOÁN → bị chặn, không gọi AI
    const before = aiCalls;
    await tg.handleUpdate({ ...msg('chi 3tr quảng cáo'), message: { ...msg('chi 3tr quảng cáo').message, from: { id: STAFF, first_name: 'Ship' } } });
    ok(/chỉ quản trị viên/.test(lastSend().text) && aiCalls === before, 'Người không phải quản trị viên không ghi sổ được (không tốn lượt AI)');

    // 2) Nhắn chi phí → thẻ nháp có nút Lưu
    await tg.handleUpdate(msg('chi 3tr quảng cáo fb hôm qua'));
    let m = lastSend();
    const d1 = draftId(m);
    ok(d1 && /Kiểm tra trước khi ghi sổ/.test(m.text) && /3\.000\.000/.test(m.text) && m.message_thread_id === THREAD, 'Tin "chi 3tr quảng cáo" → thẻ kiểm tra trong chủ đề KẾ TOÁN');
    // Bấm Lưu
    await tg.handleUpdate(cbOf(`kt:ok:${d1}`));
    const e1 = await db('expenses').orderBy('id', 'desc').first();
    made.push(e1.id);
    ok(e1.loai === 'chi_phi' && e1.amount === 3000000 && e1.category === 'Quảng cáo (Facebook, Zalo...)' && e1.source === 'telegram' && e1.created_by === 'Huyền', 'Bấm ✅ Lưu → vào sổ: chi phí quảng cáo 3tr, ghi tên người bấm');
    ok(sent.some((x) => x.method === 'editMessageText' && /Đã ghi sổ/.test(x.text)), 'Thẻ đổi thành "Đã ghi sổ"');
    // Bấm Lưu lần 2 → không ghi trùng
    await tg.handleUpdate(cbOf(`kt:ok:${d1}`));
    ok(Number((await db('expenses').count({ n: '*' }).first()).n) === startCount + 1, 'Bấm Lưu 2 lần không ghi trùng');

    // 3) Ảnh hóa đơn → nhập hàng có VAT đầu vào + lưu ảnh chứng từ
    await tg.handleUpdate(msg(undefined, { photo: [{ file_id: 'small' }, { file_id: 'big' }], caption: '' }));
    m = lastSend();
    const d2 = draftId(m);
    ok(/Nhập hàng/.test(m.text) && /có hóa đơn VAT 8%/i.test(m.text) && /800\.000/.test(m.text) && /không trừ vào lãi/.test(m.text), 'Ảnh hóa đơn → thẻ nhập hàng, VAT 8%, tiền VAT 800k, nhắc không trừ lãi');
    await tg.handleUpdate(cbOf(`kt:ok:${d2}`));
    const e2 = await db('expenses').orderBy('id', 'desc').first();
    made.push(e2.id);
    ok(e2.loai === 'nhap_hang' && e2.has_invoice && e2.vat_amount === 800000 && e2.receipt_id && e2.invoice_no === '0000456', 'Lưu nhập hàng kèm số hóa đơn + ảnh chứng từ');

    // 4) Nhập hàng KHÔNG trừ vào lãi (giá vốn đã tính theo đơn) — chỉ chi phí vận hành trừ
    const r = await profit.report({ from: todayVN(-2), to: todayVN() });
    const qc = await db('expenses').whereBetween('spent_on', [todayVN(-2), todayVN()]).where((q) => q.where('loai', 'chi_phi').orWhereNull('loai')).sum({ s: 'amount' }).first();
    ok(r.expenses === Number(qc.s) && !Object.keys(r.expenseByCat).includes('Nhập hàng'), 'Báo cáo lợi nhuận chỉ trừ chi phí vận hành, không trừ tiền nhập hàng lần 2');

    // 5) Đổi loại trên thẻ, rồi Bỏ
    await tg.handleUpdate(msg('Huyền góp vốn 25tr'));
    const d3 = draftId(lastSend());
    await tg.handleUpdate(cbOf(`kt:L:${d3}`));
    ok(sent.at(-1).method === 'answerCallbackQuery' && sent.some((x) => x.method === 'editMessageText' && /kt:l:/.test(JSON.stringify(x.reply_markup))), 'Nút Đổi loại hiện danh sách loại');
    await tg.handleUpdate(cbOf(`kt:l:${d3}:thu_khac`));
    ok(JSON.parse((await db('ke_toan_nhap').where({ id: d3 }).first()).data).loai === 'thu_khac', 'Chọn loại khác → nháp đổi loại');
    await tg.handleUpdate(cbOf(`kt:x:${d3}`));
    ok((await db('ke_toan_nhap').where({ id: d3 }).first()).status === 'bo', 'Bấm ❌ Bỏ → không ghi sổ');

    // 6) Thiếu số tiền → hỏi lại, không tạo nháp
    const nNhap = Number((await db('ke_toan_nhap').count({ n: '*' }).first()).n);
    await tg.handleUpdate(msg('chi ship không rõ tiền'));
    ok(/bao nhiêu tiền/.test(lastSend().text) && Number((await db('ke_toan_nhap').count({ n: '*' }).first()).n) === nNhap, 'Không rõ số tiền → bot hỏi lại, không đoán');

    // 7) Hỏi số liệu → trả lời (AI giả)
    await tg.handleUpdate(msg('tháng này lãi bao nhiêu?'));
    ok(/lãi tạm tính/.test(lastSend().text), 'Hỏi "tháng này lãi bao nhiêu" → bot trả lời');

    // 8) Lệnh /baocao /vat /congno
    await tg.handleUpdate(msg('/baocao'));
    ok(/Báo cáo tháng/.test(lastSend().text) && /Lãi tạm tính/.test(lastSend().text), '/baocao → báo cáo tháng');
    await tg.handleUpdate(msg('/vat'));
    ok(/VAT Q\d\/\d{4}/.test(lastSend().text) && /Hạn nộp/.test(lastSend().text), '/vat → VAT quý + hạn nộp');
    await tg.handleUpdate(msg('/congno'));
    ok(/nợ/.test(lastSend().text), '/congno → khách còn nợ');
    // nhân viên gõ lệnh kế toán → bị chặn
    await tg.handleUpdate({ ...msg('/baocao'), message: { ...msg('/baocao').message, from: { id: STAFF, first_name: 'Ship' } } });
    ok(/chỉ dành cho quản trị viên/.test(lastSend().text), 'Nhân viên gõ /baocao → bị chặn');

    // 9) Xuất cho kế toán: Excel + zip ảnh chứng từ
    await tg.handleUpdate(msg('/xuatketoan'));
    ok(docs.length === 2 && /\.xlsx$/.test(docs[0].name) && /\.zip$/.test(docs[1].name) && docs[0].size > 1000 && String(docs[0].thread) === String(THREAD), '/xuatketoan → gửi file Excel + file zip ảnh chứng từ vào chủ đề KẾ TOÁN');

    // 10) Quý, hạn nộp VAT
    const q = kt.quarterOf('2027-02-15');
    ok(q.ten === 'Q1/2027' && q.from === '2027-01-01' && q.to === '2027-03-31' && q.han === '2027-04-30', 'Quý 1/2027: hạn nộp VAT 30/4/2027');
    ok(kt.quarterOf('2026-12-20').han === '2027-01-31', 'Quý 4/2026: hạn nộp 31/1/2027');

    // 12) Tách pháp nhân: đơn sỉ (≥ 10 giỏ) trước ngày công ty tự ký → Thành Anh Gift, không vào sổ công ty
    const p0 = await db('products').first();
    const mk = async (code, qty, total) => {
      const [id] = await db('orders').insert({ code, customer_name: 'Thử pháp nhân', phone: '0912345678', address: 'x', province: 'Hà Nội',
        delivery_date: todayVN(), payment_method: 'bank', payment_status: 'paid', status: 'new', subtotal: total, discount: 0, shipping_fee: 0, vat_fee: 0, total, created_at: new Date() });
      const oid = typeof id === 'object' ? id.id : id;
      madeOrders.push(oid);
      await db('order_items').insert({ order_id: oid, product_id: p0.id, name: p0.name, price: total / qty, qty, line_total: total, unit_cost: 0 });
      return oid;
    };
    await settings.save({ ke_toan_b2b_tu_ngay: '' });
    const base = await kt.summary({ from: todayVN(), to: todayVN() });
    await mk('LNPN0001LEAA', 2, 1000000);           // đơn lẻ → Lunar
    const si = await mk('LNPN0002SIAA', 20, 12000000); // đơn sỉ → Thành Anh
    let sm = await kt.summary({ from: todayVN(), to: todayVN() });
    ok(sm.revenue - base.revenue === 1000000 && sm.thanhAnh.orders - base.thanhAnh.orders === 1 && sm.thanhAnh.revenue - base.thanhAnh.revenue === 12000000,
      'Đơn sỉ (chưa đặt ngày chuyển) → Thành Anh Gift, KHÔNG vào doanh thu công ty; đơn lẻ → công ty Lunar');
    ok(/Thành Anh Gift \(KHÔNG tính vào sổ công ty\)/.test(kt.reportText(sm)), 'Báo cáo hiện riêng dòng đơn Thành Anh Gift');
    await tg.handleUpdate(msg('/phapnhan LNPN0002SIAA lunar'));
    ok((await db('orders').where({ id: si }).first()).phap_nhan === 'lunar' && /Công ty Lunar/.test(lastSend().text), '/phapnhan MÃĐƠN lunar → gán tay đơn sỉ về công ty');
    sm = await kt.summary({ from: todayVN(), to: todayVN() });
    ok(sm.revenue - base.revenue === 13000000, 'Đơn gán tay về Lunar → vào doanh thu công ty');
    await tg.handleUpdate(msg('/phapnhan LNPN0002SIAA tudong'));
    await tg.handleUpdate(msg(`/phapnhan tu ${todayVN().slice(8, 10)}/${todayVN().slice(5, 7)}`));
    sm = await kt.summary({ from: todayVN(), to: todayVN() });
    ok((await settings.all()).ke_toan_b2b_tu_ngay === todayVN() && sm.revenue - base.revenue === 13000000, '/phapnhan tu <hôm nay> → đơn sỉ từ hôm nay tự tính là công ty Lunar');
    await tg.handleUpdate(msg('/phapnhan'));
    ok(/Đơn thuộc pháp nhân nào/.test(lastSend().text), '/phapnhan → hiện quy tắc + đơn Thành Anh tháng này');

    // 13) Nhóm TÀI CHÍNH riêng (chỉ vợ chồng): /chonketoan gõ ở nhóm khác
    const SIDE = -1008880002; const SIDE_TH = 77;
    const sm2 = (text, extra = {}) => ({ update_id: ++mid, message: { message_id: ++mid, chat: { id: SIDE, type: 'supergroup' }, from: { id: ADMIN, first_name: 'Vĩ' }, is_topic_message: true, message_thread_id: SIDE_TH, text, ...extra } });
    await tg.handleUpdate({ ...sm2('/chonketoan'), message: { ...sm2('/chonketoan').message, from: { id: STAFF, first_name: 'Ship' } } });
    ok(/Chỉ quản trị viên nhóm đơn hàng/.test(lastSend().text) && !(await settings.all()).telegram_ketoan_chat_id, 'Người không phải quản trị viên nhóm đơn hàng không chọn được nhóm tài chính');
    await tg.handleUpdate(sm2('/chonketoan'));
    let st2 = await settings.all();
    ok(st2.telegram_ketoan_chat_id === String(SIDE) && st2.telegram_ketoan_thread === String(SIDE_TH) && /KẾ TOÁN/.test(lastSend().text), '/chonketoan ở nhóm tài chính riêng → bot làm kế toán ở nhóm đó');
    const a0 = aiCalls;
    await tg.handleUpdate(sm2('chi 3tr quảng cáo fb'));
    ok(aiCalls === a0 + 1 && /Kiểm tra trước khi ghi sổ/.test(lastSend().text) && lastSend().chat_id === SIDE, 'Nhắn chi phí ở nhóm tài chính → bot đọc + hiện thẻ ở nhóm đó');
    const d9 = draftId(lastSend());
    await tg.handleUpdate({ update_id: ++mid, callback_query: { id: 'cbside', data: `kt:x:${d9}`, from: { id: ADMIN, first_name: 'Vĩ' }, message: { message_id: 1, chat: { id: SIDE, type: 'supergroup' } } } });
    ok((await db('ke_toan_nhap').where({ id: d9 }).first()).status === 'bo', 'Nút trên thẻ ở nhóm tài chính hoạt động');
    await tg.handleUpdate(sm2('/baocao'));
    ok(/Báo cáo/.test(lastSend().text) && lastSend().chat_id === SIDE, '/baocao ở nhóm tài chính riêng → trả lời ở đó');
    const a1 = aiCalls;
    await tg.handleUpdate(msg('chi 3tr quảng cáo'));
    await tg.handleUpdate(msg('/baocao'));
    ok(aiCalls === a1 && /nhóm tài chính riêng/.test(lastSend().text), 'Đã chọn nhóm riêng → nhóm đơn hàng không ghi sổ, không hiện số tiền');
    // gửi ở chủ đề khác (vd General) của nhóm tài chính riêng → bot vẫn đọc
    const a2 = aiCalls;
    await tg.handleUpdate({ ...sm2('chi 3tr quảng cáo fb'), message: { ...sm2('chi 3tr quảng cáo fb').message, is_topic_message: false, message_thread_id: undefined } });
    ok(aiCalls === a2 + 1 && /Kiểm tra trước khi ghi sổ/.test(lastSend().text), 'Nhóm tài chính riêng: gửi ở chủ đề General vẫn ghi sổ được');

    // 13b) /noiphanmem: mã cho phần mềm quản lý riêng lấy sổ thu chi (chỉ đọc)
    const app = require('express')(); app.use(require('../src/routes/cong-chi-phi').router);
    const sv = await new Promise((z) => { const s = app.listen(0, '127.0.0.1', () => z(s)); });
    const lay = (key) => new Promise((z, h) => require('http').get({ port: sv.address().port, host: '127.0.0.1', path: '/cong-chi-phi', headers: key ? { 'x-quan-ly-key': key } : {} }, (r) => { let t = ''; r.on('data', (c) => { t += c; }); r.on('end', () => z({ s: r.statusCode, t })); }).on('error', h));
    const maCua = () => (/chi-[0-9a-f]{32}/.exec(lastSend().text) || [])[0];
    await settings.save({ ke_toan_phan_mem: '' });
    ok((await lay()).s === 404 && (await lay('')).s === 404, 'Chưa cấp mã → cổng lấy chi phí coi như không có');
    await tg.handleUpdate({ ...sm2('/noiphanmem'), message: { ...sm2('/noiphanmem').message, from: { id: STAFF, first_name: 'Ship' } } });
    ok(!maCua() && !(await settings.all()).ke_toan_phan_mem, 'Người không phải quản trị viên không lấy được mã');
    await tg.handleUpdate(msg('/noiphanmem'));
    ok(!maCua() && !(await settings.all()).ke_toan_phan_mem, 'Gõ ở nhóm đơn hàng → không cấp mã');
    await tg.handleUpdate(sm2('/noiphanmem'));
    const ma1 = maCua(); const kq = await lay(ma1);
    ok(ma1 && lastSend().chat_id === SIDE && !JSON.stringify(await db('settings')).includes(ma1), 'Gõ ở nhóm tài chính → cấp mã, web chỉ giữ bản băm');
    const [tay] = await db('expenses').insert({ spent_on: todayVN(), loai: 'chi_phi', category: 'Khác', amount: 1000, source: null }); made.push(typeof tay === 'object' ? tay.id : tay);
    const chi = JSON.parse((await lay(ma1)).t).chi; const c1b = chi.find((x) => x.id === e1.id); const c2b = chi.find((x) => x.id === e2.id);
    ok(kq.s === 200 && c1b.tien === 3000000 && c1b.loai === 'chi_phi' && c1b.ngay === e1.spent_on && c1b.nguoi === 'Vĩ' && c1b.ghi_boi === 'Huyền' && c2b.ncc === 'NCC Minh Anh' && c2b.so_hd === '0000456' && !chi.some((x) => x.id === made.at(-1)),
      'Đúng mã → đủ khoản bot đã lưu, không kèm khoản nhập tay trên web');
    await tg.handleUpdate(sm2('/noiphanmem')); const ma2 = maCua();
    ok(ma2 !== ma1 && (await lay(ma1)).s === 404 && (await lay(ma2)).s === 200, 'Cấp mã mới → mã cũ hết dùng được');
    await tg.handleUpdate(sm2('/noiphanmem tat'));
    ok((await lay(ma2)).s === 404, '/noiphanmem tat → ngắt');
    sv.close();
    await settings.save({ telegram_ketoan_chat_id: '', telegram_ketoan_thread: String(THREAD) });

    // 14) Chi phí TRƯỚC THÀNH LẬP: kỳ đầu (bắt đầu đúng ngày mở sổ) gộp cả khoản ghi trước ngày đó
    const mo = todayVN(-3);
    await settings.save({ ke_toan_tu_ngay: mo });
    const [pre] = await db('expenses').insert({ spent_on: todayVN(-10), loai: 'chi_phi', category: 'Kế toán, dịch vụ, pháp lý', amount: 2052000, note: 'Dịch vụ thành lập công ty', has_invoice: true, vat_amount: 152000 });
    made.push(typeof pre === 'object' ? pre.id : pre);
    const kyDau = await kt.summary(await kt.clamp({ from: todayVN(-20), to: todayVN() }));
    const kySau = await kt.summary(await kt.clamp({ from: todayVN(-1), to: todayVN() }));
    ok(kyDau.truocThanhLap === 2052000 && kyDau.expenseByCat['Chi phí trước thành lập'] === 2052000 && /chi phí trước thành lập/.test(kt.reportText(kyDau)), 'Kỳ đầu: gộp phí thành lập (ghi trước ngày mở sổ) vào chi phí + ghi chú trên báo cáo');
    ok(!kySau.truocThanhLap, 'Kỳ sau: không tính lại chi phí trước thành lập');
    ok(kyDau.vatInput === (await kt.summary({ from: mo, to: todayVN() })).vatInput, 'Hóa đơn trước thành lập không tính VAT đầu vào của công ty');

    // 15) Google Sheet: kết nối + ghi mỗi khoản đã Lưu (nhóm khớp danh mục Sheet, ảnh hóa đơn gửi kèm)
    await tg.handleUpdate(msg('/ketnoisheet abc'));
    ok(/Cú pháp/.test(lastSend().text), '/ketnoisheet sai link → hướng dẫn cú pháp');
    const URL = 'https://script.google.com/macros/s/AKfyThu123/exec';
    await tg.handleUpdate(msg(`/ketnoisheet ${URL} sai-khoa`));
    ok(/Chưa kết nối được/.test(lastSend().text), 'Sai khóa → báo chưa kết nối được');
    const nCalls = sheetCalls.length;
    await tg.handleUpdate(msg(`/ketnoisheet ${URL} khoa-thu`));
    const pushed = sheetCalls.slice(nCalls).filter((c) => c.dong);
    ok(/Đã kết nối Google Sheet/.test(lastSend().text) && sent.some((x) => x.method === 'deleteMessage'), 'Đúng khóa → kết nối, xóa tin chứa khóa khỏi nhóm');
    ok(pushed.length >= 2 && pushed.some((c) => c.dong.nhom === 'Quảng cáo' && c.dong.thuChi === 'Chi') && pushed.some((c) => c.dong.nhom === 'Nhập hàng' && c.anh && c.anh.base64 && c.dong.coHoaDon && c.dong.thueSuat === '8%'),
      'Kết nối xong → gửi các khoản đã ghi trước đó (quảng cáo → "Quảng cáo", nhập hàng kèm ảnh hóa đơn + VAT 8%)');
    await tg.handleUpdate(msg('chi 3tr quảng cáo fb'));
    const d15 = draftId(lastSend());
    const c0 = sheetCalls.length;
    await tg.handleUpdate(cbOf(`kt:ok:${d15}`));
    await new Promise((r) => setTimeout(r, 300));
    const e15 = await db('expenses').orderBy('id', 'desc').first();
    made.push(e15.id);
    ok(sheetCalls.length === c0 + 1 && sheetCalls.at(-1).dong.ma === e15.id && e15.sheet_ok, 'Bấm ✅ Lưu → tự ghi thêm 1 dòng sang Google Sheet');
    ok(sheetCalls.some((c) => c.dong && /^DT-/.test(String(c.dong.ma)) && c.dong.capNhat && c.dong.thuChi === 'Thu'), 'Kết nối xong → ghi luôn doanh thu bán hàng các ngày (dòng Thu, cập nhật được)');
    const dtToday = await require('../src/lib/ke-toan-sheet').revenueDay(todayVN());
    ok(dtToday.le >= 1000000 && dtToday.si >= 12000000, 'Doanh thu ngày chia Bán lẻ / Bán doanh nghiệp (chỉ đơn công ty Lunar đã thu tiền)');
    ok(dtToday.von && typeof dtToday.von.le === 'number' && typeof dtToday.von.si === 'number' && sheetCalls.some((c) => c.dong && /^DT-/.test(String(c.dong.ma)) && typeof c.dong.giaVon === 'number'),
      'Doanh thu ngày gửi kèm giá vốn (giaVon) để Sheet tính lãi gộp');
    const rowsCN = await require('../src/lib/ke-toan-sheet').debtRows();
    ok(Array.isArray(rowsCN) && rowsCN.every((r) => r.con > 0 && r.ma && 'diaChi' in r && 'gio' in r), 'Danh sách công nợ: mỗi đơn có mã, giỏ, địa chỉ, còn phải thu > 0');
    await tg.handleUpdate(msg('/dongbosheet'));
    ok(/Mọi khoản đã có trên Google Sheet/.test(lastSend().text) && sheetCalls.some((c) => c.congNo && Array.isArray(c.congNo.rows)), '/dongbosheet → cập nhật luôn trang Công nợ khách');
    const c1 = sheetCalls.length;
    await tg.handleUpdate(msg('/ketnoisheet https://script.google.com/macros/s/AKfyMoi456/exec khoa-thu'));
    const lai = sheetCalls.slice(c1).filter((c) => c.dong && !/^DT-/.test(String(c.dong.ma)));
    ok(lai.length >= 3 && lai.some((c) => c.dong.ma === e15.id) && /Đã gửi \d+\/\d+ khoản/.test(lastSend().text), 'Đổi sang file Sheet mới → gửi lại toàn bộ khoản bot đã ghi');
    await settings.save({ ke_toan_sheet_url: '', ke_toan_sheet_key: '' });

    // 17) Ai bỏ tiền: đọc tên người chuyển, công ty nợ lại, trả lại tiền ứng, soát khoản cũ
    const claudeCu = kt._getClient();
    const khoan = (o) => ({ loai: 'chi_phi', nhom: 'Khác', so_tien: 500000, ngay: todayVN(), noi_dung: 'thử', nguon: 'chua_ro', ...o });
    let tra = {}; let hoi = null;
    kt._setClient({ messages: { create: async (p) => { hoi = p; return { content: [{ type: 'tool_use', id: 't', name: 'ghi_so', input: tra }] }; } } });
    const cho = (ms = 150) => new Promise((r) => setTimeout(r, ms));
    const nut = (m) => JSON.stringify(m.reply_markup || {});
    const suaCuoi = () => sent.filter((x) => x.method === 'editMessageText').at(-1);
    const idNhap = async () => (await db('ke_toan_nhap').orderBy('id', 'desc').first()).id;
    const goi = async (o) => { tra = khoan(o); await tg.handleUpdate(msg('khoản thử')); return idNhap(); };
    const luu = async (id) => { await tg.handleUpdate(cbOf(`kt:ok:${id}`)); const x = await db('expenses').orderBy('id', 'desc').first(); if (!made.includes(x.id)) made.push(x.id); return x; };
    await db('expenses').whereIn('id', made).update({ account: 'TK công ty', paid_by: null }); // các khoản thử ở trên: để riêng khỏi phần tính nợ
    await tg.handleUpdate(msg('/nguoichi Trần Văn Thử, Lê Thị Mẫu'));
    ok((await settings.all()).ke_toan_nguoi === 'Trần Văn Thử, Lê Thị Mẫu' && /Trần Văn Thử/.test(lastSend().text), '/nguoichi → lưu danh sách họ tên');
    const nc = require('../src/lib/nguoi-chi'); const DS = ['Trần Văn Thử', 'Lê Thị Mẫu'];
    ok(nc.chuan('TRAN VAN THU', DS) === 'Trần Văn Thử' && nc.chuan('Mẫu', DS) === 'Lê Thị Mẫu' && nc.chuan('NGUYEN VAN THU', DS) === 'Nguyen Van Thu' && nc.chuan('Thử', [...DS, 'Ngô Thử']) === 'Thử',
      'Tên in hoa không dấu / tên gọi tắt → đúng họ tên; người khác trùng tên thì không ghép bừa');

    let id = await goi({ nguoi: 'TRAN VAN THU', nguon: 'tien_rieng', nha_cung_cap: 'LE XUAN HUNG' });
    ok(/Trần Văn Thử<\/b> bỏ tiền riêng/.test(lastSend().text) && /kt:ok/.test(nut(lastSend())), 'Nội dung "TRAN VAN THU chuyen khoan" → thẻ ghi rõ họ tên người bỏ tiền');
    let x = await luu(id);
    ok(x.paid_by === 'Trần Văn Thử' && x.account === 'TK cá nhân' && x.supplier === 'LE XUAN HUNG' && /đang nợ Trần Văn Thử: <b>500\.000/.test(suaCuoi().text), 'Lưu → công ty nợ lại 500k, bên nhận ghi riêng');
    id = await goi({ nguoi: 'CONG TY TNHH THUONG MAI LUNAR LUCKY', nguon: 'tien_rieng' });
    ok(/Công ty trả/.test(lastSend().text), 'Người chuyển là công ty Lunar → công ty trả, không ghi nợ ai');
    await tg.handleUpdate(cbOf(`kt:x:${id}`));
    id = await goi({ nguoi: 'LE XUAN HUNG', nguon: 'tien_rieng', nha_cung_cap: 'Lê Xuân Hùng' });
    ok(/Ai bỏ tiền khoản này/.test(lastSend().text), 'AI chép nhầm tên người nhận → không tin, hỏi lại');
    await tg.handleUpdate(cbOf(`kt:x:${id}`));

    id = await goi({ so_tien: 700000 });
    ok(/Ai bỏ tiền khoản này/.test(lastSend().text) && !/kt:ok/.test(nut(lastSend())) && /Lê Thị Mẫu/.test(nut(lastSend())) && /TK công ty/.test(nut(lastSend())), 'Không thấy tên → hỏi bằng nút, chưa cho lưu');
    const n1 = Number((await db('expenses').count({ n: '*' }).first()).n);
    await tg.handleUpdate(cbOf(`kt:ok:${id}`));
    ok(Number((await db('expenses').count({ n: '*' }).first()).n) === n1, 'Gửi lệnh Lưu khi chưa chọn → không ghi sổ');
    await tg.handleUpdate(cbOf(`kt:p:${id}:ai_do`)); ok(/Ai bỏ tiền khoản này/.test(suaCuoi().text), 'Tên trên nút không còn trong danh sách → bắt chọn lại');
    await tg.handleUpdate(cbOf(`kt:p:${id}:le_thi_mau`));
    ok(/Lê Thị Mẫu<\/b> bỏ tiền riêng/.test(suaCuoi().text) && /kt:ok/.test(nut(suaCuoi())), 'Bấm tên → hiện nút Lưu');
    await tg.handleUpdate(cbOf(`kt:l:${id}:nhap_hang`)); x = await luu(id);
    ok(x.loai === 'nhap_hang' && x.paid_by === 'Lê Thị Mẫu' && x.account === 'TK cá nhân', 'Đổi loại vẫn giữ người đã chọn');
    id = await goi({ so_tien: 90000 }); await tg.handleUpdate(cbOf(`kt:p:${id}:c`)); x = await luu(id);
    ok(x.account === 'TK công ty' && !x.paid_by, 'Bấm TK công ty → công ty trả');
    const s2 = Number((await db('expenses').count({ n: '*' }).first()).n); id = await goi({ so_tien: 91000, nguon: 'cong_ty' });
    await Promise.all([tg.handleUpdate(cbOf(`kt:ok:${id}`)), tg.handleUpdate(cbOf(`kt:ok:${id}`))]); made.push((await db('expenses').orderBy('id', 'desc').first()).id);
    ok(Number((await db('expenses').count({ n: '*' }).first()).n) === s2 + 1, 'Hai người bấm Lưu cùng lúc → ghi 1 lần');
    id = await goi({ loai: 'rut_tien', nguoi: 'Mẫu', nguon: 'chua_ro', nha_cung_cap: 'Nguyễn Văn Trường', so_tien: 140000 });
    await tg.handleUpdate(cbOf(`kt:n:${id}:0`)); ok(/Lê Thị Mẫu<\/b> bỏ tiền riêng/.test(suaCuoi().text), 'Rút tiền đổi sang chi phí → tính lại là người đó bỏ tiền riêng');
    await tg.handleUpdate(cbOf(`kt:x:${id}`));

    const truoc = await kt.summary({ from: todayVN(), to: todayVN() });
    id = await goi({ loai: 'hoan_ung', nguoi: 'Thử', nguon: 'cong_ty', so_tien: 900000 });
    ok(/chỉ đang nợ Trần Văn Thử 500\.000/.test(lastSend().text), 'Trả lại nhiều hơn số nợ → nhắc');
    await tg.handleUpdate(cbOf(`kt:x:${id}`));
    id = await goi({ loai: 'hoan_ung', nguoi: 'Thử', nguon: 'cong_ty', so_tien: 200000 }); x = await luu(id);
    const sau = await kt.summary({ from: todayVN(), to: todayVN() });
    ok(x.loai === 'hoan_ung' && x.paid_by === 'Trần Văn Thử' && sau.net === truoc.net && sau.hoanUng === 200000, 'Công ty trả lại 200k → không tính thành chi phí lần nữa');
    await tg.handleUpdate(msg('/congtyno'));
    ok(/còn nợ lại: 1\.000\.000/.test(lastSend().text) && /Trần Văn Thử<\/b>: còn <b>300\.000/.test(lastSend().text) && /Lê Thị Mẫu<\/b>: còn <b>700\.000/.test(lastSend().text), '/congtyno → còn nợ từng người đúng số', lastSend().text);
    ok(require('../src/lib/ke-toan-sheet').toRow(x).nhom === 'Tạm ứng', 'Sang Google Sheet: trả lại tiền ứng không rơi vào nhóm chi phí');

    // Nháp cũ (tạo trước khi có phần này) bot tự điền TK công ty → phải hỏi lại
    const [cu] = await db('ke_toan_nhap').insert({ data: JSON.stringify({ loai: 'chi_phi', category: 'Khác', amount: 1000, spent_on: todayVN(), note: 'nháp cũ', account: 'TK công ty', paid_by: null }) }).then((v) => v.map((k) => (typeof k === 'object' ? k.id : k)));
    await tg.handleUpdate(cbOf(`kt:ok:${cu}`)); ok(/Ai bỏ tiền khoản này/.test(suaCuoi().text) && (await db('ke_toan_nhap').where({ id: cu }).first()).status === 'cho', 'Thẻ cũ còn treo → hỏi ai bỏ tiền, không tự ghi công ty');

    // /soatchi: khoản cũ có ảnh, đang ghi TK công ty
    await db('expenses').where({ source: 'telegram' }).whereNotIn('id', made).del();
    for (const k of await db('ke_toan_nhap').where({ status: 'luu' })) if (![e1.id, e2.id].includes(k.expense_id)) await db('ke_toan_nhap').where({ id: k.id }).update({ data: JSON.stringify({ ...JSON.parse(k.data), nguon: 'cong_ty' }) });
    for (const eid of [e1.id, e2.id]) await db('ke_toan_nhap').where({ expense_id: eid }).update({ data: '{}' });
    ok((await kt.chuaSoat()).map((v) => v.id).sort().join() === [e1.id, e2.id].sort().join(), 'Chỉ soát khoản cũ chưa ai xác nhận');
    const goc2 = await db('expenses').where({ id: e2.id }).first();
    // Theo các kiểu biên lai thật: có tên + số tài khoản, chỉ có lời nhắn, chỉ thấy app ngân hàng, app doanh nghiệp, không có ảnh
    {
    const settings2 = require('../src/lib/settings');
    await settings2.save({ ke_toan_stk: '' });
    await db('expenses').where({ id: e1.id }).update({ spent_on: todayVN(-20) });
    const doc = new Map(); const khoanCu = {};
    const themCu = async (k, o, d) => {
      let rid = null;
      if (d) { [rid] = await db('ke_toan_chung_tu').insert({ mime: 'image/jpeg', data: Buffer.from(`anh-${k}`) }); doc.set(Buffer.from(`anh-${k}`).toString('base64'), d); }
      [khoanCu[k]] = await db('expenses').insert({ loai: 'chi_phi', category: 'Khác', amount: 100000, spent_on: todayVN(-10), note: `khoản ${k}`, account: 'TK công ty', source: 'telegram', receipt_id: rid, ...o });
    };
    await themCu('chiApp', { spent_on: todayVN(-19), amount: 1234000, category: 'Kế toán, dịch vụ, pháp lý' }, khoan({ ngan_hang_nguon: 'VPBank', nhom: 'Khác' })); // cũ hơn khoản có tên
    await themCu('coStk', { spent_on: todayVN(-3) }, khoan({ nguoi: 'LE THI MAU', nguon: 'tien_rieng', ngan_hang_nguon: 'VPBank', stk_nguon: '1234 5678 9012 3', nhom: 'Đi lại, xăng xe', so_tien: 999 }));
    await themCu('loiNhan', {}, khoan({ nguoi: 'LE THI MAU', nguon: 'tien_rieng', ngan_hang_nguon: 'TECHCOMBANK' }));
    await themCu('congTy', {}, khoan({ nguon: 'cong_ty', ngan_hang_nguon: 'MB doanh nghiệp' }));
    await themCu('congTy2', {}, khoan({ ngan_hang_nguon: 'MB doanh nghiệp' }));
    await themCu('la1', { spent_on: todayVN(-2) }, khoan({ ngan_hang_nguon: 'VCB Digibank' }));
    await themCu('la2', { spent_on: todayVN(-1) }, khoan({ ngan_hang_nguon: 'Vietcombank' }));
    await themCu('stkKhac', { spent_on: todayVN(-1) }, khoan({ ngan_hang_nguon: 'VPBank', stk_nguon: '***5555' }));
    await themCu('rut', { spent_on: todayVN(-1), loai: 'rut_tien', category: 'Rút tiền', supplier: 'Trần Văn Bán' }, khoan({ nguoi: 'LE THI MAU', nguon: 'tien_rieng', ngan_hang_nguon: 'Techcombank' }));
    let soLanAI = 0;
    const docAnh = { messages: { create: async (p) => { soLanAI++; const a = p.messages[0].content.find((c) => c.type === 'image'); return { content: [{ type: 'tool_use', id: 't', name: 'ghi_so', input: doc.get(a.source.data) || khoan({}) }] }; } } };
    kt._setClient(docAnh);
    const n3 = Number((await db('expenses').count({ n: '*' }).first()).n);
    const tong3 = Number((await db('expenses').sum({ n: 'amount' }).first()).n);
    const xem = (k) => db('expenses').where({ id: khoanCu[k] || k }).first();
    const den = async (re) => { for (let i = 0; i < 60 && !re.test(lastSend().text); i++) await cho(50); return re.test(lastSend().text); };
    await tg.handleUpdate(msg('/soatchi'));
    await den(/Soát khoản #/);
    const a1 = await xem('coStk'); const a2 = await xem('chiApp'); const a3 = await xem('loiNhan');
    ok(a1.paid_by === 'Lê Thị Mẫu' && a1.account === 'TK cá nhân' && a1.category === 'Đi lại, xăng xe' && a1.amount === 100000, 'Biên lai có tên → tự ghi người chi, số tiền giữ theo sổ');
    ok(a2.paid_by === 'Lê Thị Mẫu' && a2.account === 'TK cá nhân' && a2.category === 'Kế toán, dịch vụ, pháp lý' && a2.amount === 1234000, 'Biên lai không ghi tên → nhận theo tài khoản đã biết, nhóm cũ giữ nguyên');
    ok(a3.paid_by === 'Lê Thị Mẫu', 'Tên nằm trong lời nhắn → tự ghi');
    ok((await xem('congTy')).account === 'TK công ty' && !(await xem('congTy2')).paid_by && !(await kt.chuaSoat()).some((v) => [khoanCu.congTy, khoanCu.congTy2].includes(v.id)), 'App doanh nghiệp → công ty trả, không hỏi');
    ok((await kt.chuaSoat()).some((v) => v.id === khoanCu.stkKhac) && !(await xem('stkKhac')).paid_by, 'Cùng ngân hàng nhưng số tài khoản khác → không đoán');
    ok(sent.some((x) => /Đã ghi người chi cho 5 khoản/.test(x.text || '') && /theo TK VPBank/.test(x.text)), 'Báo 1 tin gộp, ghi rõ khoản nào nhận theo tài khoản');
    const hoiThe = () => sent.filter((x) => x.method === 'sendMessage' && /Soát khoản #/.test(x.text)).at(-1);
    const nutTen = () => hoiThe().reply_markup.inline_keyboard.flat().find((b) => /Lê Thị Mẫu/.test(b.text));
    const lan1 = soLanAI;
    // khoản không ảnh hoặc ảnh hóa đơn: hỏi, bấm giữ
    for (let i = 0; i < 6; i++) {
      const so = Number(/Soát khoản #(\d+)/.exec(hoiThe().text)[1]);
      if ([khoanCu.la1, khoanCu.stkKhac, khoanCu.rut].includes(so)) break;
      const g = await xem(so); const truoc = sent.length;
      await tg.handleUpdate(cbOf(hoiThe().reply_markup.inline_keyboard.flat().find((b) => /Giữ như cũ/.test(b.text)).callback_data)); while (!sent.slice(truoc).some((x) => /Soát khoản #/.test(x.text || '') && x.method === 'sendMessage')) await cho(30);
      const g2 = await xem(so); ok(g2.account === g.account && g2.vat_amount === g.vat_amount && g2.invoice_no === g.invoice_no && g2.paid_by === g.paid_by, 'Giữ như cũ → không đổi gì');
    }
    ok(/Tài khoản Vietcombank của ai/.test(hoiThe().text), 'Tài khoản chưa biết → hỏi đúng tài khoản đó của ai');
    await tg.handleUpdate(cbOf(nutTen().callback_data));
    ok(await den(/VPBank …5555 của ai/), 'Bấm tên là lưu luôn, sang tài khoản lạ kế tiếp');
    ok((await xem('la1')).paid_by === 'Lê Thị Mẫu' && (await xem('la2')).paid_by === 'Lê Thị Mẫu', 'Trả lời 1 lần → mọi khoản cùng tài khoản tự có tên');
    ok(soLanAI === lan1, 'Không đọc lại ảnh lần nào nữa (không tốn thêm tiền AI)');
    await tg.handleUpdate(cbOf(nutTen().callback_data));
    ok(await den(/trả cho Trần Văn Bán/) && !nutTen(), 'Người nhà trả cho người khác mà đang ghi rút tiền → hỏi loại');
    const idRut = /kt:L:(\d+)/.exec(JSON.stringify(hoiThe().reply_markup))[1];
    await tg.handleUpdate(cbOf(`kt:l:${idRut}:chi_phi`)); await tg.handleUpdate(cbOf(`kt:ok:${idRut}`));
    ok(await den(new RegExp(`Soát khoản #${e2.id}`)), 'Sang khoản kế tiếp');
    await tg.handleUpdate(cbOf(hoiThe().reply_markup.inline_keyboard.flat().find((b) => /Giữ như cũ/.test(b.text)).callback_data));
    ok(await den(/Đã soát hết/), 'Hết khoản thì báo xong');
    const s3 = await xem(e2.id); ok(s3.account === goc2.account && s3.vat_amount === goc2.vat_amount && s3.invoice_no === goc2.invoice_no, 'Hóa đơn VAT của khoản cũ còn nguyên');
    const r1 = await xem('rut');
    ok(r1.loai === 'chi_phi' && r1.account === 'TK cá nhân' && r1.paid_by === 'Lê Thị Mẫu', 'Đổi loại xong ghi đúng người bỏ tiền');
    ok(Number((await db('expenses').count({ n: '*' }).first()).n) === n3 && Number((await db('expenses').sum({ n: 'amount' }).first()).n) === tong3, 'Soát xong: số khoản và tổng tiền không đổi');

    // AI nhầm người nhận là công ty / khoản của công ty → không được ghi công ty trả
    await settings2.save({ ke_toan_stk: JSON.stringify([{ nh: 'VPBank', stk: '1234567890123', ten: 'Lê Thị Mẫu' }, { nh: 'Techcombank', stk: '1903555555', ten: 'cong_ty' }]) });
    await themCu('nham1', { supplier: 'CONG TY TNHH NHAN TIEN' }, khoan({ nguon: 'cong_ty', ngan_hang_nguon: 'VPBank' }));
    await themCu('nham2', { account: 'TK công ty' }, khoan({ nguon: 'cong_ty', ngan_hang_nguon: 'Techcombank', stk_nguon: '1903555555' }));
    await db('ke_toan_nhap').insert({ status: 'luu', expense_id: khoanCu.nham2, created_by: 'T', data: JSON.stringify({ sua: khoanCu.nham2, loai: 'chi_phi', nguon: 'cong_ty', nh: 'Techcombank', stk: '1903555555', doc: {} }) });
    ok(!(await kt.chuaSoat()).some((v) => v.id === khoanCu.nham2), 'Khoản đã soát thì không hỏi nữa');
    await tg.handleUpdate(msg(`/soatchi ${khoanCu.nham2}`));
    ok(await den(/Tài khoản Techcombank …5555 của ai/), '/soatchi kèm số → mở lại đúng khoản đó, quên tài khoản học nhầm');
    ok((await xem('nham1')).paid_by === 'Lê Thị Mẫu' && (await xem('nham1')).account === 'TK cá nhân', 'Người nhận là công ty → không ghi nhầm công ty trả');
    await tg.handleUpdate(cbOf(nutTen().callback_data)); await den(/Đã soát hết/);
    ok((await xem('nham2')).paid_by === 'Lê Thị Mẫu' && (await xem('nham2')).amount === 100000, 'Sửa lại khoản ghi nhầm');
    await tg.handleUpdate(msg('/soatchi 999999')); ok(/Không thấy khoản nào/.test(lastSend().text), '/soatchi số không có → báo');
    await settings2.save({ ke_toan_stk: JSON.stringify([{ nh: 'VPBank', stk: '1234567890123', ten: 'Lê Thị Mẫu' }]) });

    // Phần mềm quản lý báo người chi đã chọn ở đó → bot nhận theo, không hỏi lại
    {
      const bam = (v) => require('crypto').createHash('sha256').update(v).digest('hex'); const khoa = `chi-${'b2'.repeat(16)}`; const cuKhoa = (await settings2.all()).ke_toan_phan_mem;
      await settings2.save({ ke_toan_phan_mem: bam(khoa), ke_toan_stk: JSON.stringify([{ nh: 'Techcombank', stk: '1903555555', ten: 'cong_ty' }]) });
      await themCu('pm1', {}, khoan({ ngan_hang_nguon: 'ACB' })); await themCu('pm2', { account: 'TK công ty' }); await themCu('pm3', { loai: 'rut_tien', category: 'Rút tiền', paid_by: 'Lê Thị Mẫu' });
      await themCu('pm4', {}); await db('ke_toan_nhap').insert({ status: 'luu', expense_id: khoanCu.pm4, created_by: 'T', data: JSON.stringify({ sua: khoanCu.pm4, loai: 'chi_phi', nguon: 'cong_ty', nh: 'Techcombank', stk: '1903555555' }) });
      const [ngoai] = await db('expenses').insert({ loai: 'chi_phi', category: 'Khác', amount: 5000, spent_on: todayVN(), note: 'web', source: 'admin' });
      await tg.handleUpdate(msg('/soatchi')); await den(/Soát khoản #/); const theCu = /kt:x:(\d+)/.exec(JSON.stringify(hoiThe().reply_markup))[1]; const dangHoi = Number(/#(\d+)/.exec(hoiThe().text)[1]);
      const ap = require('express')(); ap.use(require('express').json({ limit: '100kb' })); ap.use(require('../src/routes/cong-chi-phi').router); const sv = await new Promise((z) => { const s = ap.listen(0, '127.0.0.1', () => z(s)); });
      const gui = (chon, key = khoa) => new Promise((z, h) => { const b = JSON.stringify({ chon }); const q = require('http').request({ port: sv.address().port, host: '127.0.0.1', path: '/cong-chi-phi', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b), 'x-quan-ly-key': key } }, (r) => { let t = ''; r.on('data', (c) => { t += c; }); r.on('end', () => z({ s: r.statusCode, j: t ? JSON.parse(t) : null })); }); q.on('error', h); q.end(b); });
      const V = { loai: 'chi_phi', nhom: 'Đi lại, xăng xe', tai_khoan: 'TK cá nhân', nguoi: 'Lê Thị Mẫu' }; const tong = async () => [Number((await db('expenses').count({ n: '*' }).first()).n), Number((await db('expenses').sum({ n: 'amount' }).first()).n)].join(); const t0 = await tong();
      ok((await gui([{ ...V, id: khoanCu.pm1 }], 'sai')).s === 404 && !(await xem('pm1')).paid_by, 'Sai mã → không nhận gì');
      ok((await gui('x')).s === 400, 'Gửi sai kiểu → từ chối');
      const xau = await gui([{ ...V, id: khoanCu.pm1, loai: 'gop_von' }, { ...V, id: khoanCu.pm1, nhom: 'Nhóm lạ' }, { ...V, id: khoanCu.pm1, nguoi: '' }, { ...V, id: khoanCu.pm1, tai_khoan: 'x' }, { ...V, id: ngoai }, { ...V, id: 99999999 }, null]);
      ok(xau.s === 200 && !xau.j.nhan.length && !(await xem('pm1')).paid_by && !(await xem(ngoai)).paid_by, 'Điều không hợp lệ, khoản không phải của bot → bỏ qua');
      const r = await gui([{ ...V, id: khoanCu.pm1, tien: 1, amount: 1 }, { id: khoanCu.pm2, loai: 'chi_phi', nhom: 'Khác', tai_khoan: 'TK công ty', nguoi: '' }, { id: khoanCu.pm3, loai: 'rut_tien', nhom: 'Rút tiền', tai_khoan: 'TK công ty', nguoi: '' }, { ...V, id: khoanCu.pm4 }]);
      const p1 = await xem('pm1'); const j1 = r.j.chi.find((v) => v.id === khoanCu.pm1);
      ok(r.j.nhan.length === 4 && p1.paid_by === 'Lê Thị Mẫu' && p1.account === 'TK cá nhân' && p1.category === 'Đi lại, xăng xe' && j1.ro && j1.nguoi === 'Lê Thị Mẫu' && await tong() === t0, 'Nhận người chi, nhóm; số khoản và số tiền không đổi');
      ok((await xem('pm3')).paid_by === 'Lê Thị Mẫu' && !(await kt.chuaSoat()).some((v) => ['pm1', 'pm2', 'pm3', 'pm4'].some((k) => khoanCu[k] === v.id)), 'Đã chọn ở phần mềm → /soatchi không hỏi lại');
      const tk = await require('../src/lib/nguoi-chi').dsTK(); ok(tk.some((v) => v.nh === 'ACB' && v.ten === 'Lê Thị Mẫu') && tk.find((v) => v.stk === '1903555555').ten === 'Lê Thị Mẫu', 'Bot học tài khoản từ điều đã chọn, sửa tài khoản nhớ nhầm');
      if (Object.values(khoanCu).slice(-4).includes(dangHoi)) { await tg.handleUpdate(cbOf(`kt:x:${theCu}`)); ok((await xem(dangHoi)).paid_by === (await xem(dangHoi)).paid_by && (await db('ke_toan_nhap').where({ id: theCu }).first()).status === 'cu', 'Thẻ đang hỏi trong nhóm hết hiệu lực'); }
      const nd = Number((await db('ke_toan_nhap').count({ n: '*' }).first()).n); await gui([{ ...V, id: khoanCu.pm1 }]); ok(Number((await db('ke_toan_nhap').count({ n: '*' }).first()).n) === nd, 'Gửi lại điều đã nhận → không ghi thêm');
      sv.close(); await db('expenses').where({ id: ngoai }).del(); await settings2.save({ ke_toan_phan_mem: cuKhoa || '', ke_toan_stk: JSON.stringify([{ nh: 'VPBank', stk: '1234567890123', ten: 'Lê Thị Mẫu' }]) });
    }

    // Biên lai mới: chỉ thấy app / tài khoản
    kt._setClient({ messages: { create: async () => ({ content: [{ type: 'tool_use', id: 't', name: 'ghi_so', input: tra }] }) } });
    tra = khoan({ ngan_hang_nguon: 'VPBank', stk_nguon: 'xxxx0123' }); await tg.handleUpdate(msg('gửi xe'));
    ok(/Lê Thị Mẫu<\/b> bỏ tiền riêng/.test(lastSend().text) && /từ VPBank …0123/.test(lastSend().text) && /kt:ok/.test(JSON.stringify(lastSend().reply_markup)), 'Khoản mới: số tài khoản bị che vẫn nhận ra người chi');
    await tg.handleUpdate(cbOf(`kt:ok:${await idNhap()}`));
    const moi = await db('expenses').orderBy('id', 'desc').first();
    ok(moi.paid_by === 'Lê Thị Mẫu' && moi.account === 'TK cá nhân', 'Khoản mới lưu đúng tên');
    tra = khoan({ ngan_hang_nguon: 'MB' }); await tg.handleUpdate(msg('mua đồ'));
    ok(/Tài khoản MB của ai/.test(lastSend().text), 'App MB cá nhân không bị nhận nhầm là công ty');
    await tg.handleUpdate(msg('/stk MB 0123456789 = Trần Văn Thử')); ok(/MB …6789: <b>Trần Văn Thử/.test(lastSend().text), '/stk thêm tài khoản');
    tra = khoan({ ngan_hang_nguon: 'Ngân hàng Quân Đội', stk_nguon: '0123456789' }); await tg.handleUpdate(msg('mua đồ 2'));
    ok(/Trần Văn Thử<\/b> bỏ tiền riêng/.test(lastSend().text), 'Tài khoản đặt bằng /stk được dùng ngay');
    await settings2.save({ ke_toan_stk: JSON.stringify([{ nh: 'VPBank', stk: '', ten: 'A Một' }, { nh: 'VPBank', stk: '', ten: 'B Hai' }]) });
    tra = khoan({ ngan_hang_nguon: 'VPBank' }); await tg.handleUpdate(msg('mua đồ 3'));
    ok(/Tài khoản VPBank của ai/.test(lastSend().text), 'Hai người cùng dùng 1 ngân hàng → hỏi, không đoán');
    const giu = (await settings2.all()).ke_toan_nguoi; await settings2.save({ ke_toan_nguoi: '' });
    const themTen = async (paid_by) => (await db('expenses').insert({ loai: 'chi_phi', category: 'Khác', amount: 1, spent_on: todayVN(), note: 'tên', account: 'TK công ty', paid_by }))[0];
    const tenCu = [await themTen('Hoàng Gộp'), await themTen('PHAM HOANG GOP'), await themTen('Phạm Hoàng Gộp')];
    const nc2 = require('../src/lib/nguoi-chi'); const dsTen = await nc2.danhSach();
    ok(['Hoàng Gộp', 'PHAM HOANG GOP', 'Gộp'].slice(1).every((t) => nc2.chuan(t, dsTen.filter((v) => v !== 'Hoàng Gộp')) === 'Phạm Hoàng Gộp') && dsTen.includes('Phạm Hoàng Gộp') && !dsTen.includes('PHAM HOANG GOP'), 'Chưa đặt /nguoichi → gộp các cách viết về họ tên có dấu đã có trong sổ');
    await db('expenses').whereIn('id', tenCu).del(); await settings2.save({ ke_toan_nguoi: giu });
    await tg.handleUpdate(msg('/stk xóa 1')); ok(!/A Một/.test(lastSend().text) && /B Hai/.test(lastSend().text), '/stk xóa');
    await settings2.save({ ke_toan_stk: '' });
    }
    kt._setClient(claudeCu);

    // 16) Haiku lỗi 400 → tự thử lại bằng Sonnet; lỗi khác → báo lý do
    const used = [];
    kt._setClient({ messages: { create: async (p) => {
      used.push(p.model);
      if (p.model !== 'claude-sonnet-5-5') { const er = new Error('invalid_request_error: bad'); er.status = 400; throw er; }
      return { content: [{ type: 'tool_use', id: 't', name: 'ghi_so', input: { loai: 'chi_phi', nhom: 'Khác', so_tien: 50000, ngay: todayVN(), noi_dung: 'ship' } }] };
    } } });
    await tg.handleUpdate(msg('chi 50k ship'));
    ok(used.join(',') === 'claude-haiku-5-5,claude-sonnet-5-5' && /Kiểm tra trước khi ghi sổ/.test(lastSend().text), 'Haiku lỗi 400 → tự chuyển Sonnet, vẫn ghi được');
    kt._setClient({ messages: { create: async () => { const er = new Error('Your credit balance is too low'); er.status = 400; throw er; } } });
    await tg.handleUpdate(msg('chi 50k ship'));
    ok(/Hết tiền tài khoản Claude/.test(lastSend().text), 'Lỗi hết tiền Claude → bot báo rõ lý do');

    // 11) Tin trong chủ đề khác không bị bot kế toán đọc
    const n0 = aiCalls;
    await tg.handleUpdate({ ...msg('chi 3tr quảng cáo'), message: { ...msg('chi 3tr quảng cáo').message, message_thread_id: 1 } });
    ok(aiCalls === n0, 'Tin ở chủ đề khác → bot kế toán bỏ qua');
  } catch (err) {
    failed++;
    console.error(err);
  } finally {
    if (made.length) await db('expenses').whereIn('id', made).del();
    if (madeOrders.length) { await db('order_items').whereIn('order_id', madeOrders).del(); await db('orders').whereIn('id', madeOrders).del(); }
    await db('ke_toan_nhap').del();
    await db('ke_toan_chung_tu').del();
    await settings.save({ ke_toan_nguoi: keep.ke_toan_nguoi || '', telegram_chat_id: keep.telegram_chat_id || '', telegram_ketoan_thread: keep.telegram_ketoan_thread || '', telegram_ketoan_chat_id: keep.telegram_ketoan_chat_id || '', ke_toan_tu_ngay: keep.ke_toan_tu_ngay || '2026-12-09', ke_toan_b2b_tu_ngay: keep.ke_toan_b2b_tu_ngay || '', telegram_admin_only: keep.telegram_admin_only ?? '1' });
    console.log(`\n${passed} đạt, ${failed} lỗi`);
    await db.destroy();
    process.exit(failed ? 1 : 0);
  }
})();
