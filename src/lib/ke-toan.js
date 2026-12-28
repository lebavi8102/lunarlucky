/**
 * Bot KẾ TOÁN Lunar Lucky (03/12/2026) — làm việc trong chủ đề KẾ TOÁN của nhóm Telegram (/chonketoan).
 *
 *  • Ghi sổ: nhắn "chi 3tr quảng cáo fb hôm qua" hoặc gửi ẢNH HÓA ĐƠN → AI đọc → thẻ nháp → bấm ✅ Lưu.
 *  • Hỏi: "tháng này lãi bao nhiêu?", "còn phải nộp VAT bao nhiêu?" → AI trả lời từ số liệu thật của web.
 *  • Lệnh: /baocao [tuan|thang|thangtruoc|quy|nam] · /vat · /congno · /xuatketoan [thang|thangtruoc|quy|quytruoc|nam]
 *  • Tự động: báo cáo tuần tối Chủ nhật; nhắc hạn nộp VAT trước 7 ngày và 1 ngày.
 *
 * Nguyên tắc số liệu:
 *  - Doanh thu + giá vốn lấy từ ĐƠN HÀNG (profit.report) — không nhập tay lần 2.
 *  - Sổ expenses có "loại": chi_phi (trừ vào lãi) · nhap_hang (giá vốn đã tính theo đơn → KHÔNG trừ lãi lần 2,
 *    chỉ dùng cho dòng tiền + VAT đầu vào) · nop_thue · gop_von · rut_tien · thu_khac · hoan_ung (công ty trả lại người đã bỏ tiền riêng, không trừ lãi).
 *  - Khoản chi phải biết AI BỎ TIỀN (công ty hay tiền riêng của ai). Không đọc ra thì hỏi bằng nút, không tự ghi là công ty trả.
 *  - VAT là TẠM TÍNH để để dành tiền; số khai chính thức do kế toán làm.
 */
const config = require('../config');
const db = require('../db');
const notify = require('./notify');
const settings = require('./settings');
const profit = require('./profit');
const nc = require('./nguoi-chi');
const { todayVN, money } = require('./format');

const e = (s) => notify.escapeTg(String(s ?? ''));
const LOAI = {
  chi_phi: 'Chi phí', nhap_hang: 'Nhập hàng', nop_thue: 'Nộp thuế', gop_von: 'Góp vốn', rut_tien: 'Rút tiền', thu_khac: 'Thu khác', hoan_ung: 'Trả lại tiền ứng',
};
const LOAI_ICON = { chi_phi: '💸', nhap_hang: '📦', nop_thue: '🏛', gop_von: '💰', rut_tien: '👛', thu_khac: '➕', hoan_ung: '↩️' };
const TIEN_VAO = ['gop_von', 'thu_khac'];
const NOP_THUE = ['Thuế VAT', 'Thuế khác'];
const NGUON = { cong_ty: 'TK công ty', quy_tien_mat: 'Tiền mặt', tien_rieng: 'TK cá nhân' };
const nhomHien = () => profit.EXPENSE_CATEGORIES.map((c, i) => [c, i]).sort((a, b) => (a[0] === 'Khác') - (b[0] === 'Khác')); // "Khác" hiện cuối
const DEFAULT_MODEL = 'claude-haiku-5-5';

let client;
const getClient = () => (client ||= new (require('@anthropic-ai/sdk'))({ maxRetries: 2, timeout: 60000 }));

// ------------------------------------------------------------------ ngày, kỳ báo cáo
const addDays = (day, n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  .format(new Date(new Date(`${day}T12:00:00+07:00`).getTime() + n * 86400000));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const endOfMonth = (y, m) => { const d = new Date(Date.UTC(y, m, 0)); return d.toISOString().slice(0, 10); };
function quarterOf(day) {
  const y = Number(day.slice(0, 4)); const q = Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1;
  const from = `${y}-${String(3 * q - 2).padStart(2, '0')}-01`;
  const to = endOfMonth(y, 3 * q);
  // Hạn nộp tờ khai/thuế VAT theo quý: ngày cuối tháng đầu của quý sau (trùng nghỉ thì lùi — kế toán sẽ báo)
  const ny = q === 4 ? y + 1 : y; const nm = q === 4 ? 1 : 3 * q + 1;
  return { q, y, from, to, han: endOfMonth(ny, nm), ten: `Q${q}/${y}` };
}
function period(key, today = todayVN()) {
  const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
  switch (key) {
    case 'tuan': return { from: addDays(today, -6), to: today, ten: '7 ngày qua' };
    case 'thangtruoc': {
      const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1;
      return { from: `${py}-${String(pm).padStart(2, '0')}-01`, to: endOfMonth(py, pm), ten: `tháng ${pm}/${py}` };
    }
    case 'quy': { const q = quarterOf(today); return { from: q.from, to: today, ten: `quý ${q.q}/${q.y}` }; }
    case 'quytruoc': { const q = quarterOf(addDays(quarterOf(today).from, -1)); return { from: q.from, to: q.to, ten: `quý ${q.q}/${q.y}` }; }
    case 'nam': return { from: `${y}-01-01`, to: today, ten: `năm ${y}` };
    default: return { from: `${today.slice(0, 7)}-01`, to: today, ten: `tháng ${m}/${y}` };
  }
}
/** Sổ chỉ tính từ ngày công ty bắt đầu (cài đặt ke_toan_tu_ngay). */
async function clamp(p) {
  const s = await settings.all();
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(s.ke_toan_tu_ngay || '')) ? s.ke_toan_tu_ngay : '';
  // first: kỳ bắt đầu đúng ngày mở sổ → gộp cả các khoản chi TRƯỚC THÀNH LẬP (phí thành lập, cọc...) vào kỳ này
  if (start && p.from <= start) return { ...p, from: start > p.to ? p.to : start, first: true, batDau: start };
  return p;
}
const vatRate = async () => { const r = Number((await settings.all()).ke_toan_vat); return Number.isFinite(r) && r >= 0 ? r : 8; };
const vatIn = (amount, rate) => Math.round((Number(amount) || 0) * rate / (100 + rate));

// ------------------------------------------------------------------ tổng hợp số liệu
async function summary(p) {
  const r = await profit.report({ from: p.from, to: p.to, entity: 'lunar' }); // chỉ đơn của công ty Lunar (đơn ký qua Thành Anh Gift tách riêng)
  // Kỳ đầu tiên: lấy cả các khoản ghi trước ngày mở sổ (chi phí trước thành lập)
  const rows = await db('expenses').whereBetween('spent_on', [p.first ? '0000-01-01' : p.from, p.to])
    .select('loai', 'category', 'amount', 'has_invoice', 'vat_amount', 'paid_by', 'note', 'spent_on', 'supplier');
  const pre = p.first ? rows.filter((x) => x.spent_on < p.from) : [];
  const preChiPhi = pre.filter((x) => (x.loai || 'chi_phi') === 'chi_phi').reduce((a, x) => a + Number(x.amount), 0);
  const by = {};
  for (const x of rows) by[x.loai || 'chi_phi'] = (by[x.loai || 'chi_phi'] || 0) + Number(x.amount);
  const rate = await vatRate();
  const vatOut = vatIn(r.revenue, rate);
  // hóa đơn trước thành lập chưa đứng tên công ty → không tính VAT đầu vào
  const vatInput = rows.filter((x) => x.spent_on >= p.from && ['chi_phi', 'nhap_hang'].includes(x.loai || 'chi_phi') && x.has_invoice)
    .reduce((a, x) => a + (Number(x.vat_amount) || 0), 0);
  const noHd = rows.filter((x) => ['chi_phi', 'nhap_hang'].includes(x.loai || 'chi_phi') && !x.has_invoice)
    .reduce((a, x) => a + Number(x.amount), 0);
  const vatPaid = rows.filter((x) => x.loai === 'nop_thue' && x.category === 'Thuế VAT').reduce((a, x) => a + Number(x.amount), 0);
  return {
    ...p, revenue: r.revenue, orders: r.orders, cogs: r.cogs, gross: r.gross,
    expenses: r.expenses + preChiPhi,
    expenseByCat: preChiPhi ? { ...r.expenseByCat, 'Chi phí trước thành lập': preChiPhi } : r.expenseByCat,
    net: r.net - preChiPhi, truocThanhLap: preChiPhi, missingCost: r.missingCost, thanhAnh: r.excluded || { orders: 0, revenue: 0 }, pendingOrders: r.pendingOrders, pendingValue: r.pendingValue,
    nhapHang: by.nhap_hang || 0, gopVon: by.gop_von || 0, rutTien: by.rut_tien || 0, nopThue: by.nop_thue || 0, thuKhac: by.thu_khac || 0, hoanUng: by.hoan_ung || 0,
    vatRate: rate, vatOut, vatInput, vatDue: Math.max(0, vatOut - vatInput), vatPaid, chiKhongHoaDon: noHd,
    lonNhat: rows.filter((x) => (x.loai || 'chi_phi') !== 'gop_von').sort((a, b) => b.amount - a.amount).slice(0, 5),
  };
}

async function congNo(limit = 10) {
  const s = await settings.all();
  const start = s.ke_toan_tu_ngay || '2000-01-01';
  const rows = await db('orders').whereNot('status', 'cancelled').whereNotIn('payment_status', ['paid', 'refunded'])
    .where('created_at', '>=', new Date(`${start}T00:00:00+07:00`))
    .select('id', 'code', 'customer_name', 'phone', 'total', 'deposit_amount', 'payment_status', 'payment_method', 'status', 'created_at', 'delivery_date', 'phap_nhan')
    .orderBy('created_at', 'asc');
  const pay = require('./payment');
  const pn = await require('./phap-nhan').classify(rows);
  const list = rows.filter((o) => pn.get(o.id) === 'lunar').map((o) => ({ ...o, due: pay.amountDue(o) })).filter((o) => o.due > 0);
  return { total: list.reduce((a, o) => a + o.due, 0), count: list.length, top: list.slice(0, limit) };
}

async function vatQuarter(day = todayVN()) {
  const q = quarterOf(day);
  const p = await clamp({ from: q.from, to: q.to < day ? q.to : day });
  const sm = await summary(p);
  // tiền đã nộp cho quý này: các khoản "Thuế VAT" ghi từ sau quý đến hạn + 30 ngày
  const paid = await db('expenses').where({ loai: 'nop_thue', category: 'Thuế VAT' })
    .where('spent_on', '>', q.to).where('spent_on', '<=', addDays(q.han, 30)).sum({ s: 'amount' }).first();
  return { ...q, vatOut: sm.vatOut, vatInput: sm.vatInput, vatDue: sm.vatDue, paid: Number(paid && paid.s) || 0, rate: sm.vatRate };
}

