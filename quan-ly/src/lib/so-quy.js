/**
 * Sổ quỹ (23/12/2026): gom tiền vào/ra từ sổ sẵn có, không lưu trùng.
 *   Thu = thu_tien + tiền đơn đã nhận mà không có dòng thu_tien (tiền web đã nhận) + thu khác, góp vốn
 *   Chi = expenses (chi phí, trả nhà cung cấp, thuế, rút tiền) + tiền trả lại khách khi trả hàng
 * Đơn đã hoàn tiền: tiền thu giữ nguyên ngày cũ, tiền trả lại tính vào ngày hoàn (hoan_luc). Đơn hoàn từ trước khi có ngày hoàn: thu rồi trả = 0 nên bỏ qua.
 * Khoản bot Telegram ghi (web_id) có 2 loại chỉ hiện chứ không cộng vào quỹ (ngoai): nhập hàng (tiền hàng tính theo phiếu nhập và lần trả nhà cung cấp ở đây)
 * và chi bằng tiền riêng. Hàng cũ vào kho bằng cách đếm thì không có phiếu nhập: đánh dấu đã đếm (nhap_da_dem) là khoản đó tính vào quỹ như thường. Tiền riêng thì công ty nợ lại người đó (nguoi_ung), trả lại bằng khoản hoan_ung: trừ quỹ, không phải chi phí mới.
 */
const db = require('../db');
const tt = require('./thu-tien');
const settings = require('./settings');
const { todayVN, toDate, money, ymd } = require('./format');
const { ngayVN } = require('./ncc');
const nc = require('./nguoi-chi');
const tb = require('./thong-bao');
const khoaSo = require('./khoa-so');

const THU = { thu_khac: 'Thu khác', gop_von: 'Góp vốn' };
const CHI = { chi_phi: 'Chi phí', nhap_hang: 'Chi tiền trả NCC', nop_thue: 'Nộp thuế', rut_tien: 'Rút tiền', hoan_ung: 'Trả lại tiền ứng' };
const TEN_QUY = { cash: 'Tiền mặt', bank: 'Ngân hàng', rieng: 'Tiền riêng, không trừ quỹ' };
const daDem = async () => new Set(((await settings.all()).nhap_da_dem || '').split(',').filter(Boolean).map(Number));
const choPhieu = (x, dem) => !!x.web_id && x.loai === 'nhap_hang' && !dem.has(Number(x.web_id)); // hàng chưa vào kho: còn chờ phiếu nhập
const ngoai = (x, dem) => x.method === 'rieng' || choPhieu(x, dem);
/** co: hàng của các khoản này đã đếm vào kho; false: bỏ dấu, lại chờ phiếu nhập. */
async function datDaDem(ids, co) {
  const bot = db('expenses').whereNotNull('web_id').where({ loai: 'nhap_hang' }); const cac = await bot.clone().whereIn('id', ids.filter((n) => Number.isInteger(n) && n > 0)).select('web_id', 'spent_on'); const chon = cac.map((x) => x.web_id); if (!chon.length) return { error: 'Không tìm thấy khoản này.' };
  const k = await khoaSo.chan(db, ...cac.map((x) => x.spent_on)); if (k) return { error: k };
  const s = await daDem(); for (const w of chon) if (co) s.add(Number(w)); else s.delete(Number(w));
  const con = new Set((await bot.clone().pluck('web_id')).map(Number)); await settings.save({ nhap_da_dem: [...s].filter((w) => con.has(w)).join(',') }); return { n: chon.length };
}
const tenQuy = (x) => (x.ngoai && x.quy !== 'rieng' ? 'Chưa tính vào quỹ' : TEN_QUY[x.quy]);
const CAN_NGUOI = ['chi_phi', 'nop_thue', 'nhap_hang']; // khoản phải biết ai bỏ tiền
const doiDuoc = (x) => !THU[x.loai] && x.loai !== 'hoan_ung' && !x.ncc_id; // trả nhà cung cấp: người bỏ tiền ghi ở khoản của bot, ghi 2 nơi là nợ 2 lần
/** Chữ ở cột Người chi. '?' = chưa rõ. */
const nguoiChi = (x) => (THU[x.loai] ? '' : x.loai === 'hoan_ung' || !CAN_NGUOI.includes(x.loai) ? 'Công ty' : x.ncc_id ? x.method === 'rieng' ? 'Tiền riêng' : 'Công ty' : x.method === 'rieng' ? x.nguoi_ung && x.nguoi_ung !== 'Chưa rõ tên' ? x.nguoi_ung : '?' : x.ro_nguoi ? 'Công ty' : '?');
/** Ô chọn người chi: 'bank' | 'cash' | 'ten:Họ tên' | 'moi' (kèm tên mới) → { method, nguoi_ung } */
async function docAi(ai, moi) {
  if (ai === 'bank' || ai === 'cash') return { method: ai, nguoi_ung: null };
  const ten = await nc.them(ai === 'moi' ? moi : String(ai || '').startsWith('ten:') ? ai.slice(4) : '');
  return ten ? { method: 'rieng', nguoi_ung: ten } : { error: ai === 'moi' ? 'Ghi tên người chi.' : 'Chọn người chi.' };
}
const so6 = (n) => String(n).padStart(6, '0');

