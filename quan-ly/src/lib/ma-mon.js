/** Mã món lẻ: chữ cái đầu của từng chữ, bỏ dấu, bỏ định lượng. "Bánh cracker vị rong biển 170g" → BCVRB.
 *  Đã có món cùng chữ cái thì thêm số gram phía sau (TD100, TD120), vẫn trùng thì thêm -2, -3. */
const db = require('../db');

const HET = '(?![\\p{L}\\p{N}])'; const SO = '(\\d+(?:[.,]\\d+)?)'; const DEM = '(?:gói|hộp|hũ|lon|chai|viên|thanh|cái|túi)'; const NANG = '(kg|gram|gam|gr|g|ml|lít|lit|l)';
const NHAN = new RegExp(`(\\d+)\\s*${DEM}?\\s*[x×*]\\s*${SO}\\s*${NANG}${HET}`, 'giu'); const MOT = new RegExp(`${SO}\\s*${NANG}${HET}`, 'giu'); const SL = new RegExp(`(\\d+)\\s*${DEM}${HET}`, 'giu');

function tach(ten) {
  let so = 0; const ghi = (n) => { so = so || Math.round(n); return ' '; }; const doi = (s, dv) => Number(s.replace(',', '.')) * (/^(kg|l)/i.test(dv) ? 1000 : 1);
  const con = String(ten || '').normalize('NFC').replace(/\([^)]*\)/g, ' ').replace(NHAN, (_, a, b, dv) => ghi(a * doi(b, dv))).replace(MOT, (_, a, dv) => ghi(doi(a, dv))).replace(SL, (_, a) => ghi(Number(a)));
  const chu = con.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('').slice(0, 20);
  return { chu, so };
}
/** co: các mã đã dùng. Tên không có chữ nào thì trả về null. */
function ma(ten, co) {
  const { chu, so } = tach(ten); if (!chu) return null;
  const dung = new Set([...co].map((s) => String(s).trim().toUpperCase())); const cung = new RegExp(`^${chu}\\d*$`);
  if (![...dung].some((s) => cung.test(s))) return chu;
  const goc = chu + (so || ''); if (!dung.has(goc)) return goc;
  let i = 2; while (dung.has(`${goc}-${i}`)) i++; return `${goc}-${i}`;
}
const goiY = async (ten, q = db, tranh = []) => ma(ten, [...await q('products').whereNotNull('sku').pluck('sku'), ...tranh]);
module.exports = { ma, goiY };