// ------------------------------------------------------------------ văn bản báo cáo
function reportText(sm, title) {
  const L = [`📊 <b>${e(title || `Báo cáo ${sm.ten}`)}</b> (${dmy(sm.from)} – ${dmy(sm.to)})`, ''];
  if (sm.truocThanhLap) L.push(`<i>Kỳ đầu: đã gộp ${money(sm.truocThanhLap)} chi phí trước thành lập (trước ${dmy(sm.from)}).</i>`, '');
  L.push(`💵 Doanh thu: <b>${money(sm.revenue)}</b> (${sm.orders} đơn đã thu tiền)`);
  L.push(`📦 Giá vốn hàng bán: ${money(sm.cogs)}${sm.missingCost ? ` <i>(thiếu giá vốn ${sm.missingCost} giỏ)</i>` : ''}`);
  L.push(`💸 Chi phí vận hành: ${money(sm.expenses)}`);
  const cats = Object.entries(sm.expenseByCat || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  for (const [c, v] of cats) L.push(`   • ${e(c)}: ${money(v)}`);
  L.push(`📈 <b>Lãi tạm tính: ${money(sm.net)}</b>`);
  L.push(`🏛 VAT tạm tính (${sm.vatRate}%): đầu ra ${money(sm.vatOut)} − đầu vào ${money(sm.vatInput)} = <b>${money(sm.vatDue)}</b>`);
  L.push(`📈 Lãi sau khi trừ VAT phải nộp: <b>${money(sm.net - sm.vatDue)}</b>`);
  const flow = [];
  if (sm.nhapHang) flow.push(`nhập hàng ${money(sm.nhapHang)}`);
  if (sm.gopVon) flow.push(`góp vốn ${money(sm.gopVon)}`);
  if (sm.rutTien) flow.push(`rút ra ${money(sm.rutTien)}`);
  if (sm.nopThue) flow.push(`đã nộp thuế ${money(sm.nopThue)}`);
  if (sm.thuKhac) flow.push(`thu khác ${money(sm.thuKhac)}`);
  if (sm.hoanUng) flow.push(`trả lại tiền ứng ${money(sm.hoanUng)}`);
  if (flow.length) L.push(`🔁 Tiền ra vào khác: ${flow.join(' · ')}`);
  if (sm.thanhAnh && sm.thanhAnh.orders) L.push(`🏢 Đơn ký qua Thành Anh Gift (KHÔNG tính vào sổ công ty): ${sm.thanhAnh.orders} đơn · ${money(sm.thanhAnh.revenue)}`);
  if (sm.pendingOrders) L.push(`⏳ Đơn chưa thu tiền trong kỳ: ${sm.pendingOrders} đơn · ${money(sm.pendingValue)}`);
  if (sm.chiKhongHoaDon) L.push(`⚠️ Chi không có hóa đơn: ${money(sm.chiKhongHoaDon)} — khó tính vào chi phí, nên xin hóa đơn.`);
  L.push('', '<i>Số tạm tính để quản lý. Số thuế chính thức do kế toán khai.</i>');
  return L.join('\n');
}

async function vatText(day = todayVN()) {
  const v = await vatQuarter(day);
  const con = Math.max(0, v.vatDue - v.paid);
  return [
    `🏛 <b>VAT ${v.ten}</b> (tạm tính ${v.rate}%, từ ${dmy(v.from)})`,
    `Đầu ra (trên doanh thu): ${money(v.vatOut)}`,
    `Đầu vào (hóa đơn đã ghi): ${money(v.vatInput)}`,
    `Phải nộp: <b>${money(v.vatDue)}</b> · đã nộp: ${money(v.paid)} · <b>còn: ${money(con)}</b>`,
    `Hạn nộp dự kiến: <b>${dmy(v.han)}</b>`,
    '',
    '💡 Để dành đủ số "còn" trong tài khoản trước hạn. Nộp xong nhắn: <code>nộp thuế VAT 5tr</code>.',
  ].join('\n');
}

async function congNoText() {
  const c = await congNo();
  if (!c.count) return '✅ Không có đơn nào của công ty Lunar đang nợ tiền.';
  const { date } = require('./format');
  const L = [`🧾 <b>Khách còn nợ: ${money(c.total)}</b> (${c.count} đơn)`];
  for (const o of c.top) L.push(`• <code>${e(o.code)}</code> ${e(o.customer_name)} — còn ${money(o.due)} · đặt ${date(o.created_at)}`);
  if (c.count > c.top.length) L.push(`… và ${c.count - c.top.length} đơn khác (xem admin → Đơn hàng).`);
  return L.join('\n');
}

// ------------------------------------------------------------------ AI đọc tin / ảnh
const TOOLS = [
  {
    name: 'ghi_so',
    description: 'Ghi 1 khoản tiền vào sổ thu chi công ty (khi người dùng báo đã chi / đã thu / gửi ảnh hóa đơn, phiếu chi, biên lai chuyển khoản).',
    input_schema: {
      type: 'object',
      properties: {
        loai: { type: 'string', enum: Object.keys(LOAI), description: 'chi_phi: chi vận hành (ship, quảng cáo, bao bì-thiệp-túi, lương, kế toán, điện nước, đi lại, thiết bị, phí NH...), kể cả khi người nhà bỏ tiền riêng trả. nhap_hang: mua hàng hóa để bán (giỏ quà, bánh kẹo, rượu, trà... từ nhà cung cấp). nop_thue: tiền thuế nộp cho nhà nước (đi lại, phí dịch vụ làm thuế là chi_phi). gop_von: thành viên góp vốn vào công ty. rut_tien: công ty đưa tiền cho thành viên tạm ứng / chia lãi. hoan_ung: công ty TRẢ LẠI tiền cho người đã bỏ tiền riêng chi trước. thu_khac: tiền vào không phải bán hàng (lãi NH, thanh lý...).' },
        nhom: { type: 'string', description: `Chỉ khi loai=chi_phi: chọn 1 trong ${JSON.stringify(profit.EXPENSE_CATEGORIES)}. Khi loai=nop_thue: "Thuế VAT" hoặc "Thuế khác".` },
        so_tien: { type: 'integer', description: 'Tổng số tiền đồng (đã gồm VAT nếu có). "3tr" = 3000000, "500k" = 500000, "1tr2" = 1200000.' },
        ngay: { type: 'string', description: 'YYYY-MM-DD. Không nói ngày → hôm nay. "hôm qua" → hôm qua. Ảnh hóa đơn → ngày trên hóa đơn.' },
        noi_dung: { type: 'string', description: 'Mô tả ngắn, VD "Quảng cáo Facebook tuần 1/12", "Nhập 200 hộp Danisa".' },
        nha_cung_cap: { type: 'string', description: 'Bên NHẬN tiền: nhà cung cấp / người thụ hưởng trên biên lai (nếu có).' },
        co_hoa_don: { type: 'boolean', description: 'true nếu có HÓA ĐƠN GTGT (VAT) — ảnh là hóa đơn điện tử/đỏ có mã số thuế, hoặc người dùng nói "có hóa đơn".' },
        thue_suat: { type: 'integer', enum: [0, 5, 8, 10], description: 'Thuế suất VAT % trên hóa đơn (nếu có).' },
        tien_vat: { type: 'integer', description: 'Tiền thuế GTGT ghi trên hóa đơn (nếu đọc được).' },
        so_hoa_don: { type: 'string', description: 'Số hóa đơn (nếu có).' },
        nguoi: { type: 'string', description: 'Họ tên đầy đủ của người BỎ TIỀN RA (người chuyển), chép đúng như trên ảnh. Tìm ở: mục người chuyển / tài khoản nguồn; NỘI DUNG chuyển khoản, VD "NGUYEN VAN A chuyen khoan", "TRAN THI B chuyen tien" → người chuyển là NGUYEN VAN A, TRAN THI B; hoặc lời người nhắn, VD "Huyền trả", "Vĩ chi". KHÔNG lấy tên người nhận. Bên chuyển là công ty Lunar Lucky (thấy tên trên ảnh hoặc trong nội dung) thì ghi "Lunar Lucky". Với hoan_ung, rut_tien: tên người nhận tiền; gop_von: tên người góp. Không thấy thì để trống, không đoán.' },
        ngan_hang_nguon: { type: 'string', description: 'Ngân hàng của NGƯỜI CHUYỂN: nhìn logo, tên app của màn hình (VPBank, Techcombank, TPBank, VCB Digibank...) hoặc mục tài khoản nguồn. KHÔNG phải "ngân hàng nhận / thụ hưởng". App doanh nghiệp của MB (có dòng "Phê duyệt giao dịch khác") → "MB doanh nghiệp". Không phải ảnh chuyển khoản thì để trống.' },
        stk_nguon: { type: 'string', description: 'Số tài khoản NGUỒN (của người chuyển) nếu ảnh có ghi, ở mục "Tài khoản nguồn" / "Từ tài khoản", hoặc số sau chữ "Tài khoản:" trong thông báo trừ tiền. Bị che thì chép các số còn thấy. KHÔNG lấy số tài khoản người nhận. Không có thì để trống.' },
        nguon: { type: 'string', enum: [...Object.keys(NGUON), 'chua_ro'], description: 'Tiền lấy từ đâu. cong_ty: tài khoản nguồn hoặc nội dung ghi tên công ty Lunar Lucky (nội dung "CTY TNHH... thanh toan" là bên chuyển), app MB doanh nghiệp, hoặc người dùng nói công ty trả. Người NHẬN là công ty thì KHÔNG phải cong_ty; khoản chi cho việc công ty cũng không có nghĩa là công ty trả. quy_tien_mat: người dùng nói rõ là quỹ tiền mặt của công ty. tien_rieng: người chuyển là một cá nhân, hoặc người dùng nói ai đó trả / ứng. Còn lại: chua_ro.' },
        thieu: { type: 'string', description: 'Nếu thiếu thông tin quan trọng (chưa rõ số tiền) → ghi câu hỏi lại ngắn gọn, KHÔNG đoán số tiền.' },
      },
      required: ['loai', 'so_tien', 'ngay', 'noi_dung', 'nguon'],
    },
  },
  {
    name: 'hoi',
    description: 'Người dùng HỎI về số liệu (lãi, doanh thu, chi phí, VAT, công nợ, tiền...) hoặc hỏi cách làm kế toán — không phải báo một khoản mới.',
    input_schema: { type: 'object', properties: { cau_hoi: { type: 'string' } }, required: ['cau_hoi'] },
  },
  {
    name: 'khong_ro',
    description: 'Tin không liên quan đến tiền / không đủ để ghi (VD ảnh không phải chứng từ, chào hỏi).',
    input_schema: { type: 'object', properties: { tra_loi: { type: 'string', description: 'Câu trả lời ngắn, tiếng Việt.' } }, required: ['tra_loi'] },
  },
];

function systemPrompt(today) {
  return `Bạn là trợ lý kế toán của Công ty TNHH Thương mại Lunar Lucky (bán giỏ quà Tết, khách lẻ + doanh nghiệp, Hà Nội). Hôm nay là ${today} (giờ Việt Nam).
Nhiệm vụ: đọc tin nhắn hoặc ảnh chứng từ trong nhóm Telegram nội bộ của chủ shop rồi GỌI ĐÚNG 1 CÔNG CỤ.
- Báo một khoản đã chi/đã thu/gửi ảnh hóa đơn, phiếu chi, biên lai chuyển khoản → ghi_so. Ảnh có NHIỀU món thì ghi TỔNG TIỀN THANH TOÁN, nội dung tóm tắt.
- Tiền bán hàng của đơn trên web KHÔNG cần ghi (hệ thống tự lấy từ đơn hàng). Nếu người dùng báo "khách ABC trả 20tr tiền đơn" → khong_ro, nhắc: tiền bán hàng tự ghi theo đơn trên web; đơn ngoài web thì tạo đơn trong admin.
- Mua giỏ/hàng hóa để bán lại = nhap_hang. Hộp, túi, thiệp, ruy băng, đề can, hoa và phụ kiện trang trí hộp = chi_phi nhóm "Bao bì, hộp, thiệp".
- Xăng xe, taxi, gửi xe, đi lại (kể cả đi cơ quan thuế) = "Đi lại, xăng xe". Sim, hotline, cước mạng = "Điện thoại, internet". Máy tính, linh kiện, đồ dùng = "Thiết bị, đồ dùng". Thiết kế logo, chụp ảnh = "Thiết kế, hình ảnh". Chỉ dùng "Khác" khi không nhóm nào hợp.
- Lương nhân viên/giám đốc = chi_phi nhóm "Lương, thưởng". Công ty đưa tiền cho thành viên (Huyền, Vĩ) tạm ứng / chia lãi = rut_tien. Thành viên tự bỏ tiền trả cho NGƯỜI KHÁC vì việc công ty thì vẫn là chi_phi / nhap_hang, KHÔNG phải rut_tien.
- Công ty trả lại tiền cho người đã ứng ("công ty trả Vĩ 5tr", "hoàn ứng Huyền 2tr") = hoan_ung.
- LUÔN đọc kỹ người chuyển, app ngân hàng, tài khoản nguồn và nội dung chuyển khoản để biết ai bỏ tiền (nguoi, nguon, ngan_hang_nguon, stk_nguon). Không thấy thì nguon = chua_ro, không mặc định là công ty.
- Hỏi số liệu → hoi. Không chắc số tiền → điền "thieu", không bịa.`;
}

async function callAI(params) {
  const s = await settings.all();
  const model = s.ke_toan_model || DEFAULT_MODEL;
  try {
    return await getClient().messages.create({ model, max_tokens: 800, ...params });
  } catch (err) {
    // Haiku đôi khi từ chối yêu cầu (400) → thử lại ngay bằng Sonnet (giống bot tư vấn Fanpage)
    if (err.status !== 400 || model === 'claude-sonnet-5-5') throw err;
    console.error(`[kế toán] ${model} lỗi 400, thử Sonnet:`, String(err.message).slice(0, 200));
    return getClient().messages.create({ model: 'claude-sonnet-5-5', max_tokens: 800, ...params });
  }
}

/** Lý do lỗi AI dễ hiểu (hiện trong nhóm để chủ shop / trợ lý biết đường sửa). */
function aiWhy(err) {
  const m = String((err && err.message) || '');
  if (/credit|balance|billing/i.test(m)) return 'Hết tiền tài khoản Claude — nạp thêm tại console.anthropic.com';
  if (err && (err.status === 401 || err.status === 403)) return 'Khóa ANTHROPIC_API_KEY sai hoặc bị thu hồi';
  if (err && (err.status === 429 || err.status === 529)) return 'Claude đang quá tải, thử lại sau ít phút';
  return `${err && err.status ? `lỗi ${err.status}: ` : ''}${m.slice(0, 160)}`;
}

/** Đọc 1 tin (chữ và/hoặc ảnh) → { tool, input }. */
async function readMessage({ text, image }) {
  const today = todayVN();
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data.toString('base64') } });
  content.push({ type: 'text', text: text ? `Tin nhắn: ${text}` : 'Ảnh chứng từ (không kèm chữ).' });
  const res = await callAI({ system: systemPrompt(today), tools: TOOLS, tool_choice: { type: 'any' }, messages: [{ role: 'user', content }] });
  const t = (res.content || []).find((c) => c.type === 'tool_use');
  if (!t) return { tool: 'khong_ro', input: { tra_loi: 'Em chưa hiểu, anh/chị nhắn lại giúp em nhé (VD: "chi 3tr quảng cáo fb").' } };
  return { tool: t.name, input: t.input || {} };
}