async function tatCa() {
  const [orders, thu, tra, chi, dem] = await Promise.all([
    db('orders').select('id', 'code', 'customer_name', 'total', 'status', 'payment_status', 'payment_method', 'deposit_amount', 'paid_at', 'deposit_paid_at', 'created_at', 'hoan_luc', 'hoan_tien'),
    db('thu_tien'), db('tra_hang').where({ da_huy: false }), db('expenses'), daDem(),
  ]);
  const gom = (ds) => { const m = new Map(); for (const x of ds) m.set(x.order_id, [...(m.get(x.order_id) || []), x]); return m; };
  const thuCua = gom(thu); const traCua = gom(tra);
  const out = [];
  for (const o of orders) {
    const hoan = o.payment_status === 'refunded' ? Number(o.hoan_tien) || 0 : 0; if (o.payment_status === 'refunded' && !hoan) continue; const dau = out.length;
    const ds = thuCua.get(o.id) || []; const ph = traCua.get(o.id) || [];
    const chung = { nguoi: o.customer_name, href: `/don-hang/${o.id}` };
    for (const t of ds) out.push({ ...chung, ma: `TT${so6(t.id)}`, ngay: t.paid_on, loai: 'Thu tiền khách trả', tien: Number(t.amount), quy: t.method === 'cash' ? 'cash' : 'bank', note: t.note, luc: t.created_at });
    for (const p of ph) if (p.hoan) out.push({ nguoi: o.customer_name, href: `/tra-hang/${p.id}`, ma: p.ma, ngay: p.ngay, loai: 'Trả lại tiền khách', tien: -Number(p.hoan), quy: p.method === 'cash' ? 'cash' : 'bank', note: p.note, luc: p.created_at });
    let khac = (hoan || tt.daThu(o)) + ph.reduce((t, p) => t + Number(p.hoan), 0) - ds.reduce((t, x) => t + Number(x.amount), 0);
    // Tiền cọc và phần còn lại về hai ngày khác nhau
    const coc = khac > 0 && !ds.length && o.payment_status === 'paid' && o.deposit_paid_at ? Math.min(khac, Number(o.deposit_amount) || 0) : 0;
    if (coc) { out.push({ ...chung, ma: o.code, ngay: ngayVN(o.deposit_paid_at), loai: 'Thu tiền khách trả', tien: coc, quy: 'bank', note: 'Đặt cọc', luc: o.deposit_paid_at }); khac -= coc; }
    if (khac) {
      const luc = (ds.length && o.deposit_paid_at) || o.paid_at || o.deposit_paid_at || o.created_at; // đã có lần thu ở đây thì phần này là tiền cọc từ trước, paid_at là ngày trả nốt
      out.push({ ...chung, ma: o.code, ngay: ngayVN(luc), loai: khac > 0 ? 'Thu tiền khách trả' : 'Sửa số đã thu của đơn', tien: khac,
        quy: khac > 0 && o.payment_method === 'cod' && o.payment_status === 'paid' ? 'cash' : 'bank', note: null, luc });
    }
    if (hoan) for (const q of ['cash', 'bank']) { const t = out.slice(dau).filter((x) => x.quy === q).reduce((s, x) => s + x.tien, 0); if (t) out.push({ ...chung, ma: o.code, ngay: ngayVN(o.hoan_luc), loai: 'Trả lại tiền khách', tien: -t, quy: q, note: 'Hủy đơn', luc: o.hoan_luc }); }
  }
  for (const x of chi) {
    const { loai } = x; const vao = !!THU[loai];
    out.push({ ma: `${vao ? 'PT' : 'PC'}${so6(x.id)}`, ngay: x.spent_on, loai: loai === 'chi_phi' || loai === 'nop_thue' ? x.category : x.web_id && loai === 'nhap_hang' ? 'Nhập hàng' : THU[loai] || CHI[loai] || x.category, nguoi: x.nguoi || '', tien: (vao ? 1 : -1) * Number(x.amount), quy: x.method, note: x.note, luc: x.created_at, href: `/so-quy/${x.id}`, bot: !!x.web_id, id: x.id, chi: nguoiChi(x), doi: doiDuoc(x), nhom: ['chi_phi', 'nop_thue'].includes(loai) ? `${loai}|${x.category}` : loai, ngoai: ngoai(x, dem), ung: x.nguoi_ung, nhap: choPhieu(x, dem) });
  }
  return out;
}

