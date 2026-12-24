/**
 * Giao một đơn thành nhiều đợt (24/12/2026). Đợt: hẹn → đã giao.
 *   Hàng ra khỏi kho theo từng đợt đã giao; phần còn lại vẫn "đang giữ". Giao đủ hết thì đơn tự hoàn thành.
 *   orders.delivery_date luôn là ngày của đợt sắp tới. Đơn không chia đợt chạy như cũ.
 */
const db = require('../db');
const { suaDon, themLog, baoXong, baoDoiNgay } = require('./orders');
const tb = require('./thong-bao');
const { ymd } = require('./format');
const { laNgay } = require('./ky');

const CHUA_DI = ['new', 'confirmed', 'packing'];
const TOI_DA = 30;

/** Số đã giao theo đợt của các đơn chưa giao xong: [{ order_id, product_id, n }] */
const daGiao = (q = db, orderId = null) => q('giao_dot_dong as d').join('giao_dot as g', 'g.id', 'd.giao_dot_id').join('orders as o', 'o.id', 'g.order_id').join('order_items as i', 'i.id', 'd.order_item_id')
  .where('g.da_giao', true).whereIn('o.status', CHUA_DI).whereNotNull('i.product_id').modify((s) => orderId && s.where('g.order_id', orderId)).groupBy('g.order_id', 'i.product_id').select('g.order_id', 'i.product_id').sum({ n: 'd.qty' });

/** Các đợt còn hẹn: [{ order_id, product_id, ngay, n }] */
const conHen = () => db('giao_dot_dong as d').join('giao_dot as g', 'g.id', 'd.giao_dot_id').join('orders as o', 'o.id', 'g.order_id').join('order_items as i', 'i.id', 'd.order_item_id')
  .where('g.da_giao', false).whereIn('o.status', CHUA_DI).whereNotNull('i.product_id').groupBy('g.order_id', 'i.product_id', 'g.ngay').orderBy('g.ngay').select('g.order_id', 'i.product_id', 'g.ngay').sum({ n: 'd.qty' });

/** Mọi đợt của đơn + từng dòng hàng: đã giao (da), đã chia vào đợt (chia), chưa chia (con). */
async function xem(orderId, q = db) {
  const items = await q('order_items').where({ order_id: orderId }).orderBy('id'); const ten = new Map(items.map((i) => [i.id, i.name]));
  const dots = await q('giao_dot').where({ order_id: orderId }).orderBy('ngay').orderBy('stt');
  const dong = dots.length ? await q('giao_dot_dong').whereIn('giao_dot_id', dots.map((d) => d.id)).orderBy('order_item_id') : [];
  const dot = dots.map((d) => { const cua = dong.filter((x) => x.giao_dot_id === d.id).map((x) => ({ id: x.order_item_id, ten: ten.get(x.order_item_id), qty: x.qty })); return { ...d, da_giao: !!d.da_giao, dong: cua, sl: cua.reduce((t, x) => t + x.qty, 0) }; });
  const cong = (id, ds) => ds.reduce((t, d) => t + (d.dong.find((x) => x.id === id)?.qty || 0), 0);
  const hang = items.map((i) => { const chia = cong(i.id, dot); return { id: i.id, ten: i.name, qty: i.qty, da: cong(i.id, dot.filter((d) => d.da_giao)), chia, con: i.qty - chia }; });
  const t = (k) => hang.reduce((s, h) => s + h[k], 0);
  return { dot, hang, tong: t('qty'), da: t('da'), con: t('con') };
}
/** Đơn nào có chia đợt: Map(order_id → { tong, da }) */
async function tienDo(ids) {
  const map = new Map(); if (!ids.length) return map;
  for (const r of await db('giao_dot').whereIn('order_id', ids).distinct('order_id')) map.set(r.order_id, { tong: 0, da: 0 });
  if (!map.size) return map;
  for (const r of await db('order_items').whereIn('order_id', [...map.keys()]).groupBy('order_id').select('order_id').sum({ n: 'qty' })) map.get(r.order_id).tong = Number(r.n);
  for (const r of await db('giao_dot_dong as d').join('giao_dot as g', 'g.id', 'd.giao_dot_id').where('g.da_giao', true).whereIn('g.order_id', [...map.keys()]).groupBy('g.order_id').select('g.order_id').sum({ n: 'd.qty' })) map.get(r.order_id).da = Number(r.n);
  return map;
}
const ngayToi = async (trx, o) => (await trx('giao_dot').where({ order_id: o.id, da_giao: false }).orderBy('ngay').first('ngay'))?.ngay || o.delivery_date;
const khongDuoc = (o) => (o.payment_status === 'refunded' ? 'Đơn đã hoàn tiền.' : !CHUA_DI.includes(o.status) ? `Đơn đang ở trạng thái đã đi giao, hoàn thành hoặc hủy nên không chia đợt được.` : null);

