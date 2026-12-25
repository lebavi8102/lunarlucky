/** Thêm / sửa mẫu hàng. anh: ảnh đã thu nhỏ sẵn ở trình duyệt, dạng data URL. */
const db = require('../db');
const { loaiAnh } = require('./anh');
const mau = require('./mau');

const GIA = { price: 'Giá bán lẻ', gia_10: 'Giá sỉ từ 10', gia_50: 'Giá sỉ từ 50', gia_100: 'Giá sỉ từ 100', cost_price: 'Giá nhập lẻ', cost_price_si: 'Giá nhập sỉ' };

/** nhom: không truyền thì giữ nguyên. q: ghi chung giao dịch khi nhập từ file.
 *  Món nhiều màu: sửa ở tên chung thì các màu đổi theo (giá thì chỉ màu nào đang cùng giá); sửa ở một màu thì tên đổi chung, còn lại chỉ đổi màu đó. b.mau: tên màu. */
async function luu(id, b, q = db) {
  const cu = id ? await q('products').where({ id }).first() : null;
  if (id && !cu) return { error: 'Không tìm thấy mẫu này.' };
  const mon = (cu ? cu.loai : b.loai) === 'mon'; // loại chỉ chọn lúc tạo
  const row = { name: String(b.name || '').normalize('NFC').trim().slice(0, 200), sku: String(b.sku || '').trim().slice(0, 60) || null, is_active: b.is_active !== false };
  if (!row.name) return { error: 'Ghi tên hàng.' };
  const goc = cu?.cha_id ? await q('products').where({ id: cu.cha_id }).first() : null; const chung = goc && (row.name === cu.name ? goc.name : row.name.endsWith(` - ${cu.mau}`) ? row.name.slice(0, -cu.mau.length - 3).trim() : row.name); if (goc) row.name = cu.name;
  if (!id && mon && (!row.sku || b.ma_tu)) row.sku = await require('./ma-mon').goiY(row.name, q, b.tranh); // món mới chưa ghi mã: tự đặt
  Object.assign(row, { loai: mon ? 'mon' : 'hop', don_vi: mon ? String(b.don_vi || '').normalize('NFC').trim().slice(0, 20) || null : null, co_han: mon && !!b.co_han });
  if (b.nhom !== undefined) row.nhom = String(b.nhom || '').normalize('NFC').trim().slice(0, 60) || null;
  for (const [k, ten] of Object.entries(GIA)) {
    const v = mon && !['price', 'cost_price'].includes(k) ? 0 : b[k];
    if (v != null && (!Number.isInteger(v) || v < 0 || v > 100000000)) return { error: `${ten} không hợp lệ.` };
    row[k] = v || (k === 'price' ? 0 : null);
  }
  if (!mon && !row.price) return { error: 'Ghi giá bán lẻ.' };
  if (row.sku && await q('products').where({ sku: row.sku }).whereNot({ id: id || 0 }).first('id')) return { error: `Mã hàng ${row.sku} đã có ở mẫu khác.` };
  if (b.anh) {
    const data = Buffer.from(String(b.anh).replace(/^data:[^,]*,/, ''), 'base64'); const mime = loaiAnh(data);
    if (!mime || data.length > 1024 * 1024) return { error: 'Ảnh không đọc được, chọn ảnh JPG hoặc PNG khác.' };
    [row.image_id] = await q('media').insert({ mime, data });
  } else if (b.bo_anh) row.image_id = null;
  if (!id) { const [moi] = await q('products').insert(row); return { id: moi }; }
  if (goc && b.mau !== undefined && b.mau !== cu.mau) { try { await mau.doiMau(q, cu, b.mau); delete row.name; } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; } }
  await q('products').where({ id }).update(row);
  if (goc && chung !== goc.name) await mau.doiTen(q, goc.id, chung);
  if (mon && !goc) {
    if (row.name !== cu.name) await mau.doiTen(q, id, row.name); const dung = !!cu.is_active !== row.is_active ? { is_active: row.is_active } : {};
    for (const p of await q('products').where({ cha_id: id })) await q('products').where({ id: p.id }).update({ don_vi: row.don_vi, ...(row.nhom !== undefined && { nhom: row.nhom }), ...dung, ...Object.fromEntries(['price', 'cost_price'].filter((k) => !p[k] || p[k] === cu[k]).map((k) => [k, row[k]])) });
  }
  if (row.image_id !== undefined && cu.image_id) await q('media').where({ id: cu.image_id }).del();
  return { id };
}
module.exports = { luu, GIA };
