/**
 * Nhắc việc (24/12/2026). 7h30: một tin tổng hợp (giao hôm nay, quá hẹn, còn 3 ngày, còn 7 ngày, sắp hết, hết hạn, khách chưa trả). 17h: đơn giao ngày mai.
 *   Máy chủ tắt đúng giờ đó thì bật lại sẽ gửi bù trong buổi. Mỗi buổi một lần, kể cả khi chạy hai máy chủ cùng lúc.
 */
const db = require('../db');
const tb = require('./thong-bao');
const kho = require('./kho');
const dh = require('./dong-hop');
const giao = require('./giao');
const lo = require('./lo');
const tt = require('./thu-tien');
const settings = require('./settings');
const { awaitingMoney } = require('./orders');
const { todayVN, ymd, toDate } = require('./format');
const { ngayVN } = require('./ncc');

const { so } = tb; const CHU_KY = 60000; const HAN = 30; const NO = 3;
const cach = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** "20 Bánh A, 5 Trà B và 3 món khác" */
const ke = (ds, toiDa = 4) => ds.slice(0, toiDa).join(', ') + (ds.length > toiDa ? ` và ${ds.length - toiDa} món khác` : '');

/** Tồn kho và nhu cầu của các đơn đang chờ. */
async function soKho() { await kho.dongBoDon(); const nc = await dh.nhuCau(); const hang = await kho.bang({ nhuCau: nc }); return { nc, hang, theo: new Map(hang.map((h) => [h.id, h])) }; }

/** Mọi lần giao còn phải làm, ngày gần trước. Đơn chia đợt thì mỗi đợt chưa giao là một lần. */
async function lichGiao({ nc, theo }) {
  const don = await db('orders').whereNotIn('status', ['completed', 'cancelled']).whereNotNull('delivery_date'); if (!don.length) return [];
  const ids = don.map((o) => o.id); const items = new Map(ids.map((id) => [id, []])); for (const i of await db('order_items').whereIn('order_id', ids)) items.get(i.order_id).push(i);
  const chiaDot = await giao.tienDo(ids); const ds = [];
  for (const o of don) {
    const cua = items.get(o.id); const mua = { nhan: '', dt: o.phone || '', dc: o.address || '' }; const chung = { o, dot: null, ...(o.nguoi_nhan ? { nhan: o.nguoi_nhan, dt: '', dc: '' } : mua) }; // đơn tặng: nguoi_nhan đã gồm tên, số, địa chỉ
    if (!chiaDot.has(o.id)) { ds.push({ ...chung, ngay: o.delivery_date, dong: cua.map((i) => ({ id: i.product_id, sl: i.qty })) }); continue; }
    const x = await giao.xem(o.id); const hen = x.dot.filter((d) => !d.da_giao); const sp = new Map(cua.map((i) => [i.id, i.product_id]));
    for (const d of hen) ds.push({ ...chung, dot: d.stt, ngay: d.ngay, ...(d.nguoi_nhan || d.dt || d.dia_chi ? { nhan: d.nguoi_nhan || '', dt: d.dt || mua.dt, dc: d.dia_chi || mua.dc } : {}), dong: d.dong.map((l) => ({ id: sp.get(l.id), sl: l.qty })) });
    if (!hen.length) ds.push({ ...chung, ngay: o.delivery_date, dong: x.hang.filter((h) => h.qty > h.da).map((h) => ({ id: sp.get(h.id), sl: h.qty - h.da })) }); // đã giao hết các đợt mà đơn còn hộp chưa chia
  }
  ds.sort((a, b) => a.ngay.localeCompare(b.ngay) || a.o.id - b.o.id);
  const ton = new Map([...theo.values()].map((h) => [h.id, h.ton])); const conCan = new Map(nc.can.map((c) => [c, c.can])); // hai đợt cùng ngày thì chia nhau, không tính trùng
  for (const e of ds) {
    e.sl = e.dong.reduce((t, l) => t + l.sl, 0); e.chuaDong = 0; e.thieu = [];
    if (!giao.CHUA_DI.includes(e.o.status) || (e.o.status === 'new' && awaitingMoney(e.o))) continue;
    const thieu = new Map(); const them = (id, n) => { if (n > 0) thieu.set(id, (thieu.get(id) || 0) + n); };
    for (const c of nc.can) if (c.order_id === e.o.id && c.ngay === e.ngay) { const n = Math.min(conCan.get(c), e.dong.reduce((t, l) => t + (l.id === c.product_id ? l.sl : 0), 0)); if (!n) continue; if (conCan.get(c) === c.can) for (const m of c.thieuMon) them(m.id, m.sl); conCan.set(c, conCan.get(c) - n); e.chuaDong += n; }
    for (const l of e.dong) if (l.id && !theo.get(l.id)?.coCT) { const co = Math.max(0, ton.get(l.id) || 0); ton.set(l.id, co - Math.min(co, l.sl)); them(l.id, l.sl - co); }
    e.thieu = [...thieu].map(([id, n]) => `${so(n)} ${theo.get(id)?.name || 'món'}`);
  }
  return ds;
}
const khach = (e) => `${e.o.customer_name}${e.dot ? ` (đợt ${e.dot})` : ''}`;
const tienNo = (o) => { const n = tt.conNo(o); return n ? `khách còn nợ ${so(n)}` : 'khách đã trả đủ'; };
/** Một dòng trong chuông. gon: phần nói ngắn khi gộp vào tin tổng hợp. */
const dongGiao = (e, ten, nhom, chiTiet) => ({ loai: 'giao', nhom, ten: `${ten}: ${khach(e)}`, href: `/don-hang/${e.o.id}`, gon: `${khach(e)} ${so(e.sl)} hộp`,
  chu: [`${so(e.sl)} hộp${chiTiet ? `, ${tienNo(e.o)}` : `, giao ${ymd(e.ngay)}`}`, chiTiet && [e.nhan, e.dt].filter(Boolean).join(' '), chiTiet && e.dc].filter(Boolean).join('\n'),
  tien: [e.chuaDong && `Còn ${so(e.chuaDong)} hộp chưa đóng`, e.thieu.length && `Còn thiếu ${ke(e.thieu)}`].filter(Boolean).join('. '), gonTien: e.thieu.length ? 'thiếu hàng' : 'chưa đóng xong' });

