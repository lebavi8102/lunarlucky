/** Người hay bỏ tiền chi cho công ty: danh sách tên (cài đặt nguoi_chi), khớp tên gọi tắt và tên không dấu. */
const settings = require('./settings'); const { slugify } = require('./format');
const gon = (s) => slugify(String(s || '')); const sach = (s) => String(s || '').replace(/[,;\s]+/g, ' ').trim().slice(0, 60);
const ds = async () => String((await settings.all()).nguoi_chi || '').split(',').map(sach).filter(Boolean);
/** "Vĩ", "LE BA LINH VI" → đúng tên trong danh sách. Không khớp hoặc khớp nhiều người thì để nguyên, không đoán. */
function chuan(ten, list) {
  const k = gon(ten); if (!k) return ''; const dung = list.find((d) => gon(d) === k); if (dung) return dung;
  const duoi = list.filter((d) => gon(d).endsWith(`-${k}`)); return duoi.length === 1 ? duoi[0] : sach(ten);
}
async function them(ten) { const l = await ds(); const t = chuan(ten, l); if (t && !l.includes(t)) await settings.save({ nguoi_chi: [...l, t].join(', ') }); return t; }
module.exports = { ds, chuan, them };
