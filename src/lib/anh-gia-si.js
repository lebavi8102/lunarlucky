/**
 * Ảnh báo giá sỉ theo phân khúc (chủ shop để riêng 3 thư mục, 04/12/2026) — bot Fanpage gửi cho khách doanh nghiệp
 * giống cách nhân viên gửi: "Dạ em gửi anh tham khảo các mẫu phân khúc 600k–800k ạ" + ảnh.
 * Ảnh ở public/img/bao-gia/<phân khúc>/<tên>.jpg; giá lấy từ bang-gia-catalogue-2027.json để xếp từ rẻ đến đắt.
 * Thêm/bớt ảnh: chép file vào đúng thư mục, tên file theo tên mẫu (vd gio-dai-cat.jpg), không cần sửa code.
 */
const fs = require('fs');
const path = require('path');
const { keyOfName, keyOfSlug } = require('./bang-gia');

const DIR = path.join(__dirname, '..', '..', 'public', 'img', 'bao-gia');
const PHAN_KHUC = {
  duoi_600: { dir: 'duoi-600', ten: 'dưới 600k' },
  '600_800': { dir: '600-800', ten: 'từ 600k–800k' },
  tren_800: { dir: 'tren-800', ten: 'trên 800k' },
};
const MOI_LAN = 10; // 1 tin thẻ lướt ngang của Messenger chứa tối đa 10 thẻ
const VUONG = path.join(__dirname, '..', '..', 'public', 'img', 'bao-gia-vuong'); // tạo bằng scripts/anh-vuong-bao-gia.py

/** Danh sách ảnh của 1 phân khúc, xếp theo giá 10–49 giỏ tăng dần. */
function list(pk) {
  const k = PHAN_KHUC[pk];
  if (!k) return [];
  let files = [];
  try { files = fs.readdirSync(path.join(DIR, k.dir)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)); } catch (_) { return []; }
  let mau = [];
  try { mau = require('./bang-gia-catalogue-2027.json').mau || []; } catch (_) { /* chưa có bảng giá */ }
  const byKey = new Map(mau.map((m) => [keyOfName(m.ten), m]));
  return files.map((f) => {
    const slug = f.replace(/\.[a-z]+$/i, '');
    const m = byKey.get(keyOfSlug(slug));
    const ten = m ? m.ten : slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const file = `/img/bao-gia/${k.dir}/${f}`;
    const vuong = fs.existsSync(path.join(VUONG, k.dir, f)) ? `/img/bao-gia-vuong/${k.dir}/${f}` : file;
    return { file, vuong, ten, ma: m ? m.ma : '', gia: m ? m.gia_10_49 : 0, gia50: m ? m.gia_50_99 : 0, gia100: m ? m.gia_100_499 : 0 };
  }).sort((a, b) => (a.gia || 9e9) - (b.gia || 9e9) || a.ten.localeCompare(b.ten));
}

/** Ảnh lần thứ `lan` (1 = 10 mẫu đầu) của phân khúc. */
function page(pk, lan = 1) {
  const all = list(pk);
  const from = (Math.max(1, Number(lan) || 1) - 1) * MOI_LAN;
  return { items: all.slice(from, from + MOI_LAN), total: all.length, remain: Math.max(0, all.length - from - MOI_LAN), ten: (PHAN_KHUC[pk] || {}).ten || '' };
}

module.exports = { list, page, PHAN_KHUC, MOI_LAN };