/** quy: '' (tổng) | cash | bank. Số dư khai ban đầu tính từ đầu ngày quy_tu_ngay; khoản trước ngày đó không vào sổ. */
async function soQuy({ from, to, quy = '' }) {
  const s = await settings.all();
  const moc = /^\d{4}-\d{2}-\d{2}$/.test(s.quy_tu_ngay || '') ? s.quy_tu_ngay : '';
  const dauCash = moc ? Number(s.quy_dau_tien_mat) || 0 : 0; const dauBank = moc ? Number(s.quy_dau_ngan_hang) || 0 : 0;
  const all = (await tatCa()).filter((x) => x.ngay >= moc && x.ngay <= to && (!quy || x.quy === quy));
  const rows = all.filter((x) => x.ngay >= from).map((x) => ({ ...x, luc: Number(toDate(x.luc)) || 0 })).sort((a, b) => b.ngay.localeCompare(a.ngay) || b.luc - a.luc || b.ma.localeCompare(a.ma));
  const cong = (ds) => ds.reduce((t, x) => t + (x.ngoai ? 0 : x.tien), 0);
  // Kỳ xem kết thúc trước ngày khai số dư → chưa có số dư
  const khai = !moc || moc <= to ? (quy === 'bank' ? 0 : dauCash) + (quy === 'cash' ? 0 : dauBank) : 0;
  const dau = khai + cong(all.filter((x) => x.ngay < from));
  const thu = cong(rows.filter((x) => x.tien > 0)); const chi = cong(rows.filter((x) => x.tien < 0));
  return { rows, dau, thu, chi, ton: dau + thu + chi, moc, dauCash, dauBank };
}