/** Ai bỏ tiền: { account, paid_by, nguon, chuaRo }. Thiếu hoặc mâu thuẫn → chuaRo để hỏi lại. */
function aiChi(x, loai, ds, tk = []) {
  const nh = nc.nganHang(x.ngan_hang_nguon); const stk = nc.soTK(x.stk_nguon); const kem = { nh, stk, theoTK: false };
  let ten = nc.laLunar(x.nguoi) ? '' : nc.chuan(x.nguoi, ds);
  let nguon = NGUON[x.nguon] ? x.nguon : 'chua_ro';
  if (nc.laLunar(x.nguoi) && nguon !== 'quy_tien_mat') nguon = 'cong_ty';
  // AI hay nhầm: bên NHẬN là công ty, hoặc chi cho việc công ty → tưởng công ty trả. Chỉ có ảnh thì phải là app ngân hàng của công ty (MB) hoặc tài khoản đã biết.
  if (x.chiAnh && nguon === 'cong_ty' && !nc.laLunar(x.nguoi) && !/^MB/.test(nh)) nguon = 'chua_ro';
  if (!nc.UNG.includes(loai)) {
    // tiền giữa công ty và 1 người: cần tên người đó khi trả lại tiền ứng
    if (loai === 'hoan_ung' && !ten && x.nha_cung_cap && !nc.laLunar(x.nha_cung_cap)) ten = nc.chuan(x.nha_cung_cap, ds);
    return { account: nguon === 'quy_tien_mat' ? NGUON.quy_tien_mat : NGUON.cong_ty, paid_by: ten || null, nguon, chuaRo: loai === 'hoan_ung' && !ten, ...kem };
  }
  if (ten && nc.gon(ten) === nc.gon(x.nha_cung_cap)) { ten = ''; if (nguon === 'tien_rieng') nguon = 'chua_ro'; } // AI chép nhầm người nhận
  if (ten && nguon === 'chua_ro') nguon = 'tien_rieng';
  if (nguon === 'chua_ro' || (nguon === 'tien_rieng' && !ten)) { // không ghi tên → nhận theo tài khoản đã biết
    const cua = nc.cuaAi({ nh, stk }, tk);
    if (cua === 'cong_ty') { nguon = 'cong_ty'; kem.theoTK = true; } else if (cua) { ten = nc.chuan(cua, ds); nguon = 'tien_rieng'; kem.theoTK = true; }
  }
  const chuaRo = nguon === 'chua_ro' || (nguon === 'tien_rieng' && !ten);
  return { account: NGUON[nguon] || null, paid_by: ten || null, nguon, chuaRo, ...kem };
}

/** Chuẩn hóa khoản AI đọc được → dữ liệu lưu sổ. ds: danh sách tên ở /nguoichi, tk: tài khoản đã biết của ai. */
function normalize(x, ds = [], tk = []) {
  const loai = LOAI[x.loai] ? x.loai : 'chi_phi';
  let category = LOAI[loai];
  if (loai === 'chi_phi') category = profit.EXPENSE_CATEGORIES.includes(x.nhom) ? x.nhom : 'Khác';
  if (loai === 'nop_thue') category = NOP_THUE.includes(x.nhom) ? x.nhom : 'Thuế VAT';
  const amount = Math.round(Number(x.so_tien) || 0);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(x.ngay || '')) ? x.ngay : todayVN();
  const hasInv = !!x.co_hoa_don && ['chi_phi', 'nhap_hang'].includes(loai);
  const rate = [0, 5, 8, 10].includes(Number(x.thue_suat)) ? Number(x.thue_suat) : (hasInv ? 8 : null);
  const vat = hasInv ? (Number(x.tien_vat) > 0 && Number(x.tien_vat) < amount ? Math.round(Number(x.tien_vat)) : vatIn(amount, rate || 0)) : null;
  return {
    loai, category, amount, spent_on: day,
    note: String(x.noi_dung || '').slice(0, 300),
    supplier: x.nha_cung_cap ? String(x.nha_cung_cap).slice(0, 120) : null,
    has_invoice: hasInv, vat_rate: hasInv ? rate : null, vat_amount: vat,
    invoice_no: x.so_hoa_don ? String(x.so_hoa_don).slice(0, 60) : null,
    ...aiChi(x, loai, ds, tk),
    thieu: x.thieu ? String(x.thieu).slice(0, 200) : '',
  };
}

/** Khoản nháp chưa chắc ai bỏ tiền. Nháp tạo trước 24/12 không có nguon → phải hỏi lại, vì hồi đó bot tự điền là công ty. */
const canHoi = (d) => !!d.chuaRo || (!d.nguon && nc.UNG.includes(d.loai));
function dongNguoi(d) {
  const t = nc.tenTK({ nh: d.nh, stk: d.stk }); const tu = t ? ` · từ ${e(t)}` : '';
  if (d.hoiLoai) return `❓ <b>${e(d.paid_by)} trả cho ${e(d.supplier)}, không phải công ty đưa tiền cho người nhà.</b> Bấm Đổi loại chọn đúng loại.`;
  if (canHoi(d)) return d.loai === 'hoan_ung' ? '❓ <b>Trả lại cho ai?</b> Bấm chọn bên dưới.' : t ? `❓ <b>Tài khoản ${e(t)} của ai?</b> Bấm chọn 1 lần, sau bot tự nhớ.` : '❓ <b>Ai bỏ tiền khoản này?</b> Bấm chọn bên dưới.';
  if (d.loai === 'hoan_ung') return `↩️ Công ty trả lại cho <b>${e(d.paid_by)}</b> (${d.account === 'Tiền mặt' ? 'tiền mặt' : 'chuyển khoản'})`;
  if (!nc.UNG.includes(d.loai)) return `🏦 ${e(d.account)}${d.paid_by ? ` · người: ${e(d.paid_by)}` : ''}`;
  if (d.account === 'TK cá nhân') return `👤 <b>${e(d.paid_by)}</b> bỏ tiền riêng, công ty nợ lại${tu}`;
  return `🏢 Công ty trả (${d.account === 'Tiền mặt' ? 'quỹ tiền mặt' : 'tài khoản công ty'})${d.paid_by ? ` · người chi: ${e(d.paid_by)}` : ''}${tu}`;
}

function cardText(d, { id, saved, dropped, by, warn, them } = {}) {
  const head = d.sua && !saved && !dropped ? `🔎 <b>Soát khoản #${d.sua}</b>` : d.sua && dropped ? `⏭ <b>Giữ nguyên khoản #${d.sua}</b>` : d.sua ? `✅ <b>Đã sửa khoản #${d.sua}</b>${by ? ` · ${e(by)}` : ''}` : saved ? `✅ <b>Đã ghi sổ</b> #${saved}${by ? ` · ${e(by)}` : ''}` : dropped ? '🗑 <b>Đã bỏ</b>' : `📝 <b>Kiểm tra trước khi ghi sổ</b>${id ? ` (nháp ${id})` : ''}`;
  const L = [head,
    `${LOAI_ICON[d.loai] || ''} Loại: <b>${e(LOAI[d.loai])}</b>${d.loai === 'chi_phi' || d.loai === 'nop_thue' ? ` · ${e(d.category)}` : ''}`,
    `💵 Số tiền: <b>${money(d.amount)}</b> · ngày ${dmy(d.spent_on)}`,
    `📄 ${e(d.note || '(không ghi nội dung)')}`];
  if (d.sua && !saved && !dropped && d.cu) L.push(`<i>Đang ghi trong sổ: ${e(d.cu)}</i>`);
  if (d.supplier) L.push(`🏪 ${e(d.supplier)}`);
  L.push(d.has_invoice ? `🧾 Có hóa đơn VAT ${d.vat_rate ?? ''}%${d.invoice_no ? ` số ${e(d.invoice_no)}` : ''} · tiền VAT ${money(d.vat_amount)}` : '🧾 Không có hóa đơn VAT');
  if (!dropped) L.push(dongNguoi(d));
  if (d.loai === 'nhap_hang') L.push('<i>Nhập hàng không trừ vào lãi (giá vốn đã tính theo từng đơn bán) — chỉ tính dòng tiền + VAT đầu vào.</i>');
  if (warn) L.push(`⚠️ ${warn}`);
  if (d.thieu && !saved) L.push(`❓ ${e(d.thieu)}`);
  if (them) L.push(them);
  return L.join('\n');
}

/** Nút chọn ai bỏ tiền. Chưa đặt /nguoichi thì lấy tên đã từng ghi. */
async function tenNut() {
  const dat = await nc.tenDat(); if (dat.length) return dat.slice(0, 8);
  const ds = await nc.danhSach();
  const cu = await db('expenses').whereNotNull('paid_by').orderBy('id', 'desc').limit(200).select('paid_by');
  return nc.tach(cu.flatMap((x) => nc.tach(x.paid_by)).map((t) => nc.chuan(t, ds)).join(',')).filter((t) => nc.gon(t).length > 1).slice(0, 6);
}
const khoaTen = (t) => nc.gon(t).replace(/ /g, '_'); // nút nhớ TÊN chứ không nhớ thứ tự: danh sách đổi thì không ghi nhầm người
async function nutNguoi(id, d) {
  const ten = await tenNut(); const rows = [];
  for (let i = 0; i < ten.length; i += 2) rows.push(ten.slice(i, i + 2).map((t) => ({ text: `👤 ${t}`, callback_data: `kt:p:${id}:${khoaTen(t)}` })));
  if (nc.UNG.includes(d.loai)) rows.push([{ text: '🏢 TK công ty', callback_data: `kt:p:${id}:c` }, { text: '💵 Quỹ tiền mặt công ty', callback_data: `kt:p:${id}:m` }]);
  return rows;
}
/** Nút của thẻ nháp: chưa rõ ai bỏ tiền thì hỏi trước, chọn xong mới hiện nút Lưu. */
async function nutThe(id, d, mode = 'main') {
  if (mode === 'nguoi') return { inline_keyboard: [...await nutNguoi(id, d), [{ text: '⬅️ Quay lại', callback_data: `kt:b:${id}` }]] };
  const k = cardKeyboard(id, mode);
  if (mode !== 'main') return k;
  if (canHoi(d)) return { inline_keyboard: [...(d.hoiLoai ? [] : await nutNguoi(id, d)), [{ text: '🔁 Đổi loại', callback_data: `kt:L:${id}` }, { text: d.sua ? '⏭ Giữ như cũ' : '❌ Bỏ', callback_data: `kt:x:${id}` }]] };
  if (d.sua) k.inline_keyboard[0] = [{ text: '✅ Đúng, lưu lại', callback_data: `kt:ok:${id}` }, { text: '⏭ Giữ như cũ', callback_data: `kt:x:${id}` }];
  k.inline_keyboard.push([{ text: d.loai === 'hoan_ung' ? '👤 Đổi người nhận' : '👤 Đổi người bỏ tiền', callback_data: `kt:P:${id}` }]);
  return k;
}

