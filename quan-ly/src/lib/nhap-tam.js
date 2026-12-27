/** Phiếu nhập lưu tạm: ghi dở thì cất lại, kho và tiền chưa đổi gì. Bấm Hoàn thành mới thành phiếu nhập thật, phiếu tạm mất đi. */
const db = require('../db');
const lo = require('./lo');

const TOI_DA = 2000;
const ma = (id) => `PNT${String(id).padStart(6, '0')}`;
const doc = (phieu) => Number(/^PNT(\d{1,9})$/.exec(String(phieu || ''))?.[1]) || 0;
const nguyen = (n, max = 2000000000) => (Number.isInteger(n) && n > 0 ? Math.min(n, max) : 0);

/** lines: [{ id, han, nsx, sl, gia, giam }]; ô nào chưa ghi thì để trống. → { phieu } | { error } */
async function luu({ phieu = null, lines, nccId = null, giam = 0, tra = 0, cach = 'bank', layHd = true, note, by }, q = db) {
  if (!lines.length) return { error: 'Phiếu chưa có hàng nào.' }; if (lines.length > TOI_DA) return { error: 'Phiếu quá dài, mỗi phiếu tối đa 2.000 dòng.' };
  if (lines.some((l) => (l.sl != null && (!Number.isInteger(l.sl) || l.sl < 0 || l.sl > 100000)) || (l.han && !lo.hopLe(l.han)))) return { error: 'Có dòng số lượng không hợp lệ.' };
  const co = new Set(); for (let i = 0; i < lines.length; i += 400) for (const id of await q('products').whereIn('id', lines.slice(i, i + 400).map((l) => l.id)).pluck('id')) co.add(id);
  if (lines.some((l) => !co.has(l.id))) return { error: 'Có mẫu không còn trong danh sách hàng.' }; if (nccId && !(await q('nha_cung_cap').where({ id: nccId }).first('id'))) return { error: 'Nhà cung cấp không còn trong danh sách.' };
  const row = { ds: JSON.stringify(lines.map(({ id, han, nsx, sl, gia, giam: g }) => ({ id, han: han || null, nsx: nsx || null, sl: sl ?? null, gia: gia ?? null, giam: g || null }))), ncc_id: nccId, giam: nguyen(giam), tra: nguyen(tra), cach: ['cash', 'rieng'].includes(cach) ? cach : 'bank', lay_hd: !!layHd, note: String(note || '').trim().slice(0, 200) || null };
  if (phieu) return (await q('phieu_nhap_tam').where({ id: doc(phieu) }).update(row)) ? { phieu } : { error: `Phiếu tạm ${phieu} không còn, có thể đã hoàn thành hoặc đã hủy.` };
  const [id] = await q('phieu_nhap_tam').insert({ ...row, created_by: by || null }); return { phieu: ma(id) };
}

const mo = (r) => ({ ...r, phieu: ma(r.id), dong: JSON.parse(r.ds) });
async function mot(phieu, q = db) { const r = await q('phieu_nhap_tam').where({ id: doc(phieu) }).first(); return r ? mo(r) : null; }
/** Đủ tên hàng, nhà cung cấp để hiện chung với danh sách phiếu nhập (cùng dạng với kho.dsPhieu). */
async function danhSach(phieu = null) {
  const rows = (await db('phieu_nhap_tam as t').leftJoin('nha_cung_cap as n', 'n.id', 't.ncc_id').modify((q) => phieu && q.where('t.id', doc(phieu))).orderBy('t.id', 'desc').select('t.*', 'n.ten')).map(mo); if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((r) => r.dong.map((l) => l.id)))]; const sp = new Map(); for (let i = 0; i < ids.length; i += 400) for (const p of await db('products').whereIn('id', ids.slice(i, i + 400)).select('id', 'name', 'sku')) sp.set(p.id, p);
  return rows.map((r) => {
    const dong = r.dong.filter((l) => sp.has(l.id)).map((l) => ({ product_id: l.id, name: sp.get(l.id).name, sku: sp.get(l.id).sku, han_dung: l.han, delta: l.sl || 0, gia_nhap: l.gia == null ? null : Math.max(0, l.gia - (l.giam || 0)), giam_dong: l.giam || null })); const tien = dong.reduce((t, d) => t + (d.gia_nhap || 0) * d.delta, 0);
    return { phieu: r.phieu, tam: true, created_at: r.created_at, created_by: r.created_by, note: r.note, dong, choGia: false, tongSl: dong.reduce((t, d) => t + d.delta, 0), tien, nhap: { phieu: r.phieu, ncc_id: r.ncc_id, ten: r.ten, tien_hang: tien, giam: Math.min(r.giam, tien), tra: r.tra, da_huy: 0 } };
  });
}
const xoa = (phieu, q = db) => q('phieu_nhap_tam').where({ id: doc(phieu) }).del();
/** Bấm Hoàn thành ở hai máy cùng lúc: chỉ một máy lấy được phiếu tạm. */
const lay = async (phieu, q) => { const r = await q('phieu_nhap_tam').where({ id: doc(phieu) }).modify((s) => db.isMysql && s.forUpdate()).first('id'); if (!r) return false; await q('phieu_nhap_tam').where({ id: r.id }).del(); return true; };
module.exports = { luu, mot, danhSach, xoa, lay, ma, doc };
