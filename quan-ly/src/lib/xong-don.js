/** Giao xong một đơn trong một lần bấm: ghi đóng hộp, ghi khách trả đủ, chuyển đơn sang Hoàn thành theo ngày giao thật.
 *  Vướng một việc thì không ghi việc nào. Đơn giao nhiều đợt đi đường riêng ở lib/giao.js. */
const db = require('../db');
const kho = require('./kho');
const dh = require('./dong-hop');
const lo = require('./lo');
const giao = require('./giao');
const tt = require('./thu-tien');
const don = require('./orders');
const vat = require('./vat');
const { laNgay } = require('./ky');
const { todayVN, money } = require('./format');

const loiND = (m) => Object.assign(new Error(m), { nguoiDung: true });
const trua = (ngay) => new Date(`${ngay}T12:00:00+07:00`);

/** Số hộp mỗi mẫu trong đơn: đã đóng, còn phải đóng (can). nc: dh.nhuCau(); da(id): số hộp mẫu đó đã giao theo đợt. */
function hopCuaDon(order, items, { ct, nc, dongRoi, da = () => 0 }) {
  const ra = []; const choTien = order.status === 'new' && don.awaitingMoney(order); // đơn web chờ tiền chưa tính vào hộp cần đóng
  for (const id of new Set(items.map((i) => i.product_id))) {
    if (!ct.has(id)) continue; const cua = items.filter((i) => i.product_id === id); const qty = cua.reduce((t, i) => t + i.qty, 0); const daDong = dongRoi.get(`${order.id}:${id}`) || 0;
    const raKho = ['shipping', 'completed'].includes(order.status) ? qty : order.status === 'cancelled' ? 0 : da(id);
    const am = raKho > daDong && nc.can.find((c) => !c.order_id && c.product_id === id); // đã giao mà quên ghi đóng
    ra.push({ id, ten: cua[0].name, qty, daDong, can: nc.can.filter((c) => c.order_id === order.id && c.product_id === id).reduce((t, c) => t + c.can, 0) + (am ? Math.min(am.can, raKho - daDong) : 0), choTien: choTien ? qty - daDong : 0, von: cua[0].unit_cost });
  }
  return ra;
}
const daDongRoi = async (ids) => new Map((await db('phieu_dong').where({ da_huy: false }).whereIn('order_id', ids).groupBy('order_id', 'product_id').select('order_id', 'product_id').sum({ n: 'qty' })).map((r) => [`${r.order_id}:${r.product_id}`, Number(r.n)]));

const duocXong = (o) => ['new', 'confirmed', 'packing', 'shipping'].includes(o.status) && o.payment_status !== 'refunded';
/** Cho hộp "Giao xong đơn này?": Map(mã đơn → { can, hop, thieu, chuaMau, chuaGia, no, lai }). Bỏ qua đơn giao nhiều đợt. Gọi sau kho.dongBoDon().
 *  lai: { truoc, sau } lãi khi giao trước và sau ngày đổi mức thuế; null khi thiếu giá nhập. nc: nơi gọi đã tính sẵn thì đưa vào. */
