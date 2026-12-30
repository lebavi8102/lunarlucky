/** Tạo set quà: chọn món cho 1 giỏ × số giỏ → món nào đủ, món nào phải mua; rồi ra đơn (set chỉ nằm trong đơn đó, không hiện ở Hàng hóa) hoặc lưu làm mẫu để bán lại. */
const db = require('../db');
const kho = require('./kho');
const dh = require('./dong-hop');
const lo = require('./lo');
const hang = require('./hang');
const { tenGoc, gom } = require('./mau');
const { taoDon, chu } = require('./don-moi');
const { todayVN } = require('./format');
const vat = require('./vat');

const loiND = (m) => Object.assign(new Error(m), { nguoiDung: true });
const gon = (s) => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Hàng còn tự do: đã trừ phần dành cho các đơn đang chờ, tách theo hạn sử dụng. */
async function conTuDo() {
  await kho.dongBoDon(); const nc = await dh.nhuCau(); const [bang, ct, them] = await Promise.all([kho.bang({ nghi: true, nhuCau: nc, goc: true }), dh.congThuc(), dh.hanToiThieu()]); const lo = new Map(); const dung = new Set([...ct.values()].flatMap((c) => c.ds.map((m) => m.id)));
  for (const l of nc.con) if (l.ton > 0) for (const k of l.cha ? [l.id, l.cha] : [l.id]) lo.set(k, [...(lo.get(k) || []), { han: l.han, ton: l.ton }]); // mẫu chưa chọn màu thì tính gộp mọi màu
  return { them, mon: bang.filter((h) => h.loai === 'mon' && (!h.soMau || h.ton || dung.has(h.id))).map((h) => ({ ...h, ...(h.soMau ? { name: tenGoc(h) } : {}), lo: lo.get(h.id) || [] })), mau: bang.filter((h) => h.loai === 'hop' && h.is_active && ct.has(h.id)).map((h) => ({ ...h, ct: ct.get(h.id) })) };
}

/** Món để bấm chọn vào giỏ. Mỗi màu một dòng; tên chung chỉ gửi kèm khi mẫu còn ghi tên chung (cac: các màu để chọn), món ngừng bán chỉ gửi khi đang có trong mẫu (an). x: conTuDo(); gia: lo.gia() hoặc null khi không được xem.
 *  khoa: giá nhập lấy theo phiếu nhập hàng nên không gõ lại ở đây. giu: mã món đang chọn dở. hd: vat.vao() → thuế trên hóa đơn mua vào (hdk: theo phiếu nhập), ruou: rượu bia. */
function monChon(x, gia, giu = [], hd = null) {
  const dung = new Set([...giu, ...x.mau.flatMap((m) => m.ct.ds.map((c) => c.id))]); const cac = gom(x.mon.filter((m) => m.is_active));
  return x.mon.filter((m) => m.is_active || dung.has(m.id)).map((m) => ({ id: m.id, ma: m.sku || '', ten: m.name.replace(' (chưa chọn màu)', ''), dv: m.don_vi || '', nhom: m.nhom || '', anh: m.image_id, lo: m.lo, kho: m.ton, gia: gia ? gia.moi(m.id) : null, ...(gia && gia.phieu(m.id) != null && { khoa: 1 }), ...(hd && vat.laRuou(m) && { ruou: 1 }), ...(hd && { hd: hd(m.id).muc, ...(hd(m.id).khoa && { hdk: 1 }) }), ...(!m.is_active && { an: 1 }), ...(cac.has(m.id) && { cac: cac.get(m.id).map((y) => ({ id: y.id, mau: y.mau })) }) }));
}

/** Một món còn mấy và vì sao: ton cả kho, dem từng lô để ghi lại số đếm thật, lo phần còn tự do, don các đơn đang cần món này (đơn ghi tên chung thì màu nào cũng có thể bị lấy). */
async function khoMon(id) {
  const p = await db('products').where({ id: Number(id) || 0, loai: 'mon' }).first('id', 'name', 'cha_id'); if (!p) return null; await kho.dongBoDon();
  const [nc, lots] = await Promise.all([dh.nhuCau(), lo.tonLo([p.id])]); const don = new Map();
  for (const x of nc.can) for (const m of x.order_id ? x.ct.ds : []) if (m.id === p.id || (p.cha_id && m.id === p.cha_id)) { const d = don.get(x.order_id) || { id: x.order_id, ma: x.code, ten: x.customer_name, sl: 0 }; d.sl += m.sl * x.can; don.set(x.order_id, d); }
  return { id: p.id, ten: p.name, kho: lots.reduce((t, l) => t + l.ton, 0), dem: lots.length ? lots.map((l) => ({ ...lo.tach(l.han), sl: l.ton })) : [{ han: null, sl: 0 }], lo: nc.con.filter((l) => l.id === p.id && l.ton > 0).map((l) => ({ han: l.han, ton: l.ton })), don: [...don.values()] };
}

