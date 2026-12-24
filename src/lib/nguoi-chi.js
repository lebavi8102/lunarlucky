/**
 * Ai bỏ tiền ra (24/12/2026): nhận tên người chuyển trên chứng từ và cộng xem công ty còn nợ lại ai bao nhiêu.
 *  - Khoản chi có account = 'TK cá nhân' → paid_by là người bỏ tiền riêng, công ty nợ lại.
 *  - loai = 'hoan_ung' → công ty trả lại, paid_by là người nhận.
 *  - Biên lai không ghi tên thì nhận theo tài khoản: số tài khoản nguồn, hoặc app ngân hàng nếu app đó chỉ 1 người dùng.
 * Danh sách tên do chủ shop đặt bằng /nguoichi (cài đặt ke_toan_nguoi), không ghi tên thật vào code.
 */
const db = require('../db');
const settings = require('./settings');

const UNG = ['chi_phi', 'nhap_hang', 'nop_thue']; // loại khoản có thể do người nhà bỏ tiền riêng
const gon = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const laLunar = (s) => /\blunar\b/.test(gon(s));
/** Tên in hoa trên sao kê (LE VAN A) → Le Van A. */
const vietTen = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()) : t; };

/** Tên đọc được → tên đầy đủ trong danh sách. "Vĩ" khớp người duy nhất có tên cuối là Vĩ; họ tên khác thì để nguyên, không đoán. */
function chuan(ten, ds = []) {
  const k = gon(ten);
  if (!k) return '';
  const dung = ds.find((d) => gon(d) === k);
  if (dung) return dung;
  const duoi = ds.filter((d) => ` ${gon(d)}`.endsWith(` ${k}`));
  return duoi.length === 1 ? duoi[0] : vietTen(ten);
}
const tach = (s) => [...new Map(String(s || '').split(/[,;\n]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => gon(x)).map((x) => [gon(x), x])).values()];
const tenDat = async () => tach((await settings.all()).ke_toan_nguoi);
/** Tên đầy đủ để gộp các cách viết ("Mẫu", "LE THI MAU"...). Chưa đặt /nguoichi thì lấy họ tên đã có trong sổ, ưu tiên bản có dấu. */
async function danhSach() {
  const dat = await tenDat(); if (dat.length) return dat;
  const m = new Map();
  for (const x of await db('expenses').whereNotNull('paid_by').orderBy('id').select('paid_by')) for (const t of tach(x.paid_by)) {
    const k = gon(t); if (k.includes(' ') && (!m.has(k) || (m.get(k).toLowerCase() === k && t.toLowerCase() !== k))) m.set(k, t);
  }
  return [...m.values()];
}

/** Công ty còn nợ từng người: [{ ten, ung, tra, con, ds }], nợ nhiều đứng trước. */
async function congTyNo() {
  const ds = await danhSach();
  const rows = await db('expenses').where({ source: 'telegram' })
    .andWhere((q) => q.where('loai', 'hoan_ung').orWhere((w) => w.where('account', 'TK cá nhân').whereIn('loai', UNG))).orderBy('spent_on').orderBy('id');
  const m = new Map();
  for (const x of rows) {
    const ten = chuan(x.paid_by, ds) || 'Chưa rõ tên';
    const n = m.get(gon(ten)) || { ten, ung: 0, tra: 0, con: 0, ds: [] };
    n[x.loai === 'hoan_ung' ? 'tra' : 'ung'] += Number(x.amount);
    n.con = n.ung - n.tra; n.ds.push(x); m.set(gon(ten), n);
  }
  return [...m.values()].sort((a, b) => b.con - a.con);
}
const noCua = async (ten) => { const ds = await danhSach(); const k = gon(chuan(ten, ds)); return (await congTyNo()).find((n) => gon(n.ten) === k)?.con || 0; };