/** Đã nhắc việc này chưa: lần đầu trả true. */
const danhDau = (khoa) => db('da_nhac').insert({ khoa, created_at: new Date() }).then(() => true, (e) => { if (/unique|duplicate/i.test(e.message)) return false; throw e; });

async function viecSang(nay = todayVN()) {
  const k = await soKho(); const rows = []; const nho = [];
  for (const e of await lichGiao(k)) {
    const n = cach(nay, e.ngay);
    if (n < 0) rows.push(dongGiao(e, `Quá hẹn ${-n} ngày chưa giao`, 'Quá hẹn chưa giao', true)); else if (n === 0) rows.push(dongGiao(e, 'Hôm nay giao', 'Hôm nay giao', true)); else if (n === 3 || n === 7) rows.push(dongGiao(e, `${n} ngày nữa giao`, `${n} ngày nữa giao`, false));
  }
  const daNhac = new Set(await db('da_nhac').pluck('khoa')); const muc = Number((await settings.all()).sap_het) || 0;
  // Hộp có công thức thì đóng theo đơn, trong kho không có sẵn là chuyện thường
  const it = k.hang.filter((h) => h.is_active && h.daDem && !h.soMau && !h.coCT && h.ton <= muc); const dangIt = new Set(it.map((h) => `het:${h.id}`)); const moiIt = it.filter((h) => !daNhac.has(`het:${h.id}`)).sort((a, b) => a.ton - b.ton);
  const du = [...daNhac].filter((x) => x.startsWith('het:') && !dangIt.has(x)); // đã nhập thêm: lần sau xuống thấp lại nhắc
  const con = (h) => `${h.name} ${h.ton > 0 ? `còn ${so(h.ton)}` : 'hết'}`; if (moiIt.length) rows.push({ loai: 'hang', nhom: 'Sắp hết', ten: `Sắp hết hàng: ${moiIt.length} loại`, chu: ke(moiIt.map(con), 8), gon: ke(moiIt.map(con), 3), href: `/hang-hoa?${moiIt.some((h) => h.loai === 'mon') ? 'loai=mon&' : ''}xep=ton-it` }); nho.push(...moiIt.map((h) => `het:${h.id}`));
  const lots = (await lo.tonLo()).filter((l) => lo.ngay(l.han) && l.ton > 0).map((l) => ({ ...l, con: cach(nay, lo.ngay(l.han)), ten: k.theo.get(l.id)?.name || 'Món' })).sort((a, b) => a.con - b.con);
  for (const [ma, nhom, ten, ds] of [['qua', 'Đã hết hạn', 'Đã hết hạn sử dụng', lots.filter((l) => l.con < 0)], ['gan', 'Sắp hết hạn', 'Sắp hết hạn sử dụng', lots.filter((l) => l.con >= 0 && l.con <= HAN)]]) {
    const moi = ds.filter((l) => !daNhac.has(`${ma}:${l.id}:${l.han}`)); if (!moi.length) continue; const cau = (l) => `${l.ten} ${so(l.ton)} cái, hạn ${ymd(l.han)}`;
    rows.push({ loai: 'hang', nhom, ten: `${ten}: ${moi.length} lô`, chu: ke(moi.map(cau), 5), gon: ke(moi.map(cau), 2), href: `/han-dung?loc=${ma === 'qua' ? 'het' : 'sap'}` }); nho.push(...moi.map((l) => `${ma}:${l.id}:${l.han}`));
  }
  for (const o of await db('orders').where({ status: 'completed' }).whereNotIn('payment_status', ['paid', 'refunded']).orderBy('id')) {
    const n = tt.conNo(o); const xong = toDate(o.completed_at); if (!n || !xong || cach(ngayVN(xong), nay) < NO || daNhac.has(`no:${o.id}`)) continue;
    rows.push({ loai: 'no', nhom: 'Khách chưa trả đủ', ten: `Chưa trả đủ: ${o.customer_name}`, chu: `Còn nợ ${so(n)}, giao xong ngày ${ymd(ngayVN(xong))}${o.phone ? ` · ${o.phone}` : ''}`, gon: `${o.customer_name} ${so(n)}`, href: `/don-hang/${o.id}` }); nho.push(`no:${o.id}`);
  }
  return { rows, nho, du };
}
const viecMai = async (nay = todayVN()) => ({ rows: (await lichGiao(await soKho())).filter((e) => cach(nay, e.ngay) === 1).map((e) => ({ ...dongGiao(e, 'Mai giao', 'Mai giao', true), gon: [`${khach(e)} ${so(e.sl)} hộp`, tienNo(e.o), [e.nhan, e.dt].filter(Boolean).join(' ').slice(0, 100), e.dc.slice(0, 60)].filter(Boolean).join(', ') })), nho: [], du: [] });