/** Giá nhập gõ lúc chọn món: ghi vào món đó, các màu cùng tên thì cùng giá. Chỗ còn trống thì điền; doi: sửa cả giá đang có. */
async function ghiGia(trx, id, gia, doi = false) {
  const p = await trx('products').where({ id }).first('id', 'cha_id', 'cost_price'); const goc = p.cha_id || p.id;
  await trx('products').where((w) => w.where({ id: goc }).orWhere({ cha_id: goc })).where((w) => { w.whereNull('cost_price').orWhere({ cost_price: 0 }); if (doi) { w.orWhere({ id }); if (p.cost_price) w.orWhere({ cost_price: p.cost_price }); } }).update({ cost_price: gia });
}
/** Món gõ mới thì thêm vào Món lẻ; trùng tên món đã có thì dùng luôn món đó. Có giá nhập (gia) thì ghi luôn vào món. */
async function docMon(trx, mon) {
  const co = await trx('products').where({ loai: 'mon' }).select('id', 'name'); const ds = []; const doiHd = [];
  for (const m of mon) {
    let { id } = m;
    if (!id) {
      const ten = chu(m.ten, 200); if (!ten) throw loiND('Gõ tên cho món mới.');
      id = co.find((x) => gon(x.name) === gon(ten))?.id;
      if (!id) { const r = await hang.luu(null, { name: ten, loai: 'mon', don_vi: m.dv }, trx); if (r.error) throw loiND(r.error); id = r.id; co.push({ id, name: ten }); }
    }
    if (Number.isInteger(m.gia)) await ghiGia(trx, id, m.gia, true); if (m.hd != null) { await vat.ghiVao(trx, id, m.hd); doiHd.push(id); } ds.push({ id, sl: m.sl });
  }
  await vat.lamMoi(trx, doiHd);
  return ds;
}
async function mauMoi(trx, d) {
  const ten = chu(d.ten, 200); if (!ten) throw loiND('Đặt tên cho set quà.');
  if ((await trx('products').where({ loai: 'hop' }).select('name')).some((p) => gon(p.name) === gon(ten))) throw loiND(`Đã có mẫu tên "${ten}", đặt tên khác.`);
  const r = await hang.luu(null, { name: ten, price: d.gia, nhom: 'Set tự tạo' }, trx); if (r.error) throw loiND(r.error);
  await dh.ghiCongThuc(trx, r.id, { ds: await docMon(trx, d.mon), cong: d.cong }); return r.id;
}

/** d: { ten, mau, mon: [{ id|null, ten, dv, sl, gia }], cong, gia, sl, don }. mau: dùng mẫu có sẵn, món đổi chỉ áp dụng cho đơn này. don = null: chỉ lưu mẫu. */
async function tao(d, by) {
  if (!d.mon.length) return { error: 'Chọn món cho giỏ quà.' };
  if (d.mon.some((m) => !Number.isInteger(m.sl) || m.sl < 1 || m.sl > 1000)) return { error: 'Có món chưa ghi đúng số lượng.' };
  if (d.mon.some((m) => m.gia != null && (!Number.isInteger(m.gia) || m.gia < 0 || m.gia > 100000000))) return { error: 'Có giá nhập không hợp lệ.' };
  if (d.mon.some((m) => m.hd != null && !vat.MUC_VAO.includes(m.hd))) return { error: 'Mức thuế trên hóa đơn mua vào không hợp lệ.' };
  if (!d.don) {
    if (d.mau) return { error: 'Mẫu này đã có. Đổi tên nếu muốn lưu thành set mới.' };
    try { return { productId: await db.transaction((trx) => mauMoi(trx, d)) }; } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  }
  if (!d.mau && !chu(d.ten, 200)) return { error: 'Đặt tên cho set quà.' };
  if (d.mau && !(await dh.congThuc([d.mau])).size) return { error: 'Mẫu này không còn công thức, chọn lại.' };
  return taoDon({ hang: [{ id: d.mau || 'khac', ten: d.ten, sl: d.sl, gia: d.gia }], banNgay: false, giam: 0, ship: 0, ...d.don }, by, async (trx, orderId) => {
    if (d.mau) { await dh.ghiCongThuc(trx, d.mau, { ds: await docMon(trx, d.mon), cong: d.cong, orderId }); return null; }
    const { code } = await trx('orders').where({ id: orderId }).first('code'); const id = await gioCuaDon(trx, { ten: d.ten, code, gia: d.gia, ds: await docMon(trx, d.mon), cong: d.cong });
    await trx('order_items').where({ order_id: orderId }).update({ product_id: id }); await dh.capNhatVon(trx, orderId, id); return null;
  });
}
/* ---------- Giỏ chỉ dùng cho một đơn: Giỏ khách tự chọn ở màn Bán hàng, set làm mới ở Tạo set quà ----------
 * vẫn là một dòng hàng có công thức (để đóng hộp, trừ kho, tính lãi như giỏ thường) nhưng để ngừng kinh doanh và mang mã đơn trong tên,
 * nên không hiện ở Hàng hóa, Bán hàng, Báo giá. Dòng trong đơn thì ghi tên anh đặt, hoặc tên chung. */
