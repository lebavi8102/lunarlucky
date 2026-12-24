/**
 * Ai bỏ tiền ra (24/12/2026): nhận tên người chuyển trên chứng từ và cộng xem công ty còn nợ lại ai bao nhiêu.
 *  - Khoản chi có account = 'TK cá nhân' → paid_by là người bỏ tiền riêng, công ty nợ lại.
 *  - loai = 'hoan_ung' → công ty trả lại, paid_by là người nhận.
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
const danhSach = async () => tach((await settings.all()).ke_toan_nguoi);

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

module.exports = { UNG, gon, laLunar, chuan, tach, danhSach, congTyNo, noCua };