// ------------------------------------------------------------------ tài khoản của ai
const NH = [['MB doanh nghiệp', /\bmb.*(doanh nghiep|biz)|\bbiz.*mb|quan doi.*doanh nghiep/], ['VPBank', /\bvp ?b|viet nam thinh vuong/], ['Techcombank', /techcom|\btcb\b|ky thuong/], ['Vietcombank', /vietcom|\bvcb\b|ngoai thuong/], ['VietinBank', /vietin|\bctg\b|cong thuong/],
  ['TPBank', /\btp ?b|tien phong/], ['MB', /\bmb\b|mb ?bank|quan doi/], ['BIDV', /bidv|dau tu va phat trien/], ['Agribank', /agri|nong nghiep/], ['ACB', /\bacb\b|a chau/], ['VIB', /\bvib\b|quoc te/], ['Sacombank', /sacom/], ['LPBank', /\blp ?b|loc phat|lien viet/], ['SHB', /\bshb\b/], ['HDBank', /\bhd ?b/], ['MSB', /\bmsb\b|hang hai/], ['OCB', /\bocb\b|phuong dong/], ['MoMo', /momo/], ['ZaloPay', /zalo ?pay/]];
/** Tên ngân hàng AI đọc được → 1 cách viết. */
const nganHang = (s) => { const k = gon(s); return k ? (NH.find(([, r]) => r.test(k)) || [String(s).trim().slice(0, 30)])[0] : ''; };
const soTK = (s) => { const k = String(s || '').replace(/\D/g, ''); return k.length >= 4 ? k.slice(0, 24) : ''; };
const cungSo = (a, b) => { const n = Math.min(a.length, b.length); return a.slice(-n) === b.slice(-n); }; // app hay che, chỉ hiện mấy số cuối
async function dsTK() { try { const v = JSON.parse((await settings.all()).ke_toan_stk || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
/** Tài khoản này của ai: tên, 'cong_ty', hoặc '' khi chưa biết hay có từ 2 người trở lên. */
function cuaAi({ nh, stk }, tk) {
  const mot = (l) => (new Set(l.map((x) => gon(x.ten))).size === 1 ? l[0].ten : '');
  const cung = tk.filter((x) => !nh || !x.nh || x.nh === nh);
  if (stk) { const a = mot(cung.filter((x) => x.stk && cungSo(x.stk, stk))); if (a || cung.some((x) => x.stk)) return a; } // số khác số đã biết → tài khoản khác, không đoán theo app
  return nh ? mot(tk.filter((x) => x.nh === nh)) : '';
}
/** Nhớ tài khoản của ai (gọi khi khoản đã được ghi sổ). */
async function hocTK({ nh, stk }, ten) {
  if (!ten || (!nh && !stk)) return;
  const tk = await dsTK();
  const co = tk.find((x) => (stk && x.stk ? cungSo(x.stk, stk) && (!nh || !x.nh || x.nh === nh) : x.nh === nh && gon(x.ten) === gon(ten)));
  if (co) { if (gon(co.ten) === gon(ten) && (stk || '').length <= (co.stk || '').length) return; co.ten = ten; if ((stk || '').length > (co.stk || '').length) co.stk = stk; if (nh) co.nh = nh; } else tk.push({ nh: nh || '', stk: stk || '', ten });
  await settings.save({ ke_toan_stk: JSON.stringify(tk.slice(-60)) });
}
/** Soát lại 1 khoản ghi nhầm → quên điều đã học nhầm từ khoản đó (chỉ khi có số tài khoản hoặc là của công ty). */
async function quenTK({ nh, stk }, ten) {
  const tk = await dsTK(); const con = tk.filter((x) => !(gon(x.ten) === gon(ten) && (stk ? x.stk && cungSo(x.stk, stk) : ten === 'cong_ty' && !x.stk && x.nh === nh)));
  if (con.length !== tk.length) await settings.save({ ke_toan_stk: JSON.stringify(con) });
}
const tenTK = ({ nh, stk }) => [nh, stk && `…${stk.slice(-4)}`].filter(Boolean).join(' ');

module.exports = { nganHang, soTK, dsTK, cuaAi, hocTK, quenTK, tenTK, UNG, gon, laLunar, chuan, tach, tenDat, danhSach, congTyNo, noCua };
