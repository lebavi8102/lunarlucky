/** Đơn hàng: đọc, đổi trạng thái, sửa thông tin giao, điều chỉnh tiền. Sửa ở đây rồi thì đơn thôi cập nhật theo web. */
const db = require('../db');
const { money, ymd } = require('./format');
const tb = require('./thong-bao');

const ORDER_STATUS = { new: 'Mới', confirmed: 'Đã xác nhận', packing: 'Đang đóng gói', shipping: 'Đang giao', completed: 'Hoàn thành', cancelled: 'Đã hủy' };
const PAYMENT_STATUS = { pending: 'Chưa thanh toán', deposit: 'Đã cọc', paid: 'Đã thanh toán', refunded: 'Đã hoàn tiền' };
const DOI = { confirmed: ['shipping', 'cancelled'], shipping: ['new', 'confirmed', 'packing', 'completed'], completed: ['new', 'confirmed', 'packing', 'shipping'], cancelled: ['new', 'confirmed', 'packing', 'shipping', 'completed'] };

/** Đơn web còn chờ chuyển khoản / chờ cọc: chưa chắc là bán. deposit_amount của đơn COD chưa trả là số CẦN cọc. */
const awaitingMoney = (o) => o.status !== 'cancelled' && o.payment_status === 'pending' && (o.payment_method === 'bank' || Number(o.deposit_amount) > 0);

async function loadOrder(id) {
  const order = Number(id) ? await db('orders').where({ id: Number(id) }).first() : null;
  return order ? { order, items: await db('order_items').where({ order_id: order.id }).orderBy('id') } : null;
}

const logTime = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()).replace(',', '');
const themLog = (o, text, by) => [o.handled_log, `${logTime()} · ${text}${by ? ` · ${by}` : ''}`].filter(Boolean).join('\n').split('\n').slice(-30).join('\n');

/** Khóa đơn, chạy f(trx, đơn) → { error } hoặc { sua, ...} rồi lưu. cung: ghi chung giao dịch đang mở. */
const loiND = (chu) => Object.assign(new Error(chu), { nguoiDung: true });
/** Đơn đã giao trong tháng khóa sổ: không đổi tiền, thuế, trạng thái, ngày giao xong. Tên, địa chỉ, tiền khách trả hôm nay thì vẫn ghi được. */
const DOI_SO = ['status', 'completed_at', 'total', 'subtotal', 'discount', 'adjustment', 'shipping_fee', 'vat_fee', 'xuat_vat'];
async function soatKhoa(trx, o, sua) {
  const ks = require('./khoa-so'); const moi = { ...o, ...sua }; const dong = [...DOI_SO, ...(o.completed_at ? [] : ['delivery_date'])].some((k) => k in sua && String(sua[k] ?? '') !== String(o[k] ?? ''));
  const loi = dong && (await ks.chanDon(trx, o) || await ks.chanDon(trx, moi)); if (loi) throw loiND(loi);
}
const suaDon = (id, f, cung = null) => (cung ? (g) => g(cung) : (g) => db.transaction(g).catch((e) => { if (e.nguoiDung) return { error: e.message }; throw e; }))(async (trx) => {
  const o = await trx('orders').where({ id }).modify((q) => db.isMysql && q.forUpdate()).first();
  if (!o) return { error: 'Không tìm thấy đơn.' };
  const r = await f(trx, o);
  if (r.error || !r.sua) return r;
  await soatKhoa(trx, o, r.sua);
  await trx('orders').where({ id }).update({ ...r.sua, theo_web: false, updated_at: new Date() });
  return r;
});

const soHop = async (id) => Number((await db('order_items').where({ order_id: id }).sum({ n: 'qty' }).first()).n) || 0;
const baoXong = async (o, by) => { const no = require('./thu-tien').conNo(o); await tb.ghi('don', { ten: `Giao xong: ${o.customer_name}`, chu: `${tb.so(await soHop(o.id))} hộp, ${no ? `còn nợ ${tb.so(no)}` : 'đã trả đủ'}`, href: `/don-hang/${o.id}`, by }); };
const baoDoiNgay = (o, tu, den, by, dot) => tb.ghi('don', { ten: `Đổi ngày giao: ${o.customer_name}${dot ? ` (đợt ${dot})` : ''}`, chu: `${tu ? `Từ ${ymd(tu)} ` : ''}sang ${den ? ymd(den) : 'chưa có ngày'}`.replace(/^s/, 'S'), href: `/don-hang/${o.id}`, by });

