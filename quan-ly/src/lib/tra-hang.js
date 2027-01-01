/**
 * Khách trả hàng (23/12/2026). Chỉ trả theo đơn đã giao xong.
 *   Tiền trả = giá trị hàng trả (đã chia phần giảm giá của đơn) − phí trả hàng
 *   Trừ vào nợ của đơn trước, còn dư mới đưa lại khách (hoan).
 * Ghi thẳng vào orders.adjustment/total → doanh thu, công nợ tự khớp. Hàng tốt thì nhập lại kho và giảm giá vốn.
 */
const db = require('../db');
const { so } = require('./thong-bao');
const { money, todayVN, maSo, maTam } = require('./format');
const { themLog } = require('./orders');

/** Số đã trả theo từng dòng hàng: Map(order_item_id → { qty, kho }) — kho = phần hàng tốt đã nhập lại. */
async function daTra(orderIds, q = db) {
  const map = new Map();
  for (let i = 0; i < orderIds.length; i += 500) {
    const rows = await q('tra_hang_dong as d').join('tra_hang as t', 't.id', 'd.tra_hang_id').whereIn('t.order_id', orderIds.slice(i, i + 500)).where('t.da_huy', false).select('d.order_item_id', 'd.qty', 't.nhap_kho');
    for (const r of rows) {
      const x = map.get(r.order_item_id) || { qty: 0, kho: 0 };
      x.qty += r.qty; if (r.nhap_kho) x.kho += r.qty;
      map.set(r.order_item_id, x);
    }
  }
  return map;
}
const coPhieu = async (orderId, q = db) => !!(await q('tra_hang').where({ order_id: orderId, da_huy: false }).first('id'));

/** Trạng thái tiền của đơn khi tổng và số đã thu thay đổi. */
function tienDon(o, total, thu) {
  const du = thu >= total;
  return {
    total, payment_status: du ? 'paid' : thu > 0 ? 'deposit' : 'pending', deposit_amount: du ? Math.min(Number(o.deposit_amount) || 0, thu) : thu,
    paid_at: du ? o.paid_at || new Date() : null, ...(!du && thu > 0 && !o.deposit_paid_at ? { deposit_paid_at: o.paid_at || new Date() } : {}),
  };
}

/** Số liệu để trả hàng của 1 đơn. ds: [{ id, sl }] số muốn trả. */
async function tinhTra(order, q = db) {
  const items = await q('order_items').where({ order_id: order.id }).orderBy('id');
  const cu = await q('tra_hang').where({ order_id: order.id, da_huy: false });
  const tra = await daTra([order.id], q);
  const dong = items.map((i) => ({ ...i, con: i.qty - (tra.get(i.id)?.qty || 0) }));
  // Tiền hàng khách mua sau giảm giá, tính trước mọi lần trả
  const goc = Number(order.subtotal) - Number(order.discount) + (Number(order.adjustment) || 0) + cu.reduce((t, x) => t + x.tien_hang - x.phi, 0);
  const conTien = Math.max(0, goc - cu.reduce((t, x) => t + x.tien_hang, 0));
  const tiLe = Number(order.subtotal) ? Math.max(0, goc) / Number(order.subtotal) : 0;
  const giaTri = (ds) => {
    const het = dong.every((d) => (ds.find((x) => x.id === d.id)?.sl || 0) === d.con);
    return het ? conTien : Math.min(conTien, Math.round(ds.reduce((t, x) => t + x.sl * Number(dong.find((d) => d.id === x.id).price), 0) * tiLe));
  };
  return { dong, conTien, tiLe, giaTri };
}

function khongTraDuoc(o) {
  if (!o) return 'Không tìm thấy đơn.';
  if (o.status !== 'completed') return 'Chỉ trả hàng được khi đơn đã giao xong. Đơn chưa giao thì hủy hoặc sửa đơn.';
  if (o.payment_status === 'refunded') return 'Đơn đã hoàn tiền.';
  return null;
}

