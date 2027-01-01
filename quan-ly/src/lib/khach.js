/** Tạo, sửa, xóa khách hàng. Danh sách và công nợ nằm ở thu-tien.js (gom theo số điện thoại). */
const db = require('../db');
const tt = require('./thu-tien');
const { docMst } = require('./ncc');
const { TINH, laSoDt, chu } = require('./don-moi');
const { normalizePhone } = require('./format');

/** key: null = tạo mới; có key = sửa khách đang có, kể cả khách trước giờ chỉ nằm trong đơn. */
async function luu(key, b, by) {
  const cu = key ? (await tt.khachHang()).find((k) => k.key === key) : null;
  if (key && (!cu || key === 'le')) return { error: 'Không tìm thấy khách này.' };
  const row = { ten: chu(b.ten, 120), phone: normalizePhone(b.phone), address: chu(b.address, 300) || null, province: TINH.includes(b.province) ? b.province : null, mst: docMst(b.mst), note: chu(b.note, 300) || null };
  if (!row.ten) return { error: 'Ghi tên khách hàng.' };
  if (cu && cu.coDon) row.phone = cu.phone; // số điện thoại nối khách với đơn cũ
  else if (!laSoDt(row.phone)) return { error: row.phone ? 'Số điện thoại chưa đúng (VD: 0912 345 678).' : 'Ghi số điện thoại khách.' };
  if (row.mst === null) return { error: 'Mã số thuế phải có 10 hoặc 13 số.' };
  row.mst = row.mst || null; row.khoa = tt.soDt(row.phone);
  if (row.khoa !== key) { const trung = (await tt.khachHang()).find((k) => k.key === row.khoa); if (trung) return { error: `Số ${row.phone} đã là của khách ${trung.ten}.`, trung: trung.key }; }
  try {
    if (!(cu && cu.id && await db('khach_hang').where({ id: cu.id }).update(row))) await db('khach_hang').insert({ ...row, created_by: String(by || '').slice(0, 120) || null });
  } catch (e) { if (/unique|duplicate/i.test(e.message)) return { error: `Số ${row.phone} vừa được lưu cho khách khác.` }; throw e; }
  return { key: row.khoa, ten: row.ten };
}

async function xoa(key, by) {
  const k = (await tt.khachHang()).find((x) => x.key === key);
  if (!k || !k.id) return { error: 'Không tìm thấy khách này.' };
  if (k.coDon) return { error: 'Khách đã có đơn, không xóa được.' };
  await db.transaction(async (trx) => { const cu = await trx('khach_hang').where({ id: k.id }).first(); await trx('khach_hang').where({ id: k.id }).del(); if (cu) await require('./nhat-ky').xoa(trx, { loai: 'khach_hang', ten: k.ten, viec: 'Xóa khách hàng', cu: { khach_hang: [cu] }, by }); });
  return { ten: k.ten };
}
module.exports = { luu, xoa };