function cardKeyboard(id, mode = 'main') {
  if (mode === 'loai') {
    const ks = Object.keys(LOAI);
    return { inline_keyboard: [ks.slice(0, 3), ks.slice(3, 6), ks.slice(6)].map((row) => row.map((k) => ({ text: `${LOAI_ICON[k]} ${LOAI[k]}`, callback_data: `kt:l:${id}:${k}` }))).concat([[{ text: '⬅️ Quay lại', callback_data: `kt:b:${id}` }]]) };
  }
  if (mode === 'nhom') {
    const cs = nhomHien();
    const rows = [];
    for (let i = 0; i < cs.length; i += 2) rows.push(cs.slice(i, i + 2).map(([c, so]) => ({ text: c, callback_data: `kt:n:${id}:${so}` })));
    rows.push([{ text: '⬅️ Quay lại', callback_data: `kt:b:${id}` }]);
    return { inline_keyboard: rows };
  }
  return { inline_keyboard: [
    [{ text: '✅ Lưu vào sổ', callback_data: `kt:ok:${id}` }, { text: '❌ Bỏ', callback_data: `kt:x:${id}` }],
    [{ text: '🔁 Đổi loại', callback_data: `kt:L:${id}` }, { text: '🏷 Đổi nhóm chi phí', callback_data: `kt:N:${id}` }, { text: '🧾 Có/không hóa đơn', callback_data: `kt:h:${id}` }],
  ] };
}

async function duplicateWarn(d) {
  if (d.loai === 'hoan_ung' && d.paid_by) {
    const no = await nc.noCua(d.paid_by);
    if (d.amount > no) return `Công ty chỉ đang nợ ${e(d.paid_by)} ${money(Math.max(0, no))}, khoản này nhiều hơn.`;
  }
  // Trả lại tiền ứng thường bằng đúng số đã ứng → chỉ so với lần trả lại khác
  const near = await db('expenses').where({ amount: d.amount }).andWhere((q) => (d.loai === 'hoan_ung' ? q.where('loai', 'hoan_ung') : q.whereNot('loai', 'hoan_ung')))
    .whereBetween('spent_on', [addDays(d.spent_on, -3), addDays(d.spent_on, 3)]).first();
  if (near) return `Có thể TRÙNG: đã có khoản ${money(near.amount)} ngày ${dmy(near.spent_on)} (#${near.id}${near.note ? ` · ${near.note}` : ''}).`;
  const s = await settings.all();
  const lon = Number(s.ke_toan_chi_lon) || 5000000;
  if (!TIEN_VAO.includes(d.loai) && d.amount >= lon) return `Khoản lớn (từ ${money(lon)}) — người còn lại nên xem lại trước khi lưu.`;
  return '';
}

// ------------------------------------------------------------------ Telegram
async function reply(msg, html, extra = {}) {
  return notify.tgApi('sendMessage', {
    chat_id: msg.chat.id, text: html, parse_mode: 'HTML', disable_web_page_preview: true,
    ...(msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}),
    reply_to_message_id: msg.message_id, allow_sending_without_reply: true, ...extra,
  });
}

async function downloadPhoto(msg) {
  const ph = msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /^image\/(jpeg|png|webp)$/.test(msg.document.mime_type || '') ? msg.document : null;
  const f = ph || doc;
  if (!f) return null;
  const file = await notify.tgApi('getFile', { file_id: f.file_id });
  const r = await fetch(`https://api.telegram.org/file/bot${config.telegram.token}/${file.file_path}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Không tải được ảnh (${r.status})`);
  const data = Buffer.from(await r.arrayBuffer());
  const mime = data[0] === 0x89 ? 'image/png' : data.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : 'image/jpeg';
  return { data, mime };
}

const personName = (from) => [from && from.first_name, from && from.last_name].filter(Boolean).join(' ') || (from && from.username) || 'ai đó';