const TEN_TU = 'Giỏ quà tự chọn';
const cuaDon = (ten, code) => !!code && String(ten).includes(` ${code}`);
async function gioCuaDon(trx, { ten, code, gia, ds, cong = 0, thu = 0 }) {
  const [id] = await trx('products').insert({ name: `${chu(ten, 170)} ${code}${thu ? ` (${thu + 1})` : ''}`, loai: 'hop', price: gia, is_active: false });
  await dh.ghiCongThuc(trx, id, { ds, cong }); return id;
}

/** d: như taoDon, dòng nào là giỏ tự chọn thì có mon: [{ id|null, ten, dv, sl, gia }]. Bán lấy ngay thì đóng luôn để kho trừ món. → như taoDon, kèm chuaTru: lý do kho chưa trừ được. */
async function ban(d, by) {
  const tu = d.hang.map((l, i) => [l, i]).filter(([l]) => l.mon); if (!tu.length) return taoDon(d, by);
  for (const [l] of tu) {
    if (!l.mon.length) return { error: 'Giỏ tự chọn chưa có món nào.' };
    if (l.mon.some((m) => !Number.isInteger(m.sl) || m.sl < 1 || m.sl > 1000)) return { error: 'Có món chưa ghi đúng số lượng.' };
    if (l.mon.some((m) => m.gia && (!Number.isInteger(m.gia) || m.gia > 100000000))) return { error: 'Có giá nhập không hợp lệ.' };
  }
  const gio = [];
  const r = await taoDon({ ...d, hang: d.hang.map((l) => (l.mon ? { id: 'khac', ten: chu(l.ten, 170) || TEN_TU, sl: l.sl, gia: l.gia } : l)) }, by, async (trx, orderId) => {
    const { code } = await trx('orders').where({ id: orderId }).first('code'); const dong = await trx('order_items').where({ order_id: orderId }).orderBy('id').select('id', 'name');
    for (const [l, i] of tu) {
      const gop = new Map(); for (const [k, m] of (await docMon(trx, l.mon.map((m) => ({ ...m, gia: null, hd: null })))).entries()) { gop.set(m.id, (gop.get(m.id) || 0) + m.sl); if (l.mon[k].gia) await ghiGia(trx, m.id, l.mon[k].gia); } const ds = [...gop].map(([id, sl]) => ({ id, sl })); // món gõ mới trùng món đã chọn thì cộng lại
      const id = await gioCuaDon(trx, { ten: dong[i].name, code, gia: l.gia, ds, thu: gio.length });
      await trx('order_items').where({ id: dong[i].id }).update({ product_id: id }); await dh.capNhatVon(trx, orderId, id); gio.push({ id, sl: l.sl });
    }
    return null;
  });
  if (r.error || !d.banNgay) return r;
  for (const g of gio) { const k = await dh.dong({ productId: g.id, orderId: r.order.id, sl: g.sl, hanTu: todayVN(), by }); if (k.error) r.chuaTru ||= k.error; }
  return r;
}
/** Hủy đơn: giỏ tự chọn đã đóng không bán cho ai khác được, tháo ra trả món về kho. → số phiếu đã tháo */
async function thao(orderId, by) {
  const o = await db('orders').where({ id: orderId }).first('code', 'status'); if (o?.status !== 'cancelled') return 0; let n = 0;
  for (const p of await dh.danhSach({ orderId, limit: 1000 })) if (!p.da_huy && cuaDon(p.name, o.code) && !(await dh.huy(p.phieu, by)).error) n++;
  return n;
}
/** Trong từng giỏ tự chọn của đơn có gì: Map(mã hàng → "Bánh A, Trà B ×2"). Đơn có đổi món thì theo món đã đổi. */
async function trongGio(order, items) {
  const ids = items.map((i) => i.product_id).filter(Boolean); const ra = new Map(); if (!ids.length) return ra;
  for (const p of await db('products').whereIn('id', ids).where({ is_active: false, loai: 'hop' }).select('id', 'name')) {
    const ct = cuaDon(p.name, order.code) && await dh.congThucDon(order.id, p.id); if (!ct) continue;
    const ten = new Map((await db('products').whereIn('id', ct.ds.map((m) => m.id)).select('id', 'name')).map((m) => [m.id, m.name])); ra.set(p.id, ct.ds.map((m) => `${ten.get(m.id)}${m.sl > 1 ? ` ×${m.sl}` : ''}`).join(', '));
  }
  return ra;
}
module.exports = { ghiGia, conTuDo, monChon, khoMon, tao, ban, thao, trongGio, cuaDon, TEN_TU };