async function xem(orders, { von = false, nc = null } = {}) {
  const ra = new Map(); const chia = await giao.tienDo(orders.map((o) => o.id)); const ds = orders.filter((o) => duocXong(o) && !chia.has(o.id)); if (!ds.length) return ra; const ids = ds.map((o) => o.id);
  const [items, rieng, dongRoi] = await Promise.all([db('order_items').whereIn('order_id', ids).orderBy('id'), db('cong_thuc_don').whereIn('order_id', ids), daDongRoi(ids)]);
  const ct = await dh.congThuc([...new Set(items.map((i) => i.product_id).filter(Boolean))]); const cua = new Map(rieng.map((r) => [`${r.order_id}:${r.product_id}`, { ds: JSON.parse(r.ds), cong: r.cong_dong }])); const nhu = ct.size ? nc || await dh.nhuCau() : null;
  const mon = [...new Set([...ct.values(), ...cua.values()].flatMap((c) => c.ds.map((m) => m.id)))];
  const [lots, gia, ten, mau] = mon.length ? await Promise.all([lo.tonLo(mon), lo.gia(mon), db('products').whereIn('id', mon).select('id', 'name').then((x) => new Map(x.map((m) => [m.id, m.name]))), db('products').whereIn('cha_id', mon).where({ is_active: true }).distinct('cha_id').pluck('cha_id').then((x) => new Set(x))]) : [[], null, new Map(), new Set()];
  const khi = async (ngay) => new Map((await tt.gan(ds.map((o) => ({ ...o, status: 'completed', completed_at: trua(ngay) })))).map((o) => [o.id, o])); const nay = todayVN();
  const [truoc, sau] = von ? await Promise.all([khi(nay <= vat.HET_8 ? nay : vat.HET_8), nay > vat.HET_8 ? khi(nay) : null]) : [null, null];
  for (const o of ds) {
    const hop = hopCuaDon(o, items.filter((i) => i.order_id === o.id), { ct, nc: nhu, dongRoi }).map((h) => ({ ...h, can: h.can || h.choTien })).filter((h) => h.can);
    const kho1 = lots.map((l) => ({ ...l })); const x = { can: hop.reduce((t, h) => t + h.can, 0), hop, thieu: new Map(), chuaMau: new Set(), chuaGia: new Set() }; // mỗi đơn soi với cả kho đang có, giống lúc ghi thật
    for (const h of hop) { const r = dh.chonLo(cua.get(`${o.id}:${h.id}`) || ct.get(h.id), h.can, kho1, gia, null, mau); r.thieu.forEach((t) => x.thieu.set(t.id, (x.thieu.get(t.id) || 0) + t.sl)); r.chuaMau.forEach((id) => x.chuaMau.add(id)); r.chuaGia.forEach((id) => x.chuaGia.add(id)); }
    const l = truoc?.get(o.id); const s = sau?.get(o.id);
    ra.set(o.id, { can: x.can, hop, thieu: [...x.thieu].map(([id, sl]) => ({ id, ten: ten.get(id), sl })), chuaMau: [...x.chuaMau].map((id) => ten.get(id)), chuaGia: [...x.chuaGia].map((id) => ten.get(id)), no: tt.conNo(o), vat: !!o.xuat_vat, thieuVon: !!l?.thieuVon, lai: l && !l.thieuVon ? { truoc: l.lai, sau: s ? s.lai : null } : null, mucSau: s ? await vat.mucSau() : null });
  }
  return ra;
}

/** dong: ghi đóng số hộp còn thiếu. thu: số khách còn nợ đang hiện trên màn hình, 0 là khách chưa trả. ngay: ngày giao thật. */
async function xong(id, { dong = false, thu = 0, method = 'bank', ngay }, by) {
  const nay = todayVN(); if (!laNgay(ngay) || ngay > nay || ngay < '2020-01-01') return { error: 'Chọn ngày giao, không quá hôm nay.' };
  await kho.dongBoDon(); const o0 = await db('orders').where({ id }).first(); if (!o0) return { error: 'Không tìm thấy đơn.' };
  if (!duocXong(o0)) return { error: `Đơn đang "${don.ORDER_STATUS[o0.status]}"${o0.payment_status === 'refunded' ? ', đã hoàn tiền' : ''} nên không ghi giao xong được.` };
  const x = (await xem([o0])).get(id); if (!x) return { error: 'Đơn này giao nhiều đợt: bấm "Đã giao" ở từng đợt.' };
  const hop = dong ? await Promise.all(x.hop.map(async (h) => ({ ...h, truoc: await dh.congThucDon(id, h.id) }))) : [];
  let r; try {
    r = await db.transaction(async (trx) => {
      // Khóa đơn, khóa mọi hàng theo thứ tự mã, xong mới đọc
      const o = await trx('orders').where({ id }).modify((q) => db.isMysql && q.forUpdate()).first();
      if (db.isMysql && hop.length) await trx('products').whereIn('id', [...new Set(hop.flatMap((h) => [h.id, ...h.truoc.ds.map((m) => m.id)]))]).orderBy('id').forUpdate().select('id');
      if (!duocXong(o)) throw loiND(`Đơn vừa chuyển sang "${don.ORDER_STATUS[o.status]}", xem lại.`);
      for (const h of hop) await dh.ghiDong(trx, { productId: h.id, orderId: id, sl: h.can, hanTu: null, note: '', by, truoc: h.truoc });
      if (thu) { if (tt.conNo(o) !== thu) throw loiND(`Số tiền vừa đổi, khách còn nợ ${money(tt.conNo(o))}. Xem lại rồi bấm.`); const t = await tt.ghiThu(trx, id, { amount: thu, day: nay, method }, by); if (t.error) throw loiND(t.error); }
      const t = await don.doiTT(id, 'completed', { by, luc: ngay === nay ? null : trua(ngay) }, trx); if (t.error) throw loiND(t.error);
      return { code: o.code };
    });
  } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  const moi = await db('orders').where({ id }).first(); await don.baoXong(moi, by); const [g] = await tt.gan([moi]);
  return { ...r, ten: moi.customer_name, no: tt.conNo(moi), lai: g.thieuVon ? null : g.lai, chuaDong: dong ? 0 : x.can };
}

module.exports = { hopCuaDon, daDongRoi, xem, xong };