/** File XML hóa đơn thả vào nhóm → khớp sổ (không dùng AI). */
async function nhanFileXml(doc) {
  if (doc.file_size > 5e6) return 'File XML quá lớn.';
  const file = await notify.tgApi('getFile', { file_id: doc.file_id });
  const r = await fetch(`https://api.telegram.org/file/bot${config.telegram.token}/${file.file_path}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return `⚠️ Không tải được file (${r.status}).`;
  const k = await require('./hoa-don').nhanXml(Buffer.from(await r.arrayBuffer()).toString('utf8'));
  return k.boQua ? `Bỏ qua: ${k.boQua}.` : k.trung ? 'Hóa đơn này bot đã nhận rồi.' : k.khop ? '✅ Đã nhận và khớp hóa đơn.' : 'Đã nhận hóa đơn, chọn khoản ở thẻ bên trên.';
}

/** Tin thường (không phải lệnh) trong chủ đề KẾ TOÁN. */
async function onMessage(msg) {
  const text = String(msg.text || msg.caption || '').trim();
  if (msg.document && /\.xml$/i.test(msg.document.file_name || '')) return reply(msg, await nhanFileXml(msg.document));
  let image = null;
  try { image = await downloadPhoto(msg); } catch (err) { return reply(msg, `⚠️ ${e(err.message)}`); }
  if (!text && !image) return null;
  if (!process.env.ANTHROPIC_API_KEY) return reply(msg, '⚠️ Chưa cài khóa Claude (ANTHROPIC_API_KEY) nên bot chưa đọc được tin.');
  let r;
  try {
    r = await readMessage({ text, image });
  } catch (err) {
    console.error('[kế toán] AI lỗi:', err.status || '', err.message);
    require('./ai-errors').log({ kind: 'ke_toan', channel: 'telegram', model: 'ke-toan', status: err.status || null, message: err.message }).catch?.(() => {});
    return reply(msg, `⚠️ AI chưa đọc được tin này (${e(aiWhy(err))}). Gửi lại sau ít phút; vẫn lỗi thì báo trợ lý.`);
  }
  if (r.tool === 'hoi') return reply(msg, await answerQuestion(r.input.cau_hoi || text));
  if (r.tool !== 'ghi_so') return reply(msg, e(r.input.tra_loi || 'Em chưa hiểu, anh/chị nhắn lại giúp em nhé.'));
  const d = normalize({ ...r.input, chiAnh: !!image && !/c[oô]ng ty|cty|lunar/i.test(text.normalize('NFC')) }, await nc.danhSach(), await nc.dsTK());
  if (!d.amount) return reply(msg, `❓ ${e(d.thieu || 'Chưa rõ số tiền, anh/chị nhắn lại kèm số tiền nhé (VD: chi 3tr quảng cáo).')}`);
  let receiptId = null;
  if (image) [receiptId] = await db('ke_toan_chung_tu').insert({ mime: image.mime, data: image.data }).then((x) => x.map((v) => (typeof v === 'object' ? v.id : v)));
  const [id] = await db('ke_toan_nhap').insert({ data: JSON.stringify(d), receipt_id: receiptId, created_by: personName(msg.from) })
    .then((x) => x.map((v) => (typeof v === 'object' ? v.id : v)));
  return reply(msg, cardText(d, { id, warn: await duplicateWarn(d) }), { reply_markup: await nutThe(id, d) });
}

// ------------------------------------------------------------------ soát khoản cũ (/soatchi)
/** Khoản bot ghi mà chưa ai xác nhận người bỏ tiền. */
async function chuaSoat() {
  const nhap = await db('ke_toan_nhap').whereIn('status', ['luu', 'bo']).select('data', 'expense_id', 'status');
  const xong = new Set();
  for (const n of nhap) { const d = JSON.parse(n.data); if (d.sua) xong.add(d.sua); else if (d.nguon && n.expense_id) xong.add(n.expense_id); }
  return (await db('expenses').where({ source: 'telegram' }).whereIn('loai', [...nc.UNG, 'rut_tien']).orderBy('spent_on').orderBy('id')).filter((x) => !xong.has(x.id));
}

/** Khoản vừa ghi sổ → nhớ tài khoản đó của ai. Của công ty thì phải thấy số tài khoản hoặc app doanh nghiệp, kẻo app cá nhân cùng ngân hàng bị nhận nhầm. */
const hoc = (d) => {
  if (!nc.UNG.includes(d.loai)) return null;
  if (d.nguon === 'tien_rieng') return nc.hocTK(d, d.paid_by);
  return d.nguon === 'cong_ty' && (d.stk || d.nh === 'MB doanh nghiệp') ? nc.hocTK(d, 'cong_ty') : null;
};

/** Đọc lại 1 khoản cũ → nháp soát. AI chỉ đọc 1 lần, kết quả giữ trong nháp (doc). Khoản không có ảnh thì không gọi AI. */
async function docLai(x, by) {
  const cu = (await db('ke_toan_nhap').where({ status: 'cho' })).find((n) => { const d = JSON.parse(n.data); return d.sua === x.id && d.doc; });
  if (cu) return { id: cu.id, doc: JSON.parse(cu.data).doc };
  const a = x.receipt_id ? await db('ke_toan_chung_tu').where({ id: x.receipt_id }).first() : null;
  let doc = {};
  if (a) {
    const r = await readMessage({ image: { data: Buffer.from(a.data), mime: a.mime },
      text: `Đọc lại khoản đã ghi sổ (gọi ghi_so) để biết ai bỏ tiền và nhóm nào đúng. ${x.note || ''}. Bên nhận: ${x.supplier || 'không ghi'}. Số tiền ${x.amount}.` });
    if (r.tool === 'ghi_so') doc = r.input;
  }
  for (const n of await db('ke_toan_nhap').where({ status: 'cho' }).select('id', 'data')) if (JSON.parse(n.data).sua === x.id) await db('ke_toan_nhap').where({ id: n.id }).update({ status: 'cu' });
  const [id] = await db('ke_toan_nhap').insert({ data: JSON.stringify({ sua: x.id, doc }), created_by: by }).then((v) => v.map((k) => (typeof k === 'object' ? k.id : k)));
  return { id, doc };
}
/** Khoản cũ + điều AI đọc được + tài khoản đã biết → nháp. Số tiền, ngày, hóa đơn, loại khoản giữ nguyên; chỉ nhóm "Khác" mới được đổi. */
function nhapSoat(x, doc, ten, tk) {
  const nhom = x.loai === 'chi_phi' && x.category === 'Khác' && doc.loai === 'chi_phi' && doc.nhom ? doc.nhom : x.category;
  const d = normalize({ loai: x.loai, nhom, so_tien: x.amount, ngay: x.spent_on, noi_dung: x.note, nha_cung_cap: x.supplier, so_hoa_don: x.invoice_no,
    nguoi: doc.nguoi || x.paid_by, nguon: doc.nguon, chiAnh: true, ngan_hang_nguon: doc.ngan_hang_nguon, stk_nguon: doc.stk_nguon }, ten, tk);
  if (x.loai === 'rut_tien' && d.paid_by && x.supplier && nc.gon(d.paid_by) !== nc.gon(x.supplier)) Object.assign(d, { chuaRo: true, hoiLoai: true }); // người nhà trả cho người khác, không phải rút tiền → hỏi loại
  return Object.assign(d, { has_invoice: !!x.has_invoice, vat_rate: x.vat_rate, vat_amount: x.vat_amount, invoice_no: x.invoice_no, thieu: '', sua: x.id, doc,
    cu: `${LOAI[x.loai] || x.loai}${['chi_phi', 'nop_thue'].includes(x.loai) ? `, nhóm ${x.category}` : ''} · ${x.account || 'không ghi nguồn tiền'}` });
}

/** /soatchi 5 9: mở lại đúng các khoản đó để đọc và hỏi lại, quên tài khoản đã học nhầm từ chúng. */
async function moLai(ids) {
  const co = new Set((await db('expenses').where({ source: 'telegram' }).whereIn('id', ids).select('id')).map((x) => x.id));
  for (const n of await db('ke_toan_nhap').whereIn('status', ['luu', 'bo', 'cho'])) {
    const d = JSON.parse(n.data); const id = d.sua || n.expense_id; if (!co.has(id)) continue;
    if (n.status === 'luu' && nc.UNG.includes(d.loai)) await nc.quenTK({ nh: d.nh, stk: d.stk }, d.nguon === 'cong_ty' ? 'cong_ty' : d.paid_by || '');
    if (d.sua) await db('ke_toan_nhap').where({ id: n.id }).update({ status: 'cu' });
    else if (n.status === 'luu') { delete d.nguon; await db('ke_toan_nhap').where({ id: n.id }).update({ data: JSON.stringify(d) }); }
  }
  await db('expenses').whereIn('id', [...co]).whereIn('loai', nc.UNG).update({ paid_by: null });
  return co.size;
}

/**
 * Phần mềm quản lý báo người chi, nhóm mà chủ shop đã chọn ở đó → sửa sổ của bot và thôi hỏi trong nhóm.
 * Chỉ đổi loại, nhóm, người chi của khoản bot đã ghi; không thêm, không xóa, không đổi số tiền. → id các khoản đã nhận.
 */
async function nhanChon(ds) {
  const nhan = [];
  for (const c of ds) {
    const loai = ['chi_phi', 'nhap_hang', 'nop_thue', 'rut_tien'].find((v) => v === c?.loai);
    const nguon = Object.keys(NGUON).find((k) => NGUON[k] === c?.tai_khoan);
    if (!Number.isInteger(c?.id) || !loai || !nguon) continue;
    const nhom = { chi_phi: profit.EXPENSE_CATEGORIES, nop_thue: NOP_THUE }[loai];
    const category = nhom ? nhom.find((v) => v === c.nhom) : LOAI[loai];
    const ten = nguon === 'tien_rieng' ? (nc.tach(c.nguoi)[0] || '').slice(0, 40) : '';
    if (!category || (nguon === 'tien_rieng' && (!ten || nc.laLunar(ten) || loai === 'rut_tien'))) continue;
    const x = await db('expenses').where({ id: c.id, source: 'telegram' }).first();
    if (!x || ![...nc.UNG, 'rut_tien'].includes(x.loai)) continue;
    const cu = (await db('ke_toan_nhap').whereIn('status', ['luu', 'cho']).orderBy('id')).map((n) => ({ n, d: JSON.parse(n.data) })).filter(({ n, d }) => (d.sua || n.expense_id) === x.id);
    const doc = cu.map(({ d }) => d.doc).filter(Boolean).at(-1); const co = cu.map(({ d }) => d).filter((d) => d.nh || d.stk).at(-1);
    const tk = { nh: co?.nh || nc.nganHang(doc?.ngan_hang_nguon), stk: co?.stk || nc.soTK(doc?.stk_nguon) };
    const moi = { loai, category, account: NGUON[nguon], paid_by: ten || (loai === 'rut_tien' ? x.paid_by : null) };
    const roi = cu.some(({ n, d }) => n.status === 'luu' && (d.sua || d.nguon)) && Object.keys(moi).every((k) => (x[k] || '') === (moi[k] || ''));
    if (roi) { nhan.push(x.id); continue; } // đã đúng như vậy
    const d = { ...moi, ...tk, nguon, amount: x.amount, spent_on: x.spent_on, note: x.note, supplier: x.supplier, sua: x.id, ...(doc ? { doc } : {}) };
    await db.transaction(async (trx) => {
      const treo = cu.filter(({ d: v }) => v.sua).map(({ n }) => n.id); // thẻ đang hỏi hoặc lần soát trước: hết hiệu lực
      if (treo.length) await trx('ke_toan_nhap').whereIn('id', treo).update({ status: 'cu' });
      await trx('ke_toan_nhap').insert({ data: JSON.stringify(d), status: 'luu', expense_id: x.id, created_by: 'Phần mềm' });
      await trx('expenses').where({ id: x.id }).update({ ...moi, updated_at: new Date() });
    });
    const truoc = cu.filter(({ n }) => n.status === 'luu').at(-1)?.d;
    if (truoc && nc.UNG.includes(truoc.loai) && (truoc.nguon !== nguon || nc.gon(truoc.paid_by) !== nc.gon(ten))) await nc.quenTK(tk, truoc.nguon === 'cong_ty' ? 'cong_ty' : truoc.paid_by || '');
    await hoc(d); nhan.push(x.id);
  }
  if (nhan.length) console.log(`[kế toán] phần mềm quản lý chọn người chi: #${nhan.join(', #')}`);
  return nhan;
}

let dangSoat = false;
/** /soatchi: đọc lại các biên lai cũ, khoản nào biết người chi thì ghi luôn, còn lại mới hỏi từng khoản. */
async function soatTiep(msg) {
  if (dangSoat) return reply(msg, 'Bot đang đọc các biên lai, chờ em chút.');
  dangSoat = true;
  try {
    const ds = await chuaSoat(); const by = personName(msg.from); const doc = new Map();
    const cho = new Set((await db('ke_toan_nhap').where({ status: 'cho' })).map((n) => JSON.parse(n.data)).filter((d) => d.doc).map((d) => d.sua));
    const moi = ds.filter((x) => x.receipt_id && !cho.has(x.id)).length;
    if (moi) await reply(msg, `🔎 Đang đọc lại ${moi} biên lai…`);
    try { for (let i = 0; i < ds.length; i += 3) await Promise.all(ds.slice(i, i + 3).map(async (x) => doc.set(x.id, await docLai(x, by)))); }
    catch (err) { console.error('[kế toán] đọc lại khoản cũ lỗi:', err.message); return reply(msg, `⚠️ AI chưa đọc được (${e(aiWhy(err))}). Gõ lại /soatchi sau ít phút, khoản đã đọc rồi không đọc lại.`); }
    const ten = await nc.danhSach(); const xong = []; let con = ds;
    // Khoản ghi rõ tên trước, để biết tài khoản nào của ai; rồi tới khoản chỉ thấy tài khoản. Lặp tới khi không ghi thêm được.
    for (let them = true; them;) {
      them = false; const lai = [];
      for (const x of con) {
        const { id } = doc.get(x.id); const d = nhapSoat(x, doc.get(x.id).doc, ten, await nc.dsTK());
        if (canHoi(d)) { lai.push(x); continue; }
        await db.transaction(async (trx) => {
          if (!(await trx('ke_toan_nhap').where({ id, status: 'cho' }).update({ status: 'luu', expense_id: x.id, data: JSON.stringify(d) }))) return;
          await trx('expenses').where({ id: x.id }).update({ category: d.category, account: d.account, paid_by: d.paid_by, updated_at: new Date() });
        });
        await hoc(d); xong.push(d); them = true;
      }
      con = lai;
    }
    if (xong.length) {
      const dong = xong.map((d) => `• #${d.sua} ${dmy(d.spent_on).slice(0, 5)} ${money(d.amount)}: <b>${d.account === 'TK cá nhân' ? e(d.paid_by) : 'Công ty'}</b>${d.theoTK ? ` (theo TK ${e(nc.tenTK(d))})` : ''}`);
      for (let i = 0; i < dong.length; i += 30) await reply(msg, `${i ? '' : `✅ <b>Đã ghi người chi cho ${xong.length} khoản</b>\n`}${dong.slice(i, i + 30).join('\n')}`);
    }
    if (!con.length) return reply(msg, `✅ Đã soát hết các khoản.${(await settings.all()).ke_toan_sheet_url ? ' Google Sheet vẫn giữ dòng cũ, khoản nào đổi loại thì sửa tay bên đó.' : ''}\n\n${await congTyNoText()}`);
    const x = con[0]; const { id } = doc.get(x.id); const d = nhapSoat(x, doc.get(x.id).doc, ten, await nc.dsTK());
    await db('ke_toan_nhap').where({ id }).update({ data: JSON.stringify(d) });
    return reply(msg, cardText(d, { id, them: `<i>Còn ${con.length} khoản biên lai không cho biết ai chuyển.</i>` }), { reply_markup: await nutThe(id, d) });
  } finally { dangSoat = false; }
}

async function congTyNoText() {
  const ds = await nc.congTyNo();
  if (!ds.length) return 'Chưa ghi khoản nào do người nhà bỏ tiền riêng.';
  const L = [`👤 <b>Công ty còn nợ lại: ${money(ds.reduce((t, n) => t + Math.max(0, n.con), 0))}</b>`];
  for (const n of ds) {
    L.push('', `<b>${e(n.ten)}</b>: còn <b>${money(n.con)}</b> (đã bỏ ra ${money(n.ung)}, đã trả lại ${money(n.tra)})`);
    for (const x of n.ds.slice(-5).reverse()) L.push(`• ${dmy(x.spent_on).slice(0, 5)} ${x.loai === 'hoan_ung' ? '↩️ trả lại' : ''} ${money(x.amount)}${x.note ? ` · ${e(x.note.slice(0, 60))}` : ''}`);
  }
  L.push('', 'Trả xong nhắn: <code>công ty trả lại Vĩ 5tr</code>');
  return L.join('\n');
}

/** Bấm nút trên thẻ nháp. Trả về chữ hiện trên màn hình. */
async function onCallback(cb) {
  if (cb.data.startsWith('kt:hd:')) return require('./hoa-don').onCallback(cb);
  const m = /^kt:(ok|x|L|N|P|h|b|l|n|p):(\d+)(?::(\w+))?$/.exec(cb.data);
  if (!m) return 'Lệnh không hợp lệ.';
  const [, act, id, arg] = m;
  const row = await db('ke_toan_nhap').where({ id }).first();
  if (!row) return 'Không tìm thấy bản nháp.';
  const d = JSON.parse(row.data);
  const edit = (text, markup) => notify.tgApi('editMessageText', {
    chat_id: cb.message.chat.id, message_id: cb.message.message_id, text, parse_mode: 'HTML',
    ...(markup ? { reply_markup: markup } : {}),
  }).catch((err) => { if (!/not modified/i.test(err.message)) throw err; });
  if (row.status !== 'cho') return row.status === 'luu' ? `Khoản này đã ghi sổ (#${row.expense_id}).` : 'Bản nháp này đã bỏ.';
  const by = personName(cb.from);
  if (act === 'ok') {
    if (canHoi(d)) { await edit(cardText(d, { id }), await nutThe(id, d)); return d.loai === 'hoan_ung' ? 'Chọn trả lại cho ai trước đã.' : 'Chọn ai bỏ tiền trước đã.'; }
    const { thieu, nguon, chuaRo, sua, cu, nh, stk, theoTK, doc, hoiLoai, ...rec } = d;
    const eid = await db.transaction(async (trx) => {
      // Giữ chỗ trước: 2 người cùng bấm Lưu thì chỉ ghi 1 lần
      if (!(await trx('ke_toan_nhap').where({ id, status: 'cho' }).update({ status: 'luu' }))) return 0;
      let x = sua;
      if (sua) { if (!(await trx('expenses').where({ id: sua }).update({ loai: rec.loai, category: rec.category, account: rec.account, paid_by: rec.paid_by, updated_at: new Date() }))) return -1; }
      else [x] = await trx('expenses').insert({ ...rec, receipt_id: row.receipt_id, source: 'telegram', created_by: by }).then((v) => v.map((k) => (typeof k === 'object' ? k.id : k)));
      await trx('ke_toan_nhap').where({ id }).update({ expense_id: x });
      return x;
    });
    if (!eid) return 'Khoản này vừa được ghi sổ.';
    await hoc(d);
    console.log(`[kế toán] ${sua ? 'sửa' : 'ghi'} #${sua || eid} ${d.loai} ${d.amount} · ${by}`);
    const no = d.paid_by && (d.account === 'TK cá nhân' || d.loai === 'hoan_ung') ? `Công ty đang nợ ${e(d.paid_by)}: <b>${money(Math.max(0, await nc.noCua(d.paid_by)))}</b>` : '';
    await edit(cardText(d, { saved: eid, by, them: no }));
    if (sua) { soatTiep({ ...cb.message, from: cb.from }).catch((err) => console.error('[kế toán] soát tiếp lỗi:', err.message)); return eid > 0 ? 'Đã sửa.' : 'Khoản này đã bị xóa khỏi sổ.'; }
    // Ghi thêm sang Google Sheet để chủ shop đối chiếu (không chặn nút; lỗi → báo trong nhóm, gõ /dongbosheet gửi lại)
    require('./ke-toan-sheet').push(eid).then(async (r) => {
      await require('./hoa-don').sauKhiGhi(eid).catch((err) => console.error('[hóa đơn] khớp lỗi:', err.message)); // hóa đơn về trước, tiền chuyển sau
      if (r && (r.ok || r.chuaKetNoi)) return null;
      return notify.tgApi('sendMessage', { chat_id: cb.message.chat.id, text: `⚠️ Khoản #${eid} đã vào sổ nhưng CHƯA ghi sang Google Sheet: ${e((r && r.loi) || 'lỗi')}. Gõ /dongbosheet để gửi lại.`, parse_mode: 'HTML',
        ...(cb.message.message_thread_id ? { message_thread_id: cb.message.message_thread_id } : {}) });
    }).catch((err) => console.error('[kế toán] ghi Sheet lỗi:', err.message));
    return 'Đã ghi sổ.';
  }
  if (act === 'x') {
    await db('ke_toan_nhap').where({ id }).update({ status: 'bo' });
    await edit(cardText(d, { dropped: true }));
    if (d.sua) { soatTiep({ ...cb.message, from: cb.from }).catch((err) => console.error('[kế toán] soát tiếp lỗi:', err.message)); return 'Giữ nguyên.'; }
    return 'Đã bỏ.';
  }
  if (act === 'L') { await edit(cardText(d, { id }), cardKeyboard(id, 'loai')); return 'Chọn loại khoản.'; }
  if (act === 'N') { await edit(cardText(d, { id }), cardKeyboard(id, 'nhom')); return 'Chọn nhóm chi phí.'; }
  if (act === 'b') { await edit(cardText(d, { id }), await nutThe(id, d)); return ''; }
  if (act === 'P') { await edit(cardText(d, { id }), await nutThe(id, d, 'nguoi')); return 'Chọn ai bỏ tiền.'; }
  if (act === 'p') {
    const nd = { ...d, chuaRo: false, theoTK: false };
    if (arg === 'c' || arg === 'm') { if (!nc.UNG.includes(d.loai)) return 'Chọn tên người.'; nd.nguon = arg === 'c' ? 'cong_ty' : 'quy_tien_mat'; nd.account = NGUON[nd.nguon]; nd.paid_by = null; }
    else {
      const ten = (await tenNut()).find((t) => khoaTen(t) === arg);
      if (!ten) { await edit(cardText(d, { id }), await nutThe(id, d, 'nguoi')); return 'Danh sách tên vừa đổi, chọn lại giúp em.'; }
      nd.paid_by = ten;
      if (nc.UNG.includes(d.loai)) { nd.nguon = 'tien_rieng'; nd.account = NGUON.tien_rieng; }
    }
    await db('ke_toan_nhap').where({ id }).update({ data: JSON.stringify(nd) });
    if (d.sua && canHoi(d)) return onCallback({ ...cb, data: `kt:ok:${id}` }); // khoản cũ: bấm tên là lưu luôn
    await edit(cardText(nd, { id, warn: nd.sua ? '' : await duplicateWarn(nd) }), await nutThe(id, nd));
    return nd.paid_by || nd.account;
  }
  if (act === 'l' && LOAI[arg]) {
    const nd = normalize({ loai: arg, nhom: d.category, so_tien: d.amount, ngay: d.spent_on, noi_dung: d.note, nha_cung_cap: d.supplier,
      co_hoa_don: d.has_invoice, thue_suat: d.vat_rate, tien_vat: d.vat_amount, so_hoa_don: d.invoice_no, nguoi: d.paid_by, nguon: d.nguon, ngan_hang_nguon: d.nh, stk_nguon: d.stk }, await nc.danhSach(), await nc.dsTK());
    if (d.sua) Object.assign(nd, { sua: d.sua, cu: d.cu, doc: d.doc });
    await db('ke_toan_nhap').where({ id }).update({ data: JSON.stringify(nd) });
    await edit(cardText(nd, { id }), await nutThe(id, nd));
    return `Đã đổi sang ${LOAI[arg]}.`;
  }
  if (act === 'n') {
    const c = profit.EXPENSE_CATEGORIES[Number(arg)];
    if (!c) return 'Nhóm không hợp lệ.';
    // khoản đang là loại khác (rút tiền, góp vốn...) thì tính lại ai bỏ tiền
    const nd = nc.UNG.includes(d.loai) ? { ...d, loai: 'chi_phi', category: c } : { ...d, loai: 'chi_phi', category: c, ...aiChi({ nguoi: d.paid_by, nguon: d.nguon, nha_cung_cap: d.supplier, ngan_hang_nguon: d.nh, stk_nguon: d.stk }, 'chi_phi', await nc.danhSach(), await nc.dsTK()) };
    await db('ke_toan_nhap').where({ id }).update({ data: JSON.stringify(nd) });
    await edit(cardText(nd, { id }), await nutThe(id, nd));
    return `Nhóm: ${c}.`;
  }
  if (act === 'h') {
    const on = !d.has_invoice && ['chi_phi', 'nhap_hang'].includes(d.loai);
    const rate = d.vat_rate || 8;
    const nd = { ...d, has_invoice: on, vat_rate: on ? rate : null, vat_amount: on ? vatIn(d.amount, rate) : null };
    await db('ke_toan_nhap').where({ id }).update({ data: JSON.stringify(nd) });
    await edit(cardText(nd, { id }), await nutThe(id, nd));
    return on ? 'Đã đánh dấu CÓ hóa đơn.' : 'Đã đánh dấu KHÔNG hóa đơn.';
  }
  return '';
}

/** Trả lời câu hỏi số liệu bằng AI, chỉ dựa trên số đã tính sẵn. */
async function answerQuestion(question) {
  const today = todayVN();
  const [thang, thangTruoc, tuan, quy] = await Promise.all(['thang', 'thangtruoc', 'tuan', 'quy'].map(async (k) => summary(await clamp(period(k, today)))));
  const pick = (s) => ({ ky: `${s.ten} (${s.from} → ${s.to})`, doanh_thu: s.revenue, so_don: s.orders, gia_von: s.cogs, chi_phi_van_hanh: s.expenses, chi_phi_theo_nhom: s.expenseByCat, lai_tam_tinh: s.net, vat_phai_nop_tam: s.vatDue, lai_sau_vat: s.net - s.vatDue, don_thanh_anh_gift_khong_tinh: s.thanhAnh, nhap_hang: s.nhapHang, gop_von: s.gopVon, rut_tien: s.rutTien, da_nop_thue: s.nopThue, chi_khong_hoa_don: s.chiKhongHoaDon, khoan_lon_nhat: s.lonNhat.map((x) => ({ ngay: x.spent_on, loai: x.loai, nhom: x.category, so_tien: x.amount, noi_dung: x.note })) });
  const v = await vatQuarter(today);
  const c = await congNo(5);
  const no = (await nc.congTyNo()).map((n) => ({ nguoi: n.ten, da_bo_tien_rieng: n.ung, da_tra_lai: n.tra, con_no: n.con }));
  const data = { hom_nay: today, cong_ty_no_lai_nguoi_bo_tien_rieng: no, thang_nay: pick(thang), thang_truoc: pick(thangTruoc), bay_ngay_qua: pick(tuan), quy_nay: pick(quy),
    vat_quy_nay: { quy: v.ten, phai_nop: v.vatDue, da_nop: v.paid, han_nop: v.han }, cong_no: { tong: c.total, so_don: c.count, top: c.top.map((o) => ({ ma: o.code, khach: o.customer_name, con_no: o.due })) } };
  try {
    const res = await callAI({
      system: 'Bạn là trợ lý kế toán của Lunar Lucky. Trả lời câu hỏi CHỈ dựa vào dữ liệu JSON (đơn vị đồng). Tiếng Việt, ngắn gọn (≤ 8 dòng), số tiền viết dạng 1.250.000đ. Không có dữ liệu thì nói rõ là chưa có. Câu hỏi về luật/thuế chung: trả lời ngắn và khuyên xác nhận với kế toán. Không dùng markdown, không dùng ký tự < >.',
      messages: [{ role: 'user', content: `Dữ liệu: ${JSON.stringify(data)}\n\nCâu hỏi: ${question}` }],
    });
    const t = (res.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim();
    return e(t || 'Em chưa trả lời được câu này.');
  } catch (err) {
    console.error('[kế toán] AI trả lời lỗi:', err.message);
    return reportText(thang, `Báo cáo ${thang.ten}`);
  }
}

// ------------------------------------------------------------------ xuất file cho kế toán
async function exportFiles(key = 'thang') {
  const p = await clamp(period(key));
  const { buildXlsx, zip } = require('./xlsx');
  const sm = await summary(p);
  const rate = sm.vatRate;
  const start = new Date(`${p.from}T00:00:00+07:00`); const end = new Date(`${addDays(p.to, 1)}T00:00:00+07:00`);
  const paidAll = (await db('orders').where('created_at', '>=', start).andWhere('created_at', '<', end).orderBy('created_at'))
    .filter(profit.isPaid);
  const pn = await require('./phap-nhan').classify(paidAll);
  const orders = paidAll.filter((o) => pn.get(o.id) === 'lunar');
  const ordersTA = paidAll.filter((o) => pn.get(o.id) === 'thanh_anh');
  const ex = await db('expenses').whereBetween('spent_on', [p.first ? '0000-01-01' : p.from, p.to]).orderBy('spent_on').orderBy('id');
  const xlsx = buildXlsx([
    { name: 'Tổng hợp', columns: [{ header: 'Chỉ tiêu', key: 'k', width: 44 }, { header: 'Số tiền', key: 'v', width: 18, type: 'money' }],
      rows: [
        { k: `Kỳ: ${dmy(p.from)} – ${dmy(p.to)}` },
        { k: 'Doanh thu (đơn đã thu tiền)', v: sm.revenue }, { k: 'Giá vốn hàng bán', v: sm.cogs }, { k: 'Chi phí vận hành', v: sm.expenses },
        ...(sm.truocThanhLap ? [{ k: `Trong đó chi phí trước thành lập (trước ${dmy(p.from)})`, v: sm.truocThanhLap }] : []),
        { k: 'Lãi tạm tính', v: sm.net }, { k: `VAT đầu ra tạm tính (${rate}%)`, v: sm.vatOut }, { k: 'VAT đầu vào (hóa đơn đã ghi)', v: sm.vatInput },
        { k: 'VAT phải nộp tạm tính', v: sm.vatDue }, { k: 'Nhập hàng (tiền chi)', v: sm.nhapHang }, { k: 'Góp vốn', v: sm.gopVon },
        { k: 'Rút tiền (tạm ứng, chia lãi)', v: sm.rutTien }, { k: 'Trả lại tiền ứng', v: sm.hoanUng }, { k: 'Đã nộp thuế', v: sm.nopThue }, { k: 'Chi không có hóa đơn', v: sm.chiKhongHoaDon },
        { k: `Đơn ký qua Thành Anh Gift — KHÔNG thuộc công ty (${sm.thanhAnh.orders} đơn)`, v: sm.thanhAnh.revenue },
      ] },
    { name: 'Doanh thu theo đơn', columns: [
      { header: 'Ngày', key: 'd', width: 12, type: 'datetime' }, { header: 'Mã đơn', key: 'c', width: 16 }, { header: 'Khách', key: 'n', width: 24 },
      { header: 'Tiền hàng + ship', key: 'r', width: 16, type: 'money' }, { header: `VAT trong giá (${rate}%)`, key: 'v', width: 16, type: 'money' },
      { header: 'Cần xuất HĐ VAT', key: 'h', width: 12 }, { header: 'Tên công ty (HĐ)', key: 'cty', width: 28 }, { header: 'MST', key: 'mst', width: 14 },
      { header: 'Thanh toán', key: 'pm', width: 12 }],
      rows: orders.map((o) => { const r = o.subtotal - o.discount + (Number(o.adjustment) || 0) + o.shipping_fee; return { d: o.created_at, c: o.code, n: o.customer_name, r, v: vatIn(r, rate), h: o.needs_vat ? 'Có' : '', cty: o.vat_company || '', mst: o.vat_tax_code || '', pm: o.payment_method }; }) },
    { name: 'Đơn Thành Anh Gift', columns: [
      { header: 'Ngày', key: 'd', width: 12, type: 'datetime' }, { header: 'Mã đơn', key: 'c', width: 16 }, { header: 'Khách', key: 'n', width: 24 },
      { header: 'Tiền hàng + ship', key: 'r', width: 16, type: 'money' }, { header: 'Ghi chú', key: 'g', width: 40 }],
      rows: ordersTA.map((o) => ({ d: o.created_at, c: o.code, n: o.customer_name, r: o.subtotal - o.discount + (Number(o.adjustment) || 0) + o.shipping_fee, g: 'Ký hợp đồng / xuất hóa đơn qua Thành Anh Gift — không thuộc sổ công ty Lunar' })) },
    { name: 'Sổ thu chi', columns: [
      { header: 'Ngày', key: 'spent_on', width: 12, type: 'date' }, { header: 'Loại', key: 'loai', width: 12 }, { header: 'Nhóm', key: 'category', width: 26 },
      { header: 'Số tiền', key: 'amount', width: 15, type: 'money' }, { header: 'Nội dung', key: 'note', width: 36 }, { header: 'Nhà cung cấp / người', key: 'supplier', width: 24 },
      { header: 'Có HĐ VAT', key: 'hd', width: 10 }, { header: 'Thuế suất', key: 'vat_rate', width: 9 }, { header: 'Tiền VAT', key: 'vat_amount', width: 13, type: 'money' },
      { header: 'Số HĐ', key: 'invoice_no', width: 12 }, { header: 'Người bỏ tiền/nhận', key: 'paid_by', width: 22 }, { header: 'Tài khoản', key: 'account', width: 14 },
      { header: 'Ảnh chứng từ', key: 'anh', width: 16 }, { header: 'Mã sổ', key: 'id', width: 8 }],
      rows: ex.map((x) => ({ ...x, loai: LOAI[x.loai] || x.loai, hd: x.has_invoice ? 'Có' : 'Không', anh: x.receipt_id ? `chungtu_${x.id}` : '',
        note: x.spent_on < p.from ? `[Trước thành lập] ${x.note || ''}` : x.note })) },
  ]);
  const anh = ex.filter((x) => x.receipt_id);
  let zipBuf = null;
  if (anh.length) {
    const imgs = await db('ke_toan_chung_tu').whereIn('id', anh.map((x) => x.receipt_id));
    const byId = new Map(imgs.map((i) => [i.id, i]));
    zipBuf = zip(anh.filter((x) => byId.get(x.receipt_id)).map((x) => {
      const i = byId.get(x.receipt_id);
      return { name: `chungtu_${x.id}_${x.spent_on}.${i.mime.split('/')[1].replace('jpeg', 'jpg')}`, data: Buffer.from(i.data) };
    }));
  }
  return { p, sm, xlsx, zipBuf, soChungTu: anh.length };
}

async function sendDocument(chatId, threadId, buf, filename, caption) {
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  if (threadId) fd.append('message_thread_id', String(threadId));
  if (caption) { fd.append('caption', caption); fd.append('parse_mode', 'HTML'); }
  fd.append('document', new Blob([buf]), filename);
  const r = await fetch(`https://api.telegram.org/bot${config.telegram.token}/sendDocument`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || `Telegram ${r.status}`);
  return j.result;
}

// ------------------------------------------------------------------ lệnh
const HELP = [
  '📒 <b>BOT KẾ TOÁN LUNAR LUCKY</b> (chỉ quản trị viên dùng được)',
  '',
  '<b>Ghi sổ</b> — nhắn thẳng vào đây, hoặc <b>gửi ảnh hóa đơn</b>:',
  '• <code>chi 3tr quảng cáo facebook hôm qua</code>',
  '• <code>nhập 200 hộp Danisa 12tr có hóa đơn</code>',
  '• <code>Huyền góp vốn 25tr</code> · <code>Vĩ tạm ứng 2tr</code> · <code>nộp thuế VAT 5tr</code>',
  '• <code>chi 500k xăng xe, Vĩ trả</code> · <code>công ty trả lại Vĩ 5tr</code>',
  'Bot đọc tên người chuyển trong ảnh để biết ai bỏ tiền. Không thấy tên thì bot hỏi.',
  'Bot hiện thẻ kiểm tra → bấm <b>✅ Lưu vào sổ</b>. Tiền bán hàng trên web tự ghi, không cần nhắn.',
  '',
  '<b>Hỏi</b>: <code>tháng này lãi bao nhiêu?</code> · <code>quảng cáo tuần này hết bao nhiêu?</code>',
  '',
  '<b>Lệnh</b>:',
  '<code>/baocao</code> tháng này · <code>/baocao tuan</code> · <code>/baocao thangtruoc</code> · <code>/baocao quy</code> · <code>/baocao nam</code>',
  '<code>/vat</code> VAT quý này + hạn nộp · <code>/congno</code> khách còn nợ',
  '<code>/congtyno</code> công ty còn nợ lại ai · <code>/soatchi</code> đọc lại biên lai cũ, tự ghi người chi (<code>/soatchi 5 9</code>: soát lại khoản #5, #9)',
  '<code>/stk</code> tài khoản nào của ai: bot tự nhớ, biên lai không ghi tên vẫn biết người chi',
  '<code>/nguoichi Họ tên A, Họ tên B</code> đặt họ tên người hay chi',
  '<code>/xuatketoan</code> tháng này · <code>/xuatketoan quytruoc</code> → file Excel + ảnh chứng từ gửi kế toán',
  '<code>/phapnhan</code> đơn nào của Thành Anh Gift / công ty Lunar · <code>/phapnhan MÃĐƠN lunar</code> · <code>/phapnhan tu 15/12</code>',
  '<code>/dongbosheet</code> gửi lại các khoản chưa sang Google Sheet',
  '<code>/hoadon</code> khoản nào chưa có hóa đơn · <code>/hoadon 25 0000123 8</code> tự ghi hóa đơn cho khoản #25',
  '<code>/noihoadon</code> lấy mã nối email nhận hóa đơn',
  '<code>/noiphanmem</code> lấy mã để phần mềm quản lý tự nhận các khoản này',
  '',
  'Tự động: báo cáo tuần tối Chủ nhật · nhắc hạn nộp VAT trước 7 ngày và 1 ngày.',
].join('\n');

const pDay = (t) => {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(String(t || '').trim());
  if (!m) return null;
  const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : todayVN().slice(0, 4);
  const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) ? d : null;
};

/** /phapnhan · /phapnhan MÃĐƠN lunar|thanhanh|tudong · /phapnhan tu 15/12 · /phapnhan tu xoa · /phapnhan batdau 9/12 */
async function phapNhanCommand(args) {
  const pnLib = require('./phap-nhan');
  const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
  const s = await settings.all();
  if (parts[0] && /^tu$/i.test(parts[0])) {
    if (/^(xoa|xóa|0)$/i.test(parts[1] || '')) { await settings.save({ ke_toan_b2b_tu_ngay: '' }); return '✅ Đơn sỉ lại tính là <b>Thành Anh Gift</b> (chưa có ngày công ty Lunar tự ký).'; }
    const d = pDay(parts[1]);
    if (!d) return 'Sai ngày. Ví dụ: <code>/phapnhan tu 15/12</code>';
    await settings.save({ ke_toan_b2b_tu_ngay: d });
    return `✅ Đơn sỉ đặt từ <b>${dmy(d)}</b> tính là <b>Công ty Lunar</b>; đơn sỉ trước ngày đó vẫn là Thành Anh Gift.`;
  }
  if (parts[0] && /^batdau$/i.test(parts[0])) {
    const d = pDay(parts[1]);
    if (!d) return 'Sai ngày. Ví dụ: <code>/phapnhan batdau 9/12</code>';
    await settings.save({ ke_toan_tu_ngay: d });
    return `✅ Sổ kế toán công ty Lunar tính từ <b>${dmy(d)}</b>.`;
  }
  if (parts[0] && /^LN/i.test(parts[0])) {
    const o = await db('orders').where({ code: parts[0].toUpperCase() }).first();
    if (!o) return `Không tìm thấy đơn <code>${e(parts[0])}</code>.`;
    const v = { lunar: 'lunar', thanhanh: 'thanh_anh', thanh_anh: 'thanh_anh', ta: 'thanh_anh', tudong: null, auto: null }[String(parts[1] || '').toLowerCase()];
    if (v === undefined) return `Đơn <code>${e(o.code)}</code> đang tính: <b>${pnLib.TEN[await pnLib.of(o)]}</b>${o.phap_nhan ? ' (gán tay)' : ' (tự động)'}.\nĐổi: <code>/phapnhan ${e(o.code)} lunar</code> · <code>thanhanh</code> · <code>tudong</code>`;
    await db('orders').where({ id: o.id }).update({ phap_nhan: v });
    return `✅ Đơn <code>${e(o.code)}</code> → <b>${pnLib.TEN[await pnLib.of({ ...o, phap_nhan: v })]}</b>${v ? '' : ' (tự động theo quy tắc)'}.`;
  }
  // không tham số: quy tắc + đơn Thành Anh tháng này
  const p = await clamp(period('thang'));
  const start = new Date(`${p.from}T00:00:00+07:00`);
  const rows = await db('orders').where('created_at', '>=', start).whereNot('status', 'cancelled').orderBy('created_at').select('id', 'code', 'customer_name', 'total', 'created_at', 'phap_nhan');
  const pn = await pnLib.classify(rows);
  const ta = rows.filter((o) => pn.get(o.id) === 'thanh_anh');
  const min = Number(s.wholesale_min_qty) > 1 ? Number(s.wholesale_min_qty) : 10;
  const L = ['🏢 <b>Đơn thuộc pháp nhân nào</b>',
    `• Đơn sỉ (từ ${min} giỏ) ${s.ke_toan_b2b_tu_ngay ? `đặt trước <b>${dmy(s.ke_toan_b2b_tu_ngay)}</b>` : '(chưa đặt ngày chuyển)'} → <b>Thành Anh Gift</b>`,
    '• Còn lại → <b>Công ty Lunar</b> (vào sổ kế toán)',
    `• Sổ công ty tính từ: <b>${dmy(s.ke_toan_tu_ngay) || '—'}</b>`, '',
    `Đơn Thành Anh Gift ${p.ten}: <b>${ta.length}</b>`];
  for (const o of ta.slice(0, 15)) L.push(`• <code>${e(o.code)}</code> ${e(o.customer_name)} — ${money(o.total)}${o.phap_nhan ? ' (gán tay)' : ''}`);
  L.push('', 'Lệnh: <code>/phapnhan MÃĐƠN lunar</code> · <code>/phapnhan MÃĐƠN thanhanh</code> · <code>/phapnhan tu 15/12</code> (ngày công ty Lunar tự ký đơn sỉ) · <code>/phapnhan batdau 9/12</code> (ngày bắt đầu sổ)');
  return L.join('\n');
}

async function command(cmd, args, msg) {
  const a = String(args || '').toLowerCase().replace(/\s+/g, '');
  if (cmd === 'ketnoisheet') {
    const [url, key] = String(args || '').trim().split(/\s+/);
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url || '') || !key) {
      return reply(msg, 'Cú pháp: <code>/ketnoisheet LINK_ỨNG_DỤNG_WEB KHÓA</code>\nLink dạng https://script.google.com/macros/s/…/exec (Apps Script → Triển khai → Quản lý triển khai).');
    }
    const urlCu = String((await settings.all()).ke_toan_sheet_url || '').trim();
    await settings.save({ ke_toan_sheet_url: url, ke_toan_sheet_key: key });
    const r = await require('./ke-toan-sheet').ping().catch((err) => ({ ok: false, loi: err.message }));
    if (!r.ok) return reply(msg, `⚠️ Chưa kết nối được Google Sheet: ${e(r.loi || 'lỗi')}. Kiểm tra lại khóa trong mã và quyền "Bất kỳ ai".`);
    // xóa tin chứa khóa khỏi nhóm cho an toàn
    notify.tgApi('deleteMessage', { chat_id: msg.chat.id, message_id: msg.message_id }).catch(() => {});
    // Đổi sang file Sheet khác → gửi lại toàn bộ khoản bot đã ghi (Sheet tự bỏ qua dòng trùng mã)
    if (urlCu && urlCu !== url) await db('expenses').where({ source: 'telegram' }).update({ sheet_ok: false });
    const sy = { tong: 0, ok: 0, loi: '' };
    for (let vong = 0; vong < 40; vong++) {
      const k = await require('./ke-toan-sheet').syncPending();
      sy.tong += k.tong; sy.ok += k.ok;
      if (k.loi) { sy.loi = k.loi; break; }
      if (k.tong < 30) break;
    }
    const s0 = await settings.all();
    const tu = s0.ke_toan_tu_ngay && s0.ke_toan_tu_ngay > addDays(todayVN(), -30) ? s0.ke_toan_tu_ngay : addDays(todayVN(), -30);
    const ngay = []; for (let d = tu; d <= todayVN(); d = addDays(d, 1)) ngay.push(d);
    await require('./ke-toan-sheet').syncRevenue(ngay).catch(() => {});
    return reply(msg, `✅ Đã kết nối Google Sheet${r.ten ? ` "${e(r.ten)}"` : ''}. Từ giờ mỗi khoản bấm ✅ Lưu sẽ ghi thêm vào Sheet (kèm link ảnh hóa đơn); 23h mỗi tối tự ghi <b>doanh thu bán hàng</b> trong ngày.${sy.tong ? `\nĐã gửi ${sy.ok}/${sy.tong} khoản ghi trước đó${sy.loi ? ` (dừng vì: ${e(sy.loi)})` : ''}.` : ''}`);
  }
  if (cmd === 'dongbosheet') {
    const sh = require('./ke-toan-sheet');
    const dt = await sh.syncRevenue([...Array(7).keys()].map((i) => addDays(todayVN(), -i)).reverse());
    if (dt.loi) return reply(msg, `⚠️ Chưa ghi được doanh thu sang Google Sheet: ${e(dt.loi)}`);
    const cn = await sh.syncDebts(true).catch((err) => ({ ok: false, loi: err.message }));
    if (!cn.ok) return reply(msg, `⚠️ Chưa cập nhật được trang Công nợ khách: ${e(cn.loi || 'lỗi')}${/congNo|Không thấy/.test(String(cn.loi)) ? '' : ' (mã trên Google Sheet có thể là bản cũ — cần cập nhật)'}`);
    const sy = await sh.syncPending();
    const hd = await require('./hoa-don').dayLenSheet().catch((err) => ({ ok: false, loi: err.message }));
    if (!hd.ok) return reply(msg, `⚠️ Chưa ghi được hóa đơn sang Google Sheet: ${e(hd.loi)}`);
    if (!sy.tong) return reply(msg, '✅ Mọi khoản đã có trên Google Sheet (doanh thu 7 ngày gần nhất đã cập nhật).');
    return reply(msg, sy.loi ? `⚠️ Gửi được ${sy.ok}/${sy.tong} khoản, dừng vì: ${e(sy.loi)}` : `✅ Đã gửi ${sy.ok}/${sy.tong} khoản sang Google Sheet.`);
  }
  if (cmd === 'noiphanmem') {
    // Mã xem được số tiền công ty → chỉ cấp trong nhóm tài chính riêng, không cấp ở nhóm đơn hàng có nhân viên
    if (String((await settings.all()).telegram_ketoan_chat_id || '') !== String(msg.chat.id)) return reply(msg, 'Lệnh này chỉ dùng trong nhóm tài chính riêng.');
    if (a === 'tat' || a === 'tắt') { await settings.save({ ke_toan_phan_mem: '' }); return reply(msg, '✅ Đã ngắt. Phần mềm quản lý không lấy được chi phí từ bot nữa.'); }
    const ma = `chi-${require('crypto').randomBytes(16).toString('hex')}`;
    await settings.save({ ke_toan_phan_mem: require('../routes/cong-chi-phi').bam(ma) });
    return reply(msg, `🔑 Mã nối phần mềm quản lý (bấm vào để chép):\n<code>${ma}</code>\n\nMở phần mềm → <b>Cài đặt</b> → <b>Chi phí từ bot Telegram</b> → dán vào. Dán xong thì xóa tin này.\nGõ lại lệnh là mã cũ hết dùng được. Ngắt hẳn: <code>/noiphanmem tat</code>`);
  }
  if (cmd === 'hoadon') return reply(msg, await require('./hoa-don').lenh(args));
  if (cmd === 'noihoadon') {
    if (String((await settings.all()).telegram_ketoan_chat_id || '') !== String(msg.chat.id)) return reply(msg, 'Lệnh này chỉ dùng trong nhóm tài chính riêng.');
    if (a === 'tat' || a === 'tắt') { await settings.save({ ke_toan_hoa_don_key: '' }); return reply(msg, '✅ Đã ngắt email nhận hóa đơn.'); }
    const ma = `hd-${require('crypto').randomBytes(16).toString('hex')}`;
    await settings.save({ ke_toan_hoa_don_key: require('../routes/cong-chi-phi').bam(ma) });
    return reply(msg, `🔑 Mã nối email nhận hóa đơn (bấm vào để chép):\n<code>${ma}</code>\n\nDán vào dòng <b>MA_NOI</b> trong mã Apps Script của email. Dán xong thì xóa tin này.\nGõ lại lệnh là mã cũ hết dùng được. Ngắt hẳn: <code>/noihoadon tat</code>`);
  }
  if (cmd === 'congtyno') return reply(msg, await congTyNoText());
  if (cmd === 'soatchi') { if (!process.env.ANTHROPIC_API_KEY) return reply(msg, '⚠️ Chưa cài khóa Claude nên bot chưa đọc lại được ảnh.'); const ids = (String(args || '').match(/\d+/g) || []).map(Number).slice(0, 30); if (ids.length && !(await moLai(ids))) return reply(msg, 'Không thấy khoản nào có số này.'); soatTiep(msg).catch((err) => console.error('[kế toán] soát lỗi:', err.message)); return null; }
  if (cmd === 'stk') {
    const a = String(args || '').trim(); const tk = await nc.dsTK();
    const xoa = /^x[oó]a\s+(\d+)$/i.exec(a);
    if (xoa) { if (!tk[xoa[1] - 1]) return reply(msg, 'Không có số thứ tự này.'); tk.splice(xoa[1] - 1, 1); await settings.save({ ke_toan_stk: JSON.stringify(tk) }); }
    else if (a) {
      const m = /^(\D*?)\s*(\d[\d .]{3,}\d)?\s*=\s*(.{2,40})$/.exec(a);
      const nh = m && nc.nganHang(m[1]); const stk = m && nc.soTK(m[2]);
      if (!m || (!nh && !stk)) return reply(msg, 'Ví dụ: <code>/stk VPBank 0123456789 = Nguyễn Văn A</code>. Của công ty thì ghi <code>= công ty</code>.');
      await nc.hocTK({ nh, stk }, /^(cong ty|cty)$/.test(nc.gon(m[3])) || nc.laLunar(m[3]) ? 'cong_ty' : nc.chuan(m[3], await nc.danhSach()));
    }
    const ds = await nc.dsTK();
    return reply(msg, `${ds.length ? `🏧 <b>Tài khoản đã biết</b>\n${ds.map((x, i) => `${i + 1}. ${e(nc.tenTK(x))}: <b>${x.ten === 'cong_ty' ? 'Công ty' : e(x.ten)}</b>`).join('\n')}` : 'Chưa biết tài khoản nào.'}\n\nThêm: <code>/stk VPBank 0123456789 = Nguyễn Văn A</code>\nXóa: <code>/stk xóa 1</code>`);
  }
  if (cmd === 'nguoichi') {
    const moi = nc.tach(args);
    if (moi.length > 8 || moi.some((x) => x.length < 2 || x.length > 40)) return reply(msg, 'Mỗi tên từ 2 đến 40 chữ, nhiều nhất 8 người. Ví dụ: <code>/nguoichi Nguyễn Văn A, Trần Thị B</code>');
    if (moi.length) await settings.save({ ke_toan_nguoi: moi.join(', ') });
    const ds = await nc.danhSach();
    return reply(msg, ds.length ? `👤 Người hay chi: ${ds.map((x) => `<b>${e(x)}</b>`).join(', ')}.\nĐổi: gõ lại cả danh sách, VD <code>/nguoichi Nguyễn Văn A, Trần Thị B</code>` : 'Chưa đặt tên ai. Gõ: <code>/nguoichi Nguyễn Văn A, Trần Thị B</code>');
  }
  if (cmd === 'phapnhan') return reply(msg, await phapNhanCommand(args));
  if (cmd === 'ketoan') return reply(msg, HELP);
  if (cmd === 'baocao') {
    const key = ['tuan', 'thang', 'thangtruoc', 'quy', 'quytruoc', 'nam'].includes(a) ? a : 'thang';
    const p = await clamp(period(key));
    return reply(msg, reportText(await summary(p)));
  }
  if (cmd === 'vat') return reply(msg, await vatText());
  if (cmd === 'congno') return reply(msg, await congNoText());
  if (cmd === 'xuatketoan') {
    const key = ['thang', 'thangtruoc', 'quy', 'quytruoc', 'nam'].includes(a) ? a : 'thang';
    const f = await exportFiles(key);
    const tag = `${f.p.from}_${f.p.to}`;
    await sendDocument(msg.chat.id, msg.message_thread_id, f.xlsx, `LunarLucky_KeToan_${tag}.xlsx`,
      `📎 Sổ kế toán ${e(f.p.ten)} (${dmy(f.p.from)} – ${dmy(f.p.to)}): tổng hợp, doanh thu theo đơn, sổ thu chi.`);
    if (f.zipBuf) await sendDocument(msg.chat.id, msg.message_thread_id, f.zipBuf, `LunarLucky_ChungTu_${tag}.zip`, `🧾 ${f.soChungTu} ảnh chứng từ (tên file khớp cột "Ảnh chứng từ").`);
    return null;
  }
  return null;
}