/** Kiểm các ô của phiếu thu/chi tay → { cot } để ghi vào bảng, hoặc { error }. */
async function kiemPhieu({ loai, category, amount, ngay, method, nguoi, note, ai, moi }) {
  if (!THU[loai] && !(CHI[loai] && !['nhap_hang', 'hoan_ung'].includes(loai))) return { error: 'Chọn loại thu chi.' };
  if (!Number.isInteger(amount) || amount <= 0 || amount > 2000000000) return { error: 'Ghi số tiền.' };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(ngay || '')) ? ngay : todayVN();
  if (day > todayVN()) return { error: 'Ngày không được ở tương lai.' };
  const k = await khoaSo.chan(db, day); if (k) return { error: k };
  const a = ai && !THU[loai] ? await docAi(ai, moi) : { method: method === 'cash' ? 'cash' : 'bank', nguoi_ung: null }; if (a.error) return a;
  if (a.method === 'rieng' && loai === 'rut_tien') return { error: 'Rút tiền là tiền của công ty, chọn người chi là Công ty.' };
  return { cot: { ...a, spent_on: day, loai, category: String(category || THU[loai] || CHI[loai]).slice(0, 60), amount, nguoi: String(nguoi || '').trim().slice(0, 120) || null, note: String(note || '').trim().slice(0, 300) || null } };
}

/** Lập phiếu thu/chi tay. */
async function lap(d, by) {
  const k = await kiemPhieu(d); if (k.error) return k; const { loai, category, note } = d; const { amount } = k.cot;
  const [x] = await db('expenses').insert({ ...k.cot, created_by: String(by || '').slice(0, 80) || null });
  const id = typeof x === 'object' ? x.id : x; const muc = String(category || THU[loai] || CHI[loai]); await tb.ghi('quy', { ten: `${THU[loai] ? 'Thu' : 'Chi'} tiền: ${muc}`, chu: [tb.so(amount), String(note || '').trim()].filter(Boolean).join(' · '), href: `/so-quy/${id}`, by });
  return { id, ma: `${THU[loai] ? 'PT' : 'PC'}${so6(id)}` };
}

/** Phiếu lập tay sửa được cả phiếu. Khoản bot ghi, trả nhà cung cấp, trả tiền ứng thì không: sửa ở đây là lệch nợ. */
const suaDuoc = (x) => !x.web_id && !x.ncc_id && (!!THU[x.loai] || ['chi_phi', 'nop_thue', 'rut_tien'].includes(x.loai));
async function sua(id, d, by) {
  const x = await db('expenses').where({ id }).first(); if (!x || !suaDuoc(x)) return { error: 'Phiếu này không sửa ở đây được.' };
  const khoa = await khoaSo.chan(db, x.spent_on); if (khoa) return { error: khoa };
  if (!!THU[d.loai] !== !!THU[x.loai]) return { error: 'Chọn loại thu chi.' };
  const k = await kiemPhieu(d); if (k.error) return k; const ma = `${THU[x.loai] ? 'PT' : 'PC'}${so6(id)}`;
  await db('expenses').where({ id }).update({ ...k.cot, ro_nguoi: true });
  if (Number(x.amount) !== k.cot.amount) await tb.ghi('quy', { ten: `Sửa phiếu ${ma}`, chu: `${tb.so(Number(x.amount))} thành ${tb.so(k.cot.amount)}`, href: `/so-quy/${id}`, by });
  return { ma };
}

/** Xóa 1 phiếu, giữ bản chép trong Lịch sử thao tác để lấy lại được. */
const xoa = (id, by) => db.transaction(async (trx) => {
  const x = await trx('expenses').where({ id }).first(); if (!x) return { error: 'Không tìm thấy phiếu.' }; const khoa = await khoaSo.chan(trx, x.spent_on); if (khoa) return { error: khoa };
  if (!(await trx('expenses').where({ id }).del())) return { error: 'Không tìm thấy phiếu.' }; const ma = `${THU[x.loai] ? 'PT' : 'PC'}${so6(id)}`;
  await require('./nhat-ky').xoa(trx, { loai: 'expenses', ten: `${ma}, ${x.category}`, viec: `Xóa phiếu ${money(x.amount)} ngày ${ymd(x.spent_on)}${x.note ? ` (${x.note})` : ''}`, cu: { expenses: [x] }, by });
  return { ma, amount: Number(x.amount) };
});
/** Số dư ban đầu. Đã khóa sổ thì không đổi, vì mọi tháng sau đó tính từ số này. */
async function datSoDu({ ngay, cash, bank }) {
  const s = await settings.all(); const khoa = await khoaSo.chan(db, s.quy_tu_ngay || '2000-01-01', ngay); if (khoa) return { error: khoa };
  await settings.save({ quy_tu_ngay: ngay, quy_dau_tien_mat: cash, quy_dau_ngan_hang: bank }); return {};
}