async function tao(orderId, { lines, phi = 0, ngay, method, nhapKho = true, note }, by) {
  const tt = require('./thu-tien');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(ngay || '')) ? ngay : todayVN();
  if (day > todayVN()) return { error: 'Ngày trả không được ở tương lai.' };
  await require('./kho').dongBoDon(); // đơn vừa giao xong phải trừ kho trước rồi mới nhập lại
  const r = await db.transaction(async (trx) => {
    const o = await trx('orders').where({ id: orderId }).modify((q) => db.isMysql && q.forUpdate()).first();
    const loi = khongTraDuoc(o) || await require('./khoa-so').chan(trx, day) || await require('./khoa-so').chanDon(trx, o);
    if (loi) return { error: loi };
    const t = await tinhTra(o, trx);
    const ds = lines.filter((l) => l.sl !== 0);
    if (!ds.length) return { error: 'Ghi số lượng khách trả.' };
    if (new Set(ds.map((l) => l.id)).size !== ds.length) return { error: 'Có dòng hàng bị trùng.' };
    for (const l of ds) {
      const d = t.dong.find((x) => x.id === l.id);
      if (!d || !Number.isInteger(l.sl) || l.sl < 0) return { error: 'Số lượng trả không hợp lệ.' };
      if (l.sl > d.con) return { error: `${d.name} chỉ còn trả được ${d.con}.` };
    }
    const tienHang = t.giaTri(ds);
    if (!Number.isInteger(phi) || phi < 0 || phi > tienHang) return { error: 'Phí trả hàng không được lớn hơn tiền hàng trả.' };
    const tra = tienHang - phi;
    const hoan = Math.max(0, tra - tt.conNo(o));
    const [x] = await trx('tra_hang').insert({ ma: maTam(), order_id: o.id, ngay: day, tien_hang: tienHang, phi, hoan, method: method === 'cash' ? 'cash' : 'bank', nhap_kho: !!nhapKho, note: String(note || '').trim().slice(0, 200) || null, created_by: by || null });
    const id = typeof x === 'object' ? x.id : x; const ma = maSo('TH', id); await trx('tra_hang').where({ id }).update({ ma });
    for (const l of ds) {
      const d = t.dong.find((i) => i.id === l.id);
      await trx('tra_hang_dong').insert({ tra_hang_id: id, order_item_id: d.id, qty: l.sl });
      if (!nhapKho || !d.product_id) continue;
      await trx('products').where({ id: d.product_id, is_active: false }).where('name', 'like', `% ${o.code}%`).update({ is_active: true }); // giỏ khách tự chọn bị trả lại: hiện ra để bán tiếp như giỏ có sẵn
      await trx('kho_so').insert({ product_id: d.product_id, order_id: o.id, loai: 'tra', delta: l.sl, phieu: ma, note: 'Khách trả hàng', created_by: by || null });
    }
    await trx('orders').where({ id: o.id }).update({
      ...tienDon(o, Number(o.total) - tra, tt.daThu(o) - hoan), adjustment: (Number(o.adjustment) || 0) - tra,
      adjustment_note: [o.adjustment_note, 'trả hàng'].filter((s, i) => s && !(i && /trả hàng$/.test(o.adjustment_note || ''))).join(', ').slice(0, 200),
      handled_log: themLog(o, `Khách trả ${ds.reduce((s, l) => s + l.sl, 0)} hộp (${ma}): trừ ${money(tra)}${hoan ? `, trả lại khách ${money(hoan)}` : ''}`, by), theo_web: false, updated_at: new Date(),
    });
    return { id, ma, tra, hoan, ten: o.customer_name, sl: ds.reduce((s, l) => s + l.sl, 0) };
  });
  if (!r.error) await require('./thong-bao').ghi('don', { ten: `Khách trả hàng: ${r.ten}`, chu: `${so(r.sl)} hộp, trừ ${so(r.tra)}${r.hoan ? `, trả lại khách ${so(r.hoan)}` : ''}`, href: `/tra-hang/${r.id}`, by });
  return r;
}

/** Hủy phiếu trả ghi nhầm: đơn, tiền, kho quay lại như trước. */
async function huy(id, by) {
  const tt = require('./thu-tien');
  const r = await db.transaction(async (trx) => {
    const p = await trx('tra_hang').where({ id }).first();
    if (!p) return { error: 'Không tìm thấy phiếu trả.' };
    const o = await trx('orders').where({ id: p.order_id }).modify((q) => db.isMysql && q.forUpdate()).first();
    const loi = khongTraDuoc(o);
    if (loi) return { error: `Không hủy phiếu được. ${loi}` };
    const khoa = await require('./khoa-so').chan(trx, p.ngay) || await require('./khoa-so').chanDon(trx, o); if (khoa) return { error: khoa };
    if (!(await trx('tra_hang').where({ id, da_huy: false }).update({ da_huy: true }))) return { error: 'Phiếu này đã hủy rồi.' };
    const tra = p.tien_hang - p.phi;
    const conPhieu = await coPhieu(o.id, trx);
    await trx('orders').where({ id: o.id }).update({
      ...tienDon(o, Number(o.total) + tra, tt.daThu(o) + p.hoan), adjustment: (Number(o.adjustment) || 0) + tra,
      ...(conPhieu ? {} : { adjustment_note: String(o.adjustment_note || '').replace(/(, )?trả hàng$/, '') || null }),
      handled_log: themLog(o, `Hủy phiếu trả ${p.ma}`, by), theo_web: false, updated_at: new Date(),
    });
    if (p.nhap_kho) await require('./kho').daoPhieu(trx, p.ma, by);
    return { ma: p.ma, orderId: o.id };
  });
  return r;
}

/** Phiếu trả kèm đơn + dòng hàng. */
async function danhSach({ q = '', orderId = null, id = null, limit = 200 } = {}) {
  const rows = await db('tra_hang as t').join('orders as o', 'o.id', 't.order_id').modify((s) => {
    if (id) s.where('t.id', id);
    if (orderId) s.where('t.order_id', orderId);
    if (q) s.where((w) => w.where('t.ma', 'like', `%${q}%`).orWhere('o.code', 'like', `%${q}%`).orWhere('o.customer_name', 'like', `%${q}%`).orWhere('o.phone', 'like', `%${q}%`));
  }).orderBy('t.id', 'desc').limit(limit).select('t.*', 'o.code', 'o.customer_name', 'o.phone');
  const dong = rows.length ? await db('tra_hang_dong as d').join('order_items as i', 'i.id', 'd.order_item_id').whereIn('d.tra_hang_id', rows.map((r) => r.id)).orderBy('d.id').select('d.*', 'i.name', 'i.price') : [];
  return rows.map((r) => ({ ...r, tra: r.tien_hang - r.phi, dong: dong.filter((d) => d.tra_hang_id === r.id) }));
}

module.exports = { tienDon, daTra, coPhieu, tinhTra, khongTraDuoc, tao, huy, danhSach };
