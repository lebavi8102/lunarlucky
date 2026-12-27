/** Một món nhiều màu: tên chung là một dòng hàng (gốc), mỗi màu là một dòng hàng riêng có mã, ảnh, số lượng, hạn riêng (cha_id = gốc, mau = "Đỏ").
 *  Tên màu ghi đủ "Tên chung - Đỏ" nên phiếu, thẻ kho, công thức đọc tên là biết màu. Dòng gốc chỉ giữ số cũ ghi gộp nhiều màu; đếm riêng từng màu thì số gộp đó về 0, tổng là cộng các màu. */
const db = require('../db');
const lo = require('./lo');
const { slugify } = require('./format');

const nem = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const tenMau = (chung, mau) => `${String(chung).slice(0, 197 - mau.length)} - ${mau}`;
const CHU_MAU = /(?<!\p{L})(đỏ|xanh|vàng|gold|tím|hồng|cam|trắng|đen|nâu|bạc|be)(?!\p{L})/giu;
const cat = (s) => String(s || '').split(/\s*(?:[,;/+&|]|(?<!\p{L})và(?!\p{L}))\s*/iu).map(lo.gonMau).filter(Boolean);
/** Đọc chữ màu trong sổ cũ: "Đỏ" → ["Đỏ"]; "Đỏ, xanh, gold" → 3 màu; "Đỏ xanh" không rõ một hay hai màu → []. */
function cacMau(s) {
  const ds = cat(s); const ro = (m) => new Set((m.toLowerCase().match(CHU_MAU) || []).map((x) => (x === 'gold' ? 'vàng' : x))).size < 2;
  return ds.every(ro) ? [...new Map(ds.map((m) => [slugify(m) || m, m])).values()] : [];
}

const cung = (a, b) => (slugify(a) || a) === (slugify(b) || b);
async function maMau(q, goc, mau, ten) {
  if (!goc.sku) return require('./ma-mon').goiY(ten, q);
  const dau = `${goc.sku.slice(0, 40)}-${slugify(mau).replace(/-/g, '').toUpperCase().slice(0, 14) || 'MAU'}`; const co = new Set((await q('products').where('sku', 'like', `${dau}%`).pluck('sku')).map((s) => s.toUpperCase()));
  if (!co.has(dau.toUpperCase())) return dau; let i = 2; while (co.has(`${dau}${i}`.toUpperCase())) i++; return `${dau}${i}`;
}

/** Thêm một màu vào món. Giá, đơn vị, nhóm lấy theo tên chung. co: màu đã có thì trả về màu đó thay vì báo lỗi.
 *  cho: màu thêm lúc đang ghi Hàng mới về, chưa hiện ra đâu cả, tới lúc hàng của màu này vào kho mới hiện (bat). → dòng hàng của màu */
async function them(q, gocId, chu, { co = false, cho = false } = {}) {
  let goc = await q('products').where({ id: Number(gocId) || 0, loai: 'mon' }).first(); if (goc?.cha_id) goc = await q('products').where({ id: goc.cha_id }).first(); if (!goc) nem('Không tìm thấy món này.');
  const mau = lo.gonMau(chu); if (!mau) nem('Ghi tên màu.'); if (cat(mau).length > 1) nem('Mỗi lần thêm một màu thôi.');
  const da = (await q('products').where({ cha_id: goc.id })).find((p) => cung(p.mau, mau));
  if (da) { if (!co && da.is_active) nem(`Đã có màu ${da.mau} rồi.`); if (!da.is_active && !cho) await q('products').where({ id: da.id }).update({ is_active: true }); return { ...da, is_active: !!da.is_active || !cho }; }
  const ten = tenMau(goc.name, mau);
  // Màu này trước đây đã ghi thành một món riêng: gom về dưới tên chung, giữ nguyên mã, kho và công thức
  const roi = (await q('products').where({ loai: 'mon' }).whereNull('cha_id').whereNot({ id: goc.id }).select('id', 'name')).find((p) => slugify(p.name) === slugify(ten));
  if (roi && !(await q('products').where({ cha_id: roi.id }).first('id'))) { await q('products').where({ id: roi.id }).update({ cha_id: goc.id, mau, name: ten, is_active: true }); return q('products').where({ id: roi.id }).first(); }
  const gia = (await lo.gia([goc.id], q)).moi(goc.id);
  const [id] = await q('products').insert({ name: ten, sku: await maMau(q, goc, mau, ten), loai: 'mon', don_vi: goc.don_vi, nhom: goc.nhom, co_han: !!goc.co_han, price: goc.price, cost_price: gia == null ? null : Math.round(gia), is_active: !cho, cha_id: goc.id, mau });
  return q('products').where({ id }).first();
}
/** Hàng của màu vừa vào kho: màu mới thêm, hoặc đã xóa rồi có lại, thì hiện ra. */
const bat = (q, ids) => q('products').whereIn('id', ids).whereNotNull('cha_id').where({ is_active: false }).update({ is_active: true });
/** Đổi tên chung: các màu đổi theo. */
async function doiTen(q, gocId, ten) {
  await q('products').where({ id: gocId }).update({ name: ten });
  for (const p of await q('products').where({ cha_id: gocId }).select('id', 'mau')) await q('products').where({ id: p.id }).update({ name: tenMau(ten, p.mau) });
}
async function doiMau(q, p, chu) {
  const mau = lo.gonMau(chu); if (!mau) nem('Ghi tên màu.'); if (cat(mau).length > 1) nem('Mỗi mã chỉ ghi một màu.');
  if ((await q('products').where({ cha_id: p.cha_id }).whereNot({ id: p.id }).select('mau')).some((x) => cung(x.mau, mau))) nem(`Đã có màu ${mau} rồi.`);
  const goc = await q('products').where({ id: p.cha_id }).first('name'); await q('products').where({ id: p.id }).update({ mau, name: tenMau(goc.name, mau) });
}

