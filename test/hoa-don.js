/**
 * Kiểm thử hóa đơn đầu vào: đọc XML, khớp sổ, nút Telegram, mã Gmail, mã Google Sheet — tất cả giả lập, không gọi mạng, không AI.
 * Chạy: SQLITE_FILE=./data/test-hoa-don.sqlite node test/hoa-don.js
 */
process.env.DB_CLIENT = 'better-sqlite3'; process.env.NODE_ENV = 'test'; process.env.ANTHROPIC_API_KEY = '';
if (!/test/.test(process.env.SQLITE_FILE || '')) { console.error('Đặt SQLITE_FILE sang file test riêng.'); process.exit(1); }
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const db = require('../src/db'); const settings = require('../src/lib/settings'); const config = require('../src/config');
const hd = require('../src/lib/hoa-don'); const kt = require('../src/lib/ke-toan'); const tg = require('../src/lib/telegram-orders');
let dat = 0; let loi = 0; const ok = (c, t) => { c ? dat++ : loi++; console.log(`${c ? '✔' : '✘'} ${t}`); };
const doc = (f) => fs.readFileSync(path.join(__dirname, '..', 'scripts', f), 'utf8');

// ---- bảng tính giả + chạy đúng mã Google Sheet thật
const o = Array.from({ length: 30 }, () => Array(16).fill('')); let rong = 16; const bam1 = []; let quyTac = ['hồng'];
const R = (r, c, n = 1, m = 1) => new Proxy({ getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => o[r - 1 + i]?.[c - 1 + j] ?? '')),
  setValues: (v) => { v.forEach((h, i) => h.forEach((x, j) => { o[r - 1 + i][c - 1 + j] = x; })); return R(r, c, n, m); },
  setValue: (v) => { o[r - 1][c - 1] = v; return R(r, c, n, m); } }, { get: (t, k) => t[k] || (k === 'setRichTextValue' ? (v) => { o[r - 1][c - 1] = v.s; bam1.push(...v.links); } : k === 'setFormulas' ? (v) => { v.forEach((h, i) => { o[r - 1 + i][c - 1] = h[0]; }); } : () => R(r, c, n, m)) });
const sh = { getRange: (...a) => R(...a), getLastRow: () => o.findLastIndex((h) => h.slice(0, 16).some((x) => x !== '')) + 1, getLastColumn: () => o[3].findLastIndex((x) => x !== '') + 1,
  getMaxColumns: () => rong, getMaxRows: () => 30, insertColumnsAfter: (_, n) => { rong += n; }, setColumnWidth() {}, getConditionalFormatRules: () => quyTac, setConditionalFormatRules: (q) => { quyTac = q; } };
'Ngày,Thu / Chi,Nhóm,Nội dung,Số tiền,Người,TK,Có HĐ,Thuế suất,Số HĐ,NCC,Ghi chú,Tháng,Tiền VAT,Lãi,Kiểm tra'.split(',').forEach((x, i) => { o[3][i] = x; });
const luat = () => { const x = { ct: '', whenFormulaSatisfied: (f) => { x.ct = f; return x; }, setBackground: (m) => { x.mau = m; return x; }, setRanges: () => x, build: () => x }; return x; };
const sheetVm = vm.createContext({ console, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, SpreadsheetApp: { getActive: () => ({ getSheetByName: (t) => (t === 'Nhập thu chi' ? sh : null) }), newConditionalFormatRule: luat, newRichTextValue: () => { const x = { links: [], setText: (s) => { x.s = s; return x; }, setLinkUrl: (i, j, u) => { x.links.push([x.s.slice(i, j), u]); return x; }, build: () => x }; return x; } },
  ContentService: { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: {} } });
vm.runInContext(doc('google-sheet-ke-toan.gs').replace('THAY_BANG_KHOA', 'khoa-thu'), sheetVm);