/** hoan: hủy đơn và đã đưa lại tiền cho khách. */
async function doiTrangThai(id, status, o = {}) {
  const r = await doiTT(id, status, o); if (r.error) return r;
  if (status === 'completed') await baoXong(r.don, o.by);
  if (status === 'cancelled') { const daThu = require('./thu-tien').daThu(r.don); await tb.ghi('don', { ten: `Hủy đơn: ${r.don.customer_name}`, chu: [`${tb.so(await soHop(id))} hộp${r.don.delivery_date ? `, hẹn giao ${ymd(r.don.delivery_date)}` : ''}`, daThu && (o.hoan ? `đã trả lại khách ${tb.so(daThu)}` : `khách đã trả ${tb.so(daThu)}, chưa trả lại`)].filter(Boolean).join(' · '), href: `/don-hang/${id}`, by: o.by }); }
  return r;
}
/** luc: giờ giao xong thật, bấm muộn vẫn tính đúng ngày giao. */
const doiTT = (id, status, { by, hoan = false, luc = null } = {}, cung = null) => suaDon(id, async (trx, o) => {
  if (!DOI[status] || !DOI[status].includes(o.status)) return { error: `Đơn đang "${ORDER_STATUS[o.status]}", không chuyển sang "${ORDER_STATUS[status] || status}" được.` };
  if (o.payment_status === 'refunded') return { error: 'Đơn đã hoàn tiền, không đổi trạng thái được.' };
  if (['shipping', 'completed'].includes(status)) {
    const g = await require('./giao').xem(id, trx); // đơn chia đợt: hàng đi theo từng đợt, không đi cả đơn
    if (g.dot.length && status === 'shipping') return { error: 'Đơn này giao nhiều đợt: bấm "Đã giao" hoặc "Chưa giao" ở từng đợt.' };
    if (g.dot.length && g.da < g.tong) return { error: `Đơn này giao nhiều đợt, còn ${g.tong - g.da} hộp chưa giao.` };
  }
  if (o.status === 'completed' && status === 'shipping' && await require('./tra-hang').coPhieu(id, trx)) return { error: 'Đơn có phiếu trả hàng, hủy phiếu trả trước.' };
  const daThu = require('./thu-tien').daThu(o);
  const tra = status === 'cancelled' && hoan && daThu > 0;
  return { don: o, sua: { status, completed_at: status === 'completed' ? luc || new Date() : null, ...(tra ? { payment_status: 'refunded', hoan_luc: new Date(), hoan_tien: daThu } : {}), handled_log: themLog(o, `${ORDER_STATUS[status]}${luc ? `, giao ngày ${ymd(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(luc))}` : ''}${tra ? `, đã trả lại khách ${money(daThu)}` : ''}`, by) } };
}, cung);

const hoanTien = (id, by) => suaDon(id, async (trx, o) => {
  const daThu = require('./thu-tien').daThu(o);
  if (o.status !== 'cancelled' || !daThu) return { error: 'Chỉ hoàn tiền được cho đơn đã hủy mà khách đã trả tiền.' };
  return { sua: { payment_status: 'refunded', hoan_luc: new Date(), hoan_tien: daThu, handled_log: themLog(o, `Đã trả lại khách ${money(daThu)}`, by) } };
});

const TRUONG = { customer_name: 'tên khách', phone: 'số điện thoại', address: 'địa chỉ', province: 'khu vực', delivery_date: 'ngày giao', note: 'ghi chú' };
async function suaThongTin(id, moi, by) { const r = await suaTT(id, moi, by); if (r.tuNgay !== undefined) await baoDoiNgay(r.don, r.tuNgay, r.sua.delivery_date, by); return r; }
const suaTT = (id, moi, by) => suaDon(id, async (trx, o) => {
  if (!moi.customer_name) return { error: 'Ghi tên khách.' };
  if (!moi.phone && require('./thu-tien').conNo(o)) return { error: 'Khách còn nợ thì phải có số điện thoại.' };
  if (await trx('giao_dot').where({ order_id: id, da_giao: false }).first('id')) moi = { ...moi, delivery_date: o.delivery_date }; // ngày giao theo đợt sắp tới
  const doi = Object.keys(TRUONG).filter((k) => String(o[k] || '') !== String(moi[k] || ''));
  if (!doi.length) return {};
  return { ...(doi.includes('delivery_date') ? { don: { ...o, customer_name: moi.customer_name }, tuNgay: o.delivery_date || '' } : {}), sua: { ...Object.fromEntries(doi.map((k) => [k, moi[k] || null])), handled_log: themLog(o, `Sửa ${doi.map((k) => (k === 'delivery_date' ? `ngày giao ${ymd(o[k])} → ${ymd(moi[k])}` : TRUONG[k])).join(', ')}`, by) } };
});

/** Cộng thêm / bớt tiền của đơn sau khi đã đặt (khách đổi món, thương lượng lại). */
const dieuChinh = (id, { soTien, lyDo }, by) => suaDon(id, async (trx, o) => {
  if (o.status === 'cancelled' || o.payment_status === 'refunded') return { error: 'Đơn đã hủy hoặc đã hoàn tiền, không sửa tiền được.' };
  if (await require('./tra-hang').coPhieu(id, trx)) return { error: 'Đơn có phiếu trả hàng, hủy phiếu trả trước rồi mới sửa tiền.' };
  if (!Number.isInteger(soTien) || Math.abs(soTien) > 1000000000) return { error: 'Số tiền không hợp lệ.' };
  if (soTien && !lyDo) return { error: 'Ghi lý do điều chỉnh.' };
  const hang = Number(o.subtotal) - Number(o.discount) + soTien;
  if (hang < 0) return { error: 'Bớt nhiều hơn tiền hàng.' };
  const vat_fee = o.vat_fee ? Math.round(hang * Number(o.vat_fee_percent || 0) / 100) : 0;
  const total = hang + Number(o.shipping_fee) + vat_fee; const daThu = require('./thu-tien').daThu(o);
  if (daThu > total) return { error: `Khách đã trả ${money(daThu)}, nhiều hơn tổng mới ${money(total)}.` };
  return { total, sua: { adjustment: soTien, adjustment_note: soTien ? lyDo : null, vat_fee, ...require('./tra-hang').tienDon(o, total, daThu), handled_log: themLog(o, `Điều chỉnh tiền (${lyDo || 'bỏ điều chỉnh'}): ${money(o.total)} → ${money(total)}`, by) } };
});

module.exports = { ORDER_STATUS, PAYMENT_STATUS, awaitingMoney, loadOrder, themLog, suaDon, soatKhoa, baoXong, baoDoiNgay, doiTrangThai, doiTT, hoanTien, suaThongTin, dieuChinh };