/** Gộp nhiều việc thành một tin: mỗi nhóm một dòng; tin chiều thì mỗi đơn một dòng. */
const GOP = {
  sang: (ds) => { const m = new Map(); for (const x of ds) m.set(x.nhom, [...(m.get(x.nhom) || []), `${x.gon}${x.tien ? ` (${x.gonTien})` : ''}`]); return { ten: 'Việc hôm nay', chu: [...m].map(([k, v]) => `${k}: ${v.slice(0, 4).join(', ')}${v.length > 4 ? ` và ${v.length - 4} việc khác` : ''}`).join('\n') }; },
  mai: (ds) => ({ ten: `Mai giao ${ds.length} đơn`, chu: ds.map((x) => x.gon).join('\n') }),
};
/** Làm một buổi. Lỗi giữa chừng thì bỏ dấu để phút sau làm lại. */
async function buoi(ma, nay = todayVN()) {
  const khoa = `${ma}:${nay}`; if (!(await danhDau(khoa))) return null; let r;
  try { r = await (ma === 'sang' ? viecSang(nay) : viecMai(nay)); } catch (e) { await db('da_nhac').where({ khoa }).del(); throw e; }
  if (r.du.length) await db('da_nhac').whereIn('khoa', r.du).del(); for (const x of r.nho) await danhDau(x);
  await db('da_nhac').where((q) => q.where('khoa', 'like', 'sang:%').orWhere('khoa', 'like', 'mai:%')).where('khoa', '!=', khoa).where('created_at', '<', new Date(Date.now() - 7 * 86400000)).del();
  await tb.ghiGop(r.rows, GOP[ma]); return r.rows;
}
const gioVN = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });
/** Giờ này phải làm buổi nào. Quá buổi thì thôi, không gửi giữa đêm. */
const buoiNao = (luc = new Date()) => { const g = gioVN.format(luc); return g >= '07:30' && g < '12:00' ? 'sang' : g >= '17:00' && g < '21:00' ? 'mai' : null; };
function batDau() {
  let dang = false; const chay = async () => { const b = buoiNao(); if (!b || dang) return; dang = true; try { await buoi(b); } catch (e) { console.error('[nhắc việc]', e.message); } dang = false; };
  setTimeout(chay, 15000).unref(); setInterval(chay, CHU_KY).unref();
}

/** Đơn vừa tạo mà kho không đủ: báo tổng phải mua thêm của các hàng trong đơn. Làm sau khi đơn đã lưu, không bắt người bán chờ. */
const thieuCho = (o) => tb.sau(async () => {
  const { nc, theo } = await soKho(); const ids = new Set((await db('order_items').where({ order_id: o.id }).whereNotNull('product_id').pluck('product_id')).filter((id) => !theo.get(id)?.coCT));
  for (const c of nc.can) if (c.order_id === o.id) for (const m of c.ct.ds) ids.add(m.id);
  const thieu = [...ids].map((id) => theo.get(id)).filter((h) => h?.thieu > 0); if (!thieu.length) return;
  await tb.ghi('hang', { ten: `Thiếu hàng cho đơn: ${o.customer_name}`, chu: `Cần thêm ${ke(thieu.map((h) => `${so(h.thieu)} ${h.name}`), 8)}`, href: thieu.some((h) => h.loai === 'mon') ? '/can-mua' : `/don-hang/${o.id}` });
});
module.exports = { batDau, buoi, buoiNao, thieuCho };