const tin = []; config.telegram.token = 'test';
const files = {};
global.fetch = async (url, opt = {}) => {
  if (String(url).startsWith('https://script.google.com/')) { const s = vm.runInContext('doPost', sheetVm)({ postData: { contents: opt.body } }); return { ok: true, status: 200, text: async () => s }; }
  if (!String(url).startsWith('https://api.telegram.org/')) throw new Error(`chặn mạng: ${url}`);
  if (url.includes('/file/bot')) return { ok: true, arrayBuffer: async () => Buffer.from(files[url.split('/').pop()]) };
  const method = url.split('/').pop(); const b = JSON.parse(opt.body || '{}'); let result = { message_id: 1 };
  if (method === 'getChatMember') result = { status: 'administrator' }; else if (method === 'getFile') result = { file_path: `d/${b.file_id}` }; else tin.push({ method, ...b });
  return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
};
const xml = ({ so, ban = 'CÔNG TY TNHH ĐẦU TƯ VÀ SẢN XUẤT BAO BÌ MẪU SỐ', mst = '0101234567', mua = hd.MST, tong, thue, suat = ['8%'], ngay = '2026-12-23', them = '' }) => `<?xml version="1.0"?><HDon><DLHDon Id="a"><TTChung><KHMSHDon>1</KHMSHDon><KHHDon>C26TTM</KHHDon><SHDon>${so}</SHDon><NLap>${ngay}</NLap><DVTTe>VND</DVTTe>${them}</TTChung><NDHDon><NBan><Ten>${ban}</Ten><MST>${mst}</MST></NBan><NMua><Ten>CÔNG TY TNHH THƯƠNG MẠI LUNAR LUCKY</Ten><MST>${mua}</MST></NMua><DSHHDVu>${'<HHDVu><STT>1</STT><THHDVu>Hộp &amp; túi &lt;đỏ&gt;</THHDVu><TSuat>8%</TSuat></HHDVu>'.repeat(9)}</DSHHDVu><TToan><THTTLTSuat>${suat.map((s) => `<LTSuat><TSuat>${s}</TSuat></LTSuat>`).join('')}</THTTLTSuat><TgTCThue>${tong - thue}</TgTCThue><TgTThue>${thue}</TgTThue><TgTTTBSo>${tong}.0</TgTTTBSo></TToan></NDHDon></DLHDon><DSCKS><NBan>${'x'.repeat(5000)}</NBan></DSCKS></HDon>`;
const them = async (amount, supplier, spent_on, note = '', x = {}) => { const [id] = await db('expenses').insert({ loai: 'nhap_hang', category: 'Nhập hàng', amount, supplier, spent_on, note, source: 'telegram', account: 'TK công ty', created_by: 'T', ...x }); await require('../src/lib/ke-toan-sheet').push(id); return id; };
const kh = (id) => db('expenses').where({ id }).first(); const dong = (id) => o.find((h) => String(h[11]).startsWith(`Bot #${id} `) );
const CHAT = -100777; let n = 1;
const bam = (data) => tg.handleUpdate({ update_id: ++n, callback_query: { id: `c${n}`, data, from: { id: 1, first_name: 'Vĩ' }, message: { message_id: 9, chat: { id: CHAT, type: 'supergroup' } } } });
const nhan = (m) => tg.handleUpdate({ update_id: ++n, message: { message_id: ++n, chat: { id: CHAT, type: 'supergroup' }, from: { id: 1, first_name: 'Vĩ' }, ...m } });