/** Thêm (dotId null) hoặc sửa một đợt chưa giao. dong: [{ id: dòng hàng, sl }] */
async function luu(orderId, dotId, d, by) { const r = await luuDot(orderId, dotId, d, by); if (r.tuNgay) await baoDoiNgay(r.don, r.tuNgay, d.ngay, by, r.stt); return r; }
const luuDot = (orderId, dotId, { ngay, diaChi, nguoiNhan, dt, note, dong }, by) => suaDon(orderId, async (trx, o) => {
  const loi = khongDuoc(o); if (loi) return { error: loi };
  if (!laNgay(ngay)) return { error: 'Chọn ngày giao của đợt.' };
  if (dt && !require('./don-moi').laSoDt(dt)) return { error: 'Số điện thoại người nhận chưa đúng (VD: 0912 345 678).' };
  const x = await xem(orderId, trx); const cu = dotId ? x.dot.find((d) => d.id === dotId) : null;
  if (dotId && !cu) return { error: 'Không tìm thấy đợt giao này.' };
  if (cu && cu.da_giao) return { error: `Đợt ${cu.stt} đã giao rồi, không sửa được.` };
  if (!cu && x.dot.length >= TOI_DA) return { error: `Mỗi đơn chia tối đa ${TOI_DA} đợt.` };
  const ds = dong.filter((l) => l.sl !== 0); if (!ds.length) return { error: 'Ghi số lượng giao trong đợt.' };
  for (const l of ds) {
    const h = x.hang.find((i) => i.id === l.id); if (!h || !Number.isInteger(l.sl) || l.sl < 0) return { error: 'Số lượng giao không hợp lệ.' };
    const con = h.con + (cu?.dong.find((d) => d.id === l.id)?.qty || 0); if (l.sl > con) return { error: `${h.ten} chỉ còn ${con} chưa chia vào đợt nào, không ghi ${l.sl} được.` };
  }
  const row = { ngay, dia_chi: diaChi || null, nguoi_nhan: nguoiNhan || null, dt: dt || null, note: note || null }; let id = dotId; const stt = cu ? cu.stt : Math.max(0, ...x.dot.map((d) => d.stt)) + 1;
  if (cu) { await trx('giao_dot').where({ id }).update(row); await trx('giao_dot_dong').where({ giao_dot_id: id }).del(); } else [id] = await trx('giao_dot').insert({ ...row, order_id: orderId, stt, created_by: by || null });
  await trx('giao_dot_dong').insert(ds.map((l) => ({ giao_dot_id: id, order_item_id: l.id, qty: l.sl })));
  const sl = ds.reduce((t, l) => t + l.sl, 0);
  return { id, stt, sl, don: o, tuNgay: cu && cu.ngay !== ngay ? cu.ngay : null, sua: { delivery_date: await ngayToi(trx, o), handled_log: themLog(o, `${cu ? 'Sửa' : 'Thêm'} đợt giao ${stt}: ${sl} hộp ngày ${ymd(ngay)}`, by) } };
});

const xoa = (orderId, dotId, by) => suaDon(orderId, async (trx, o) => {
  const d = await trx('giao_dot').where({ id: dotId, order_id: orderId }).first(); if (!d) return { error: 'Đợt giao này đã xóa rồi.' };
  if (d.da_giao) return { error: `Đợt ${d.stt} đã giao. Bấm "Chưa giao" trước rồi mới xóa.` };
  await trx('giao_dot').where({ id: dotId }).del();
  return { stt: d.stt, sua: { delivery_date: await ngayToi(trx, o), handled_log: themLog(o, `Xóa đợt giao ${d.stt}`, by) } };
});

async function xong(orderId, dotId, by) {
  const r = await xongDot(orderId, dotId, by); if (r.error) return r;
  if (r.het) await baoXong(r.don, by); else await tb.ghi('don', { ten: `Đã giao đợt ${r.stt}: ${r.don.customer_name}`, chu: `Đã giao ${tb.so(r.da)}/${tb.so(r.tong)} hộp`, href: `/don-hang/${orderId}`, by }); return r;
}
const xongDot = (orderId, dotId, by) => suaDon(orderId, async (trx, o) => {
  const loi = khongDuoc(o); if (loi) return { error: loi };
  const d = await trx('giao_dot').where({ id: dotId, order_id: orderId }).first(); if (!d) return { error: 'Không tìm thấy đợt giao này.' };
  if (d.da_giao) return { error: `Đợt ${d.stt} đã ghi giao rồi.` };
  const luc = new Date(); await trx('giao_dot').where({ id: dotId }).update({ da_giao: true, giao_luc: luc, giao_by: by || null });
  const x = await xem(orderId, trx); const het = x.hang.every((h) => h.da === h.qty);
  return { stt: d.stt, da: x.da, tong: x.tong, het, don: o, sua: { ...(het ? { status: 'completed', completed_at: luc } : o.status === 'new' ? { status: 'confirmed' } : {}), delivery_date: await ngayToi(trx, o), handled_log: themLog(o, `Đã giao đợt ${d.stt}, tổng ${x.da}/${x.tong} hộp${het ? ', đơn hoàn thành' : ''}`, by) } };
});

/** Bấm nhầm "Đã giao": hàng quay lại kho, đơn đang hoàn thành thì mở lại. */
const chua = (orderId, dotId, by) => suaDon(orderId, async (trx, o) => {
  if (o.payment_status === 'refunded' || o.status === 'cancelled') return { error: 'Đơn đã hủy hoặc đã hoàn tiền.' };
  if (await require('./tra-hang').coPhieu(orderId, trx)) return { error: 'Đơn có phiếu trả hàng, hủy phiếu trả trước.' };
  const d = await trx('giao_dot').where({ id: dotId, order_id: orderId }).first(); if (!d || !d.da_giao) return { error: 'Đợt này chưa giao.' };
  await trx('giao_dot').where({ id: dotId }).update({ da_giao: false, giao_luc: null, giao_by: null });
  return { stt: d.stt, sua: { ...(o.status === 'completed' ? { status: 'confirmed', completed_at: null } : {}), delivery_date: await ngayToi(trx, o), handled_log: themLog(o, `Đợt ${d.stt} chuyển lại chưa giao`, by) } };
});

module.exports = { CHUA_DI, daGiao, conHen, xem, tienDo, luu, xoa, xong, chua };