/** Chọn người chi và loại cho 1 phiếu chi. Từ đó lần lấy sau của bot không đè lên. nhom: ô loại chi đã kiểm ở route, null = giữ nguyên. */
async function datNguoi(id, { ai, moi, nhom }) {
  const x = await db('expenses').where({ id }).first(); if (!x || !doiDuoc(x)) return { error: 'Không tìm thấy phiếu chi.' };
  const khoa = await khoaSo.chan(db, x.spent_on); if (khoa) return { error: khoa };
  const [loai, category] = nhom || [x.loai, x.category];
  if (loai === 'nhap_hang' && !x.web_id) return { error: 'Trả tiền nhập hàng thì ghi ở Nhà cung cấp.' };
  if (loai === 'rut_tien' && !['bank', 'cash'].includes(ai)) return { error: 'Rút tiền là tiền của công ty, chọn người chi là Công ty.' };
  const a = await docAi(ai, moi); if (a.error) return a;
  await db('expenses').where({ id }).update({ loai, category, ...a, ro_nguoi: true, sua_tay: true });
  return { ma: `PC${so6(id)}`, ten: a.nguoi_ung || 'Công ty' };
}

/** Công ty trả lại tiền cho người đã bỏ tiền riêng. */
async function traUng({ ten, amount, ngay, method, note }, by) {
  const n = (await noUng()).find((x) => x.ten === ten); if (!n) return { error: 'Không tìm thấy người này.' };
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Ghi số tiền.' };
  if (amount > n.con) return { error: `Công ty chỉ còn nợ ${n.ten} ${money(Math.max(0, n.con))}.` };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(ngay || '')) ? ngay : todayVN(); if (day > todayVN()) return { error: 'Ngày không được ở tương lai.' };
  const khoa = await khoaSo.chan(db, day); if (khoa) return { error: khoa };
  await db('expenses').insert({ spent_on: day, loai: 'hoan_ung', category: CHI.hoan_ung, amount, nguoi: ten, nguoi_ung: ten, method: method === 'cash' ? 'cash' : 'bank', note: String(note || '').trim().slice(0, 300) || null, created_by: String(by || '').slice(0, 80) || null });
  await tb.ghi('quy', { ten: `Trả lại tiền ứng: ${ten}`, chu: `${tb.so(amount)}, ${n.con > amount ? `còn nợ ${tb.so(n.con - amount)}` : 'hết nợ'}`, href: '/so-quy/tien-ung', by });
  return { ten, con: n.con - amount };
}

/** Công ty còn nợ lại từng người đã bỏ tiền riêng: [{ ten, ung, tra, con, ds }], nợ nhiều đứng trước. */
async function noUng() {
  const m = new Map();
  for (const x of await db('expenses').whereNotNull('nguoi_ung').orderBy('spent_on', 'desc').orderBy('id', 'desc')) {
    const n = m.get(x.nguoi_ung) || { ten: x.nguoi_ung, ung: 0, tra: 0, con: 0, ds: [] };
    n[x.loai === 'hoan_ung' ? 'tra' : 'ung'] += Number(x.amount); n.con = n.ung - n.tra; n.ds.push(x); m.set(x.nguoi_ung, n);
  }
  return [...m.values()].sort((a, b) => b.con - a.con);
}

module.exports = { suaDuoc, sua, xoa, datSoDu, noUng, datNguoi, traUng, nguoiChi, doiDuoc, THU, CHI, tatCa, soQuy, lap, so6, tenQuy, ngoai, daDem, datDaDem };
