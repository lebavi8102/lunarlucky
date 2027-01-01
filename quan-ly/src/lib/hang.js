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
  if (!id && (mon ? !row.sku || b.ma_tu : b.ma_tu)) row.sku = await require('./ma-mon').goiY(row.name, q, b.tranh); // món mới chưa ghi mã: tự đặt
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
  else if (!id && b.chep_anh) { const a = await q('media').where({ id: b.chep_anh }).first('mime', 'data'); if (a) [row.image_id] = await q('media').insert({ mime: a.mime, data: a.data }); } // sao chép hàng thì ảnh cũng chép riêng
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

const chia = (ids, n = 400) => Array.from({ length: Math.ceil(ids.length / n) }, (_, i) => ids.slice(i * n, i * n + n));
/** Món nhiều màu thì tính luôn các màu của nó. */
const caNha = async (q, ids) => { const s = new Set(ids); for (const p of chia([...s])) for (const id of await q('products').whereIn('cha_id', p).pluck('id')) s.add(id); return [...s]; };
/** Mã nào đã có giao dịch, đang nằm trong giỏ, đơn, báo giá, phiếu kiểm: xóa là mất sổ, chỉ được ngừng kinh doanh. */
async function dangDung(q, ids) {
  const co = new Set(); const them = (ds) => ds.forEach((x) => co.add(Number(x)));
  for (const p of chia(ids)) {
    them(await q('kho_so').whereIn('product_id', p).distinct('product_id').pluck('product_id')); them(await q('order_items').whereIn('product_id', p).distinct('product_id').pluck('product_id'));
    them(await q('cong_thuc').whereIn('mon_id', p).distinct('mon_id').pluck('mon_id')); them(await q('phieu_dong').whereIn('product_id', p).distinct('product_id').pluck('product_id')); them(await q('products').whereIn('id', p).whereNotNull('web_id').pluck('id'));
  }
  const tim = new Set(ids); const trong = (v) => { let x; try { x = JSON.parse(v); } catch { return; } const di = (o) => { if (Array.isArray(o)) o.forEach(di); else if (o && typeof o === 'object') { for (const k of ['id', 'product_id', 'productId', 'mon_id']) if (tim.has(Number(o[k]))) co.add(Number(o[k])); Object.values(o).forEach((y) => y && typeof y === 'object' && di(y)); } }; di(x); };
  for (const r of await q('phieu_kiem').whereNot({ trang_thai: 'huy' }).select('ds')) trong(r.ds); for (const r of await q('phieu_nhap_tam').select('ds')) trong(r.ds);
  for (const r of await q('bao_gia').select('*')) Object.values(r).forEach((v) => typeof v === 'string' && /^[[{]/.test(v) && trong(v));
  for (const r of await q('cong_thuc_don').select('*')) Object.entries(r).forEach(([k, v]) => { if (/^(product|mon)_id$/.test(k) && tim.has(Number(v))) co.add(Number(v)); else if (typeof v === 'string' && /^[[{]/.test(v)) trong(v); });
  return co;
}
/** Xóa hẳn những mã chưa dùng vào đâu. → { xoa: [tên], giu: [tên] } */
const xoa = (ids, by) => db.transaction(async (trx) => {
  const rows = await trx('products').whereIn('id', await caNha(trx, ids)).select('*'); const co = await dangDung(trx, rows.map((r) => r.id)); const chon = new Set(ids);
  for (const r of rows) if (co.has(r.id) && r.cha_id) co.add(r.cha_id); // một màu đã dùng thì giữ cả tên chung
  const giu = rows.filter((r) => co.has(r.id) || co.has(r.cha_id)); const bo = rows.filter((r) => !giu.includes(r)).sort((a, b) => (b.cha_id ? 1 : 0) - (a.cha_id ? 1 : 0));
  // Giữ bản chép để lấy lại: mỗi tên chung cùng các màu là một dòng. Ảnh để lại trong kho ảnh tới khi hết hạn lấy lại (lib/nhat-ky.js don)
  const ct = []; for (const p of chia(bo.map((r) => r.id))) ct.push(...await trx('cong_thuc').whereIn('product_id', p));
  const trongBo = new Set(bo.map((r) => r.id)); for (const r of bo.filter((x) => !x.cha_id || !trongBo.has(x.cha_id))) { const nha = bo.filter((x) => x.id === r.id || x.cha_id === r.id); await require('./nhat-ky').xoa(trx, { loai: 'products', ten: r.name, viec: `Xóa hàng hóa${nha.length > 1 ? ` cùng ${nha.length - 1} màu` : ''}`, cu: { products: nha, cong_thuc: ct.filter((c) => nha.some((x) => x.id === c.product_id)) }, by }); }
  for (const p of chia(bo.map((r) => r.id))) { await trx('cong_thuc').whereIn('product_id', p).del(); await trx('products').whereIn('id', p).whereNotNull('cha_id').del(); await trx('products').whereIn('id', p).del(); }
  return { xoa: bo.filter((r) => chon.has(r.id)).map((r) => r.name), giu: giu.filter((r) => chon.has(r.id)).map((r) => r.name) };
});
/** Đổi nhiều hàng một lúc: nhóm hàng, đang bán hay ngừng. → số hàng đã đổi */
const doiNhieu = (ids, doi) => db.transaction(async (trx) => {
  const row = {}; if (doi.nhom !== undefined) row.nhom = String(doi.nhom || '').normalize('NFC').trim().slice(0, 60) || null; if (doi.is_active !== undefined) row.is_active = !!doi.is_active;
  for (const p of chia(await caNha(trx, ids))) await trx('products').whereIn('id', p).update(row); return (await trx('products').whereIn('id', ids.slice(0, 900)).pluck('id')).length;
});
const doiNhom = (cu, moi) => db('products').where({ nhom: cu }).update({ nhom: String(moi || '').normalize('NFC').trim().slice(0, 60) || null });
module.exports = { luu, GIA, xoa, doiNhieu, doiNhom };