(async () => {
  await db.migrate.latest(); console.log = ((g) => (...a) => (/^\[/.test(a[0]) ? null : g(...a)))(console.log);
  for (const t of ['expenses', 'ke_toan_hoa_don', 'ke_toan_hoa_don_khoan', 'ke_toan_nhap']) await db(t).del();
  await settings.save({ telegram_chat_id: '-1', telegram_ketoan_chat_id: String(CHAT), ke_toan_sheet_url: 'https://script.google.com/macros/s/x/exec', ke_toan_sheet_key: 'khoa-thu' });
  const x = hd.docXml(xml({ so: '00000147', tong: 2160003, thue: 160000 }));
  ok(x.tong === 2160003 && x.thue_suat === 8 && x.ngay === '2026-12-23' && !x.canh_bao && x.mat_hang.startsWith('Hộp & túi <đỏ>'), 'Đọc đúng XML hóa đơn');
  ok(hd.giongTen('CT TNHH VD BINH MINH', 'CÔNG TY TNHH VD BÌNH MINH') && hd.giongTen('CTY CO PHAN SONG XANH', 'CÔNG TY CỔ PHẦN SÔNG XANH') && !hd.giongTen('CONG TY TNHH ABC GROUP', 'CÔNG TY TNHH XYZ GROUP'), 'Nhận tên sao kê không dấu, không nhầm 2 công ty cùng chữ GROUP');

  const a = await them(2160003, 'CT TNHH Đầu tư và Sản xuất Bao bì Mẫu Số', '2026-12-23', 'Mua hộp');
  let r = await hd.nhanXml(xml({ so: '00000147', tong: 2160003, thue: 160000 }), 'https://drive.google.com/file/d/abc/view');
  let k = await kh(a);
  ok(r.khop && k.has_invoice && k.invoice_no === 'C26TTM-00000147' && k.vat_amount === 160000, 'Đúng tiền + đúng tên → tự khớp');
  ok(o[3][16] === 'Đối soát hóa đơn' && dong(a)[7] === 'Có' && dong(a)[8] === '8%' && dong(a)[17].includes('abc') && dong(a)[18] === 'Đã hóa đơn', 'Google Sheet: điền số, thuế, link, chữ "Đã hóa đơn"');
  ok(quyTac.length === 4 && quyTac[0].mau === '#93d48f' && quyTac.at(-1) === 'hồng' && o[4][16].includes('$E5=""') && o[9][16].includes('$E10=""') && !o[9][16].includes('$H5'), 'Màu xanh đứng trước màu hồng; công thức đúng từng dòng');
  const t0 = tin.length; r = await hd.nhanXml(xml({ so: '147', tong: 2160003, thue: 160000 }));
  ok(r.trung && tin.length === t0 && quyTac.length === 4, 'Gửi lại cùng hóa đơn → không ghi trùng, không nhắn lại');

  // cọc 2 lần
  const b1 = await them(25000000, 'CONG TY TNHH QUA TANG VI DU', '2026-12-25', 'Cọc'); const b2 = await them(15000000, 'CONG TY TNHH QUA TANG VI DU', '2026-12-27', 'Trả nốt');
  r = await hd.nhanXml(xml({ so: '9', ban: 'CÔNG TY TNHH QUÀ TẶNG VÍ DỤ', mst: '0109', tong: 44000000, thue: 3000000 }));
  const the = tin.at(-1); ok(!r.khop && /chưa khớp/.test(the.text) && the.reply_markup.inline_keyboard.length === 3 && String(the.chat_id) === String(CHAT), 'Trả nhiều lần → hỏi bằng nút trong nhóm tài chính');
  await bam(`kt:hd:ok:${r.id}`); ok(!(await kh(b1)).has_invoice, 'Chưa chọn mà bấm Khớp → không ghi');
  await bam(`kt:hd:t:${r.id}:${b1}`); await bam(`kt:hd:t:${r.id}:${b2}`); await bam(`kt:hd:ok:${r.id}`);
  ok((await kh(b1)).vat_amount + (await kh(b2)).vat_amount === 3000000 && dong(b1)[18] === 'Đã hóa đơn, còn phải trả 4.000.000₫'.replace('₫', dong(b1)[18].slice(-1)), `Khớp 2 khoản, VAT chia đủ 3tr, báo "${dong(b1)[18]}"`);
  await bam(`kt:hd:go:${r.id}`); ok(!(await kh(b1)).has_invoice && dong(b1)[7] === 'Không' && dong(b1)[18] === '' && dong(b1)[9] === '', 'Gỡ khớp nhầm → sổ và Sheet về như cũ');
  await bam(`kt:hd:bo:${r.id}`);

  // không tự khớp
  await them(5000000, 'CONG TY TNHH MINH ANH', '2026-12-20'); await them(5000000, 'CONG TY TNHH MINH ANH', '2026-12-22');
  ok(!(await hd.nhanXml(xml({ so: '1', ban: 'CÔNG TY TNHH MINH ANH', mst: '02', tong: 5000000, thue: 370370 }))).khop, '2 khoản giống hệt → hỏi, không đoán');
  const c = await them(700000, 'CONG TY TNHH HOA SEN', '2026-12-22');
  ok(!(await hd.nhanXml(xml({ so: '1', ban: 'CÔNG TY TNHH HOA SEN', mst: '03', mua: '0999', tong: 700000, thue: 51852 }))).khop && /KHÔNG ghi mã số thuế/.test(tin.at(-1).text), 'Hóa đơn sai mã số thuế công ty → cảnh báo, không tự khớp');
  ok(!(await hd.nhanXml(xml({ so: '2', ban: 'CÔNG TY TNHH HOA SEN', mst: '03', tong: 700000, thue: 51852, them: '<TTHDLQuan><TCHDon>1</TCHDon><SHDCLQuan>1</SHDCLQuan></TTHDLQuan>' }))).khop && /THAY THẾ/.test(tin.at(-1).text), 'Hóa đơn thay thế → cảnh báo, không tự khớp');
  ok((await hd.nhanXml(xml({ so: '5', mst: hd.MST, mua: '0999', tong: 1, thue: 0 }))).boQua, 'Hóa đơn mình bán ra → bỏ qua');

  // 1 lần chuyển, 2 hóa đơn
  const g = await them(10000000, 'CONG TY TNHH AN KHANG', '2026-12-22');
  for (const [so, tong, thue] of [['1', 6000000, 444444], ['2', 4000000, 296296]]) { r = await hd.nhanXml(xml({ so, ban: 'CÔNG TY TNHH AN KHANG', mst: '04', tong, thue }), `https://drive.google.com/hd${so}`); await bam(`kt:hd:t:${r.id}:${g}`); await bam(`kt:hd:ok:${r.id}`); if (so === '1') ok(/còn thiếu 4\.000\.000/.test(dong(g)[18]), 'Hóa đơn mới được 6/10tr → báo còn thiếu 4tr'); }
  ok((await kh(g)).vat_amount === 740740 && dong(g)[18] === 'Đã hóa đơn' && (await kh(g)).invoice_no === 'C26TTM-1, C26TTM-2', '1 lần chuyển trả 2 hóa đơn → đủ, xanh');

  ok(dong(g)[9] === 'C26TTM-1, C26TTM-2' && JSON.stringify(bam1.slice(-2)) === JSON.stringify([['C26TTM-1', 'https://drive.google.com/hd1'], ['C26TTM-2', 'https://drive.google.com/hd2']]), 'Ô Số hóa đơn: bấm số nào mở đúng hóa đơn đó');

  // hóa đơn về trước, tiền chuyển sau
  await hd.nhanXml(xml({ so: '77', ban: 'CÔNG TY CỔ PHẦN SÔNG XANH', mst: '05', tong: 1512000, thue: 112000 })); const h = await them(1512000, 'CTY CO PHAN SONG XANH', '2026-12-26');
  ok(await hd.sauKhiGhi(h) && (await kh(h)).has_invoice, 'Hóa đơn về trước, ghi khoản sau → tự khớp');

  // lệnh
  await nhan({ text: `/hoadon ${c} 0000123 8` }); ok((await kh(c)).invoice_no === '0000123' && (await kh(c)).vat_amount === 51852 && dong(c)[9] === '0000123', '/hoadon ghi tay → vào sổ và Sheet');
  await nhan({ text: '/hoadon' }); ok(/Chưa có hóa đơn: 4 khoản/.test(tin.at(-1).text), '/hoadon → danh sách khoản còn thiếu');
  files.f1 = xml({ so: '88', ban: 'CÔNG TY TNHH MỚI', mst: '06', tong: 999000, thue: 74000 });
  await nhan({ document: { file_id: 'f1', file_name: 'HD.XML', file_size: 900 } }); ok(/Đã nhận hóa đơn/.test(tin.at(-1).text), 'Thả file XML vào nhóm → nhận được');

  // cổng web + mã Gmail thật chạy trên hộp thư giả
  await nhan({ text: '/noihoadon' }); const ma = /<code>(hd-\w+)<\/code>/.exec(tin.at(-1).text)[1];
  ok(!(await settings.all()).ke_toan_hoa_don_key.includes(ma), 'Web chỉ giữ bản băm của mã nối');
  const app = require('express')(); app.use(require('express').json({ limit: '100kb' })); app.use(require('../src/routes/cong-hoa-don').router); const sv = app.listen(0); await new Promise((s) => sv.once('listening', s));
  const http = (body, key) => new Promise((s) => { const q = require('http').request({ port: sv.address().port, method: 'POST', path: '/cong-hoa-don', headers: { 'content-type': 'application/json', 'x-hoa-don-key': key } }, (p) => { p.resume(); p.on('end', () => s(p.statusCode)); }); q.end(JSON.stringify(body)); });
  ok(await http({ ping: true }, 'sai') === 404 && await http({ ping: true }, ma) === 200 && await http({ thu: { id: 1 } }, ma) === 400, 'Cổng web: sai mã thì 404, đúng mã thì nhận');
  const tep = (name, s) => ({ getName: () => name, getDataAsString: () => s, copyBlob: () => ({ setName: (t) => ({ getUrl: () => `https://drive.google.com/${encodeURIComponent(t)}` }) }) });
  const p1 = await them(4320000, 'CTY TNHH SAN XUAT VA TM THU NGHIEM', '2026-12-27');
  const thu = [['m1', 'Hóa đơn điện tử', [tep('a.pdf', ''), tep('a.xml', xml({ so: '500', ban: 'CÔNG TY TNHH SẢN XUẤT VÀ TM THỬ NGHIỆM', mst: '07', tong: 4320000, thue: 320000 }))]], ['m2', 'Ảnh sản phẩm', [tep('x.jpg', '')]], ['m3', 'Gửi hóa đơn tháng 12', [tep('hd.pdf', '')]]]
    .map(([id, sub, f], i) => ({ getId: () => id, getSubject: () => sub, getFrom: () => 'ncc@vd.vn', getDate: () => new Date(Date.UTC(2026, 11, 27, i)), getAttachments: () => f }));
  const kho = {}; const gui = []; let sap = true;
  const mail = vm.createContext({ console: { log() {}, error() {} }, Session: { getEffectiveUser: () => ({ getEmail: () => 'x' }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, PropertiesService: { getScriptProperties: () => ({ getProperty: (q) => kho[q] || null, setProperty: (q, v) => { kho[q] = v; } }) },
    GmailApp: { search: () => [{ getMessages: () => [...thu].reverse() }] }, DriveApp: { getFoldersByName: () => ({ hasNext: () => true, next: () => ({ getViewers: () => [], getFilesByName: () => ({ hasNext: () => false }), createFile: (b) => b }) }) },
    Utilities: { formatDate: () => '2026-12-27' }, UrlFetchApp: { fetch: (u, q) => { if (!sap) gui.push(q); return { getResponseCode: () => (sap ? 500 : 200) }; } } });
  vm.runInContext(doc('gmail-hoa-don.gs').replace('THAY_BANG_MA_BOT_DUA', ma), mail); const chay = () => vm.runInContext('docThu()', mail);
  chay(); ok(!kho.MOC, 'Web đang lỗi → giữ thư lại, không bỏ sót'); sap = false; chay(); chay();
  ok(gui.length === 2 && gui.every((q) => q.payload.length < 6000), 'Đọc thư: gửi đúng 2 thư hóa đơn, bỏ thư ảnh, chạy lại không gửi trùng, bản gửi nhẹ');
  for (const q of gui) await http(JSON.parse(q.payload), q.headers['x-hoa-don-key']);
  ok((await kh(p1)).has_invoice && dong(p1)[18] === 'Đã hóa đơn' && dong(p1)[17].includes('m1'), 'Từ email → khớp sổ → tô xanh Sheet, có link hóa đơn');
  const t1 = tin.length; ok(/không kèm file XML/.test(tin.at(-1).text), 'Thư chỉ có PDF → báo người xem, không đoán số'); await http(JSON.parse(gui[1].payload), ma); ok(tin.length === t1, 'Không báo lại thư cũ');
  thu.push({ getId: () => 'm4', getSubject: () => '2 hóa đơn', getFrom: () => 'n', getDate: () => new Date(Date.UTC(2026, 11, 28)), getAttachments: () => [tep('hd2.pdf', ''), tep('hd1.xml', xml({ so: '601', tong: 1000, thue: 74 })), tep('hd2.xml', xml({ so: '602', tong: 2000, thue: 148 }))] });
  gui.length = 0; chay(); const lk = gui.map((q) => JSON.parse(q.payload).thu.link);
  ok(lk.length === 2 && lk[0].endsWith('hd1.xml') && lk[1].endsWith('hd2.pdf'), '1 thư có 2 hóa đơn → mỗi hóa đơn đúng file của nó');
  sv.close();
})().catch((err) => { loi++; console.error(err); }).finally(async () => { console.log(`\n${dat} đạt, ${loi} lỗi`); await db.destroy(); process.exit(loi ? 1 : 0); });