/** Số ghi theo màu trong nhãn lô (2027-10-31~Xanh) chuyển hẳn sang mã của màu đó: sổ kho, phiếu kiểm, việc đã nhắc. Tổng không đổi.
 *  Ô ghi gộp nhiều màu thì để nguyên ở tên chung, không tạo sẵn màu nào; màu ghi rồi mà còn 0 thì cũng không hiện. Chạy lại nhiều lần cũng không sao. */
async function tachLo(q = db) {
  const rows = await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').where('p.loai', 'mon').where('k.han_dung', 'like', '%~%').orderBy('k.id').select('k.id', 'k.product_id', 'k.han_dung');
  const doi = new Map(); let gop = 0; const san = new Set(await q('products').whereNotNull('cha_id').pluck('id'));
  for (const r of rows) {
    const khoa = lo.khoa(r.product_id, r.han_dung); if (doi.has(khoa)) { doi.get(khoa)?.dong.push(r.id); continue; }
    const { han, mau } = lo.tach(r.han_dung); const ds = cacMau(mau);
    if (ds.length !== 1) { gop++; doi.set(khoa, null); continue; } doi.set(khoa, { cu: r.product_id, nhan: r.han_dung, moi: (await them(q, r.product_id, ds[0], { co: true })).id, han, dong: [r.id] });
  }
  const chuyen = [...doi.values()].filter(Boolean); if (!chuyen.length) return { chuyen: 0, gop };
  for (const c of chuyen) {
    for (let i = 0; i < c.dong.length; i += 200) await q('kho_so').whereIn('id', c.dong.slice(i, i + 200)).update({ product_id: c.moi, han_dung: c.han });
    if (c.han) { await q('products').where({ id: c.moi }).update({ co_han: true }); for (const v of ['qua', 'gan']) if (await q('da_nhac').where({ khoa: `${v}:${c.cu}:${c.nhan}` }).first('khoa')) await q('da_nhac').where({ khoa: `${v}:${c.cu}:${c.nhan}` }).update({ khoa: `${v}:${c.moi}:${c.han}` }); }
  }
  for (const p of await q('phieu_kiem').where('ds', 'like', '%~%').select('id', 'ds')) {
    const ds = JSON.parse(p.ds).map((l) => { const c = l.han && doi.get(lo.khoa(l.id, l.han)); return c ? { ...l, id: c.moi, han: c.han } : l; }); await q('phieu_kiem').where({ id: p.id }).update({ ds: JSON.stringify(ds) });
  }
  for (const id of new Set(chuyen.map((c) => c.moi))) if (!san.has(id) && !(Number((await q('kho_so').where({ product_id: id }).sum({ n: 'delta' }).first()).n) || 0)) await q('products').where({ id }).update({ is_active: false });
  return { chuyen: chuyen.length, gop };
}

/** Phiếu ghi kiểu cũ (món + màu trong nhãn lô, từ điện thoại chưa tải bản mới) → đúng mã của màu. */
async function dungMa(q, lines) {
  const ra = []; for (const l of lines) { const { han, mau } = lo.tach(l.han); const p = mau && cat(mau).length === 1 && await q('products').where({ id: l.productId, loai: 'mon' }).first('id'); ra.push(p ? { ...l, productId: (await them(q, p.id, mau, { co: true })).id, han } : l); }
  return ra;
}

/** Xếp các dòng của kho.bang() theo nhà: gốc có `cac` = các màu đang dùng. */
function gom(rows) { const con = new Map(); for (const h of rows) if (h.cha_id) con.set(h.cha_id, [...(con.get(h.cha_id) || []), h]); for (const ds of con.values()) ds.sort((x, y) => x.id - y.id); return con; } // màu xếp theo thứ tự lúc thêm
/** Tên dòng gốc khi đứng cạnh các màu của nó: còn hàng thì là tên chung, hết hàng thì chỉ hiện vì có giỏ chưa chọn màu. */
const tenGoc = (h) => (h.ton > 0 ? h.name : `${h.name} (chưa chọn màu)`);
/** Vừa đếm riêng một màu mà được nhiều hơn sổ: số cũ ghi gộp ở tên chung không còn dùng. dem: [{ id, sl }] → các lô gộp cần đưa về 0 */
async function loGop(q, dem) {
  const sl = new Map(); for (const l of dem) sl.set(l.id, (sl.get(l.id) || 0) + l.sl); const con = await q('products').whereIn('id', [...sl.keys()]).whereNotNull('cha_id').select('id', 'cha_id'); if (!con.length) return [];
  const ton = new Map(); for (const l of await lo.tonLo(con.map((p) => p.id), q)) ton.set(l.id, (ton.get(l.id) || 0) + l.ton);
  const goc = [...new Set(con.filter((p) => sl.get(p.id) > (ton.get(p.id) || 0)).map((p) => p.cha_id))].filter((id) => !sl.has(id)); if (!goc.length) return [];
  return (await lo.tonLo(goc, q)).filter((l) => l.ton && goc.includes(l.id));
}

module.exports = { tenMau, cacMau, them, bat, doiTen, doiMau, tachLo, dungMa, gom, tenGoc, loGop };