// ------------------------------------------------------------------ tự động
async function tick() {
  const s = await settings.all();
  if ((!s.telegram_ketoan_thread && !s.telegram_ketoan_chat_id) || String(s.ke_toan_bao_cao) === '0') return;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const today = todayVN();
  const dow = new Date(`${today}T12:00:00+07:00`).getUTCDay(); // 0 = Chủ nhật
  if (dow === 0 && hour >= 20 && s.ke_toan_tuan_last !== today) {
    await settings.save({ ke_toan_tuan_last: today });
    const p = await clamp(period('tuan', today));
    await notify.telegram(`${reportText(await summary(p), 'Báo cáo tuần')}\n\n${await congNoText()}`, null, { topic: 'ketoan' });
  }
  await require('./hoa-don').dayLenSheet().catch((err) => console.error('[hóa đơn] ghi Sheet lỗi:', err.message)); // gửi lại phần còn sót
  // Mỗi lượt (30 phút): cập nhật trang "Công nợ khách" của Sheet nếu danh sách đơn chưa thu đủ thay đổi
  if (s.ke_toan_sheet_url) await require('./ke-toan-sheet').syncDebts().catch((err) => console.error('[kế toán] công nợ Sheet lỗi:', err.message));
  // 23h: ghi doanh thu bán hàng 4 ngày gần nhất sang Google Sheet (cập nhật cả đơn trả tiền muộn)
  if (hour >= 23 && s.ke_toan_sheet_url && s.ke_toan_dt_last !== today) {
    await settings.save({ ke_toan_dt_last: today });
    const r = await require('./ke-toan-sheet').syncRevenue([3, 2, 1, 0].map((i) => addDays(today, -i)));
    if (r.loi) await notify.telegram(`⚠️ Chưa ghi được doanh thu sang Google Sheet: ${e(r.loi)}. Gõ /dongbosheet để thử lại.`, null, { topic: 'ketoan' });
  }
  if (hour >= 9) {
    const q = quarterOf(addDays(quarterOf(today).from, -1)); // quý vừa kết thúc
    for (const before of [7, 1]) {
      const key = `${q.ten}:${before}`;
      if (today === addDays(q.han, -before) && s.ke_toan_vat_last !== key) {
        await settings.save({ ke_toan_vat_last: key });
        await notify.telegram(`⏰ <b>Còn ${before} ngày đến hạn nộp VAT ${q.ten}</b>\n\n${await vatText(q.to)}`, null, { topic: 'ketoan' });
      }
    }
  }
}

module.exports = {
  congTyNoText, chuaSoat, nhanChon, LOAI, HELP, onMessage, onCallback, command, tick, summary, period, clamp, quarterOf, vatQuarter, reportText, vatText, congNo, normalize,
  exportFiles, readMessage, answerQuestion, _setClient: (c) => { client = c; }, _getClient: () => client,
};
