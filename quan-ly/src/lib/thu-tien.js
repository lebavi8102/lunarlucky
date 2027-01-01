/**
 * Thu tiền từng đợt + công nợ + lãi từng đơn (23/12/2026).
 * Số đã thu lấy từ chính đơn (payment_status + deposit_amount) nên mọi trang luôn khớp;
 * bảng thu_tien là lịch sử từng lần trả.
 */
const db = require('../db');
const { money, todayVN, ymd } = require('./format');
const { themLog, awaitingMoney } = require('./orders');
const tb = require('./thong-bao');

/** Tiền đã thực thu. Lưu ý: đơn COD "pending" có deposit_amount là số CẦN cọc, chưa phải đã thu. */
function daThu(o) {
  if (o.payment_status === 'paid') return Number(o.total);
  return o.payment_status === 'deposit' ? Math.min(Number(o.total), Number(o.deposit_amount) || 0) : 0;
}
const conNo = (o) => (o.status === 'cancelled' || o.payment_status === 'refunded' ? 0 : Math.max(0, Number(o.total) - daThu(o)));


const baoThu = (o, tien, no, href, by) => tb.ghi('thu', { ten: `Khách trả tiền: ${o.customer_name}`, chu: `${tb.so(tien)}, ${no ? `còn nợ ${tb.so(no)}` : 'hết nợ'}`, href, by });
/** Ghi khách trả thêm 1 khoản. im: khoản trong lần thu gộp nhiều đơn, báo chung một lần. */
async function thu(orderId, { amount, paidOn, method, note, im = false }, by) {
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Ghi số tiền khách trả.' };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(paidOn || '')) ? paidOn : todayVN();
  if (day > todayVN()) return { error: 'Ngày thu không được ở tương lai.' };
  const r = await db.transaction((trx) => ghiThu(trx, orderId, { amount, day, method, note }, by));
  if (r.error) return r; if (!im) await baoThu(r.order, amount, r.conLai, `/don-hang/${r.order.id}`, by);
  return { conLai: r.conLai, code: r.order.code };
}
async function ghiThu(trx, orderId, { amount, day, method, note }, by) {
  const o = await trx('orders').where({ id: orderId }).modify((q) => db.isMysql && q.forUpdate()).first();
  if (!o) return { error: 'Không tìm thấy đơn.' };
  const khoa = await require('./khoa-so').chan(trx, day); if (khoa) return { error: khoa };
  const no = conNo(o);
  if (!no) return { error: 'Đơn này không còn nợ (đã thu đủ, đã hủy hoặc đã hoàn tiền).' };
  if (amount > no) return { error: `Khách chỉ còn nợ ${money(no)}, không ghi ${money(amount)} được.` };
  await trx('thu_tien').insert({ order_id: o.id, amount, paid_on: day, method: method === 'cash' ? 'cash' : 'bank', note: String(note || '').trim().slice(0, 200) || null, created_by: by || null });
  const tong = daThu(o) + amount;
  const du = tong >= Number(o.total);
  const text = `Thu ${money(amount)} (${ymd(day)}), còn nợ ${money(no - amount)}`;
  // Đổi trong khóa: 2 người cùng thu thì người sau thấy đúng số còn nợ
  await trx('orders').where({ id: o.id }).update({ payment_status: du ? 'paid' : 'deposit', deposit_amount: du ? daThu(o) : tong, theo_web: false,
    ...(du ? { paid_at: new Date() } : {}), ...(!du && !o.deposit_paid_at ? { deposit_paid_at: new Date() } : {}), ...(o.status === 'new' ? { status: 'confirmed' } : {}),
    handled_log: themLog(o, text, by), updated_at: new Date() });
  return { order: o, du, conLai: no - amount };
}

/** Xóa 1 lần thu ghi nhầm → trả lại số nợ. */
async function xoaThu(id, by) {
  const r = await db.transaction(async (trx) => {
    const t = await trx('thu_tien').where({ id }).modify((q) => db.isMysql && q.forUpdate()).first();
    if (!t) return { error: 'Không tìm thấy lần thu này.' };
    const khoa = await require('./khoa-so').chan(trx, t.paid_on); if (khoa) return { error: khoa };
    const o = await trx('orders').where({ id: t.order_id }).modify((q) => db.isMysql && q.forUpdate()).first();
    if (o.payment_status === 'refunded') return { error: 'Đơn đã hoàn tiền, không xóa lần thu được.' };
    if (await require('./tra-hang').coPhieu(o.id, trx)) return { error: 'Đơn có phiếu trả hàng, hủy phiếu trả trước rồi mới xóa lần thu.' };
    // Xóa trước: bấm 2 lần thì lần sau không trừ tiền nữa
    if (!(await trx('thu_tien').where({ id }).del())) return { error: 'Lần thu này đã được xóa.' };
    const con = Math.max(0, daThu(o) - Number(t.amount));
    await trx('orders').where({ id: o.id }).update({
      payment_status: con ? 'deposit' : 'pending', deposit_amount: con, theo_web: false, paid_at: null, ...(con ? {} : { deposit_paid_at: null }),
      handled_log: themLog(o, `Xóa lần thu ${money(t.amount)} ghi nhầm`, by), updated_at: new Date(),
    });
    await require('./nhat-ky').xoa(trx, { loai: 'thu_tien', nhom: 'tien', ten: `${o.customer_name} (${o.code})`, viec: `Xóa lần thu ${money(t.amount)} ngày ${ymd(t.paid_on)}`, href: `/don-hang/${o.id}`, cu: { thu_tien: [t] }, by });
    return { orderId: o.id, amount: t.amount };
  });
  return r;
}

/** Các lần thu của đơn + phần đã thu mà không ghi ở đây (tiền web đã nhận). */
async function lichSu(order) {
  const rows = await db('thu_tien').where({ order_id: order.id }).orderBy('paid_on').orderBy('id');
  const hoan = Number((await db('tra_hang').where({ order_id: order.id, da_huy: false }).sum({ n: 'hoan' }).first()).n) || 0;
  const khac = daThu(order) + hoan - rows.reduce((t, r) => t + Number(r.amount), 0);
  return { rows, khac, daThu: daThu(order), conNo: conNo(order) };
}

const soDt = (p) => String(p || '').replace(/\D/g, '').replace(/^84/, '0');

/** Gắn số hộp, giá vốn, sỉ/lẻ cho danh sách đơn. */
async function gan(orders) {
  const minSi = await require('./gia-von').siTu();
  const by = new Map(orders.map((o) => [o.id, { qty: 0, qtyTra: 0, von: 0, thieuVon: false }]));
  const ids = [...by.keys()];
  const tra = await require('./tra-hang').daTra(ids); const coCT = new Set(await db('cong_thuc').distinct('product_id').pluck('product_id'));
  const ks = require('./khoa-so'); const den = await ks.den(); const khoa = new Set(den ? orders.filter((o) => o.status === 'completed' && ks.ngayXong(o) <= den).map((o) => o.id) : []); // đã khóa sổ thì không mượn giá nhập điền về sau
  for (let i = 0; i < ids.length; i += 500) {
    const items = await db('order_items as i').leftJoin('products as p', 'p.id', 'i.product_id').whereIn('i.order_id', ids.slice(i, i + 500))
      .select('i.id', 'i.order_id', 'i.product_id', 'i.qty', 'i.unit_cost', 'p.cost_price');
    for (const it of items) {
      const x = by.get(it.order_id);
      const c = it.unit_cost ?? (coCT.has(it.product_id) || khoa.has(it.order_id) ? null : it.cost_price); // hộp có công thức không mượn giá nhập nguyên hộp
      x.qty += Number(it.qty);
      const t = tra.get(it.id) || { qty: 0, kho: 0 };
      x.qtyTra += t.qty;
      x.von += (Number(c) || 0) * (Number(it.qty) - t.kho); // hàng trả bị hỏng vẫn mất vốn
      if (c == null) x.thieuVon = true;
    }
  }
  const vat = await require('./vat').cuaDon(orders); // đơn có xuất hóa đơn VAT: lãi là số còn lại sau khi đóng thuế
  return orders.map((o) => {
    const x = by.get(o.id); const v = vat.get(o.id) || null;
    // Tiền bán − tiền vốn − thuế = lãi. Đơn thu riêng phí VAT: có tính thuế thì khoản phí đó cũng là tiền khách trả
    const thu = Number(o.subtotal) - Number(o.discount) + (Number(o.adjustment) || 0) + Number(o.shipping_fee) + (v ? Number(o.vat_fee) || 0 : 0);
    const thue = v ? v.nop : 0;
    return { ...o, ...x, qty: x.qty - x.qtyTra, si: x.qty >= minSi, doanhThu: thu, vat: v, thue, lai: thu - x.von - thue, daThu: daThu(o), no: conNo(o) };
  });
}

// Đơn web quay lại chờ tiền thì chưa tính là bán hay nợ
const tinh = (o) => o.status !== 'cancelled' && o.payment_status !== 'refunded' && !(o.status === 'new' && awaitingMoney(o));

/** Khách hàng gom theo số điện thoại: tổng bán, đã trả, nợ hiện tại. Khách lẻ không có số gom chung 1 dòng. Thông tin ghi trong sổ khách được ưu tiên hơn trong đơn. */
async function khachHang() {
  const [tat, so] = await Promise.all([db('orders').orderBy('id'), db('khach_hang').orderBy('id')]);
  const orders = tat.filter(tinh); const coDon = new Set(tat.map((o) => soDt(o.phone) || 'le'));
  const map = new Map();
  for (const o of orders) {
    const k = soDt(o.phone) || 'le';
    const c = map.get(k) || { key: k, ten: '', phone: o.phone, don: 0, tongBan: 0, daThu: 0, no: 0, noDaGiao: 0 };
    c.ten = k === 'le' ? 'Khách lẻ' : o.customer_name;
    c.address = o.address; c.province = o.province; c.cuoi = o.created_at;
    c.don += 1; c.tongBan += Number(o.total); c.daThu += daThu(o); c.no += conNo(o);
    if (o.status === 'completed') c.noDaGiao += conNo(o);
    map.set(k, c);
  }
  for (const s of so) {
    const c = map.get(s.khoa) || { key: s.khoa, don: 0, tongBan: 0, daThu: 0, no: 0, noDaGiao: 0 };
    map.set(s.khoa, { ...c, id: s.id, ten: s.ten, phone: s.phone, address: s.address || c.address, province: s.province || c.province, mst: s.mst, note: s.note });
  }
  return [...map.values()].map((c) => ({ ...c, coDon: coDon.has(c.key) })).sort((a, b) => b.no - a.no || b.tongBan - a.tongBan || (b.id || 0) - (a.id || 0));
}

async function donCuaKhach(key) {
  const all = (await db('orders').orderBy('id', 'desc')).filter((o) => (soDt(o.phone) || 'le') === key);
  return gan(all);
}

/** Thu nợ 1 khách: tự chia vào đơn đã giao trước, rồi đơn cũ trước. */
async function thuNo(key, { amount, paidOn, method, note }, by) {
  if (key === 'le') return { error: 'Khách lẻ không có số điện thoại: mở từng hóa đơn để thu.' };
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Ghi số tiền khách trả.' };
  const ds = (await donCuaKhach(key)).filter((o) => tinh(o) && o.no > 0)
    .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || a.id - b.id);
  const tong = ds.reduce((t, o) => t + o.no, 0);
  if (amount > tong) return { error: `Khách chỉ còn nợ ${money(tong)}, không ghi ${money(amount)} được.` };
  let con = amount;
  const chia = [];
  for (const o of ds) {
    if (!con) break;
    const x = Math.min(con, o.no);
    const r = await thu(o.id, { amount: x, paidOn, method, note, im: true }, by);
    if (r.error && chia.length) await baoThu(o, amount - con, tong - amount + con, `/khach-hang/${encodeURIComponent(key)}`, by);
    if (r.error) return { error: `${chia.length ? `Mới ghi được ${money(amount - con)} (${chia.join(', ')}). ` : ''}Đơn ${o.code}: ${r.error}` };
    con -= x;
    chia.push(`${o.code} ${money(x)}`);
  }
  await baoThu(ds[0], amount, tong - amount, `/khach-hang/${encodeURIComponent(key)}`, by);
  return { chia, conNo: tong - amount };
}

/** Số liệu bán hàng từ → đến (YYYY-MM-DD, giờ VN): chỉ đơn đã giao xong, tính vào ngày giao xong. Tiền cọc và đơn chưa giao không tính. */
async function baoCao(from, to) {
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + 86400000);
  const { toDate } = require('./format');
  // Đơn cũ từ web có thể thiếu giờ giao xong → lấy ngày hẹn giao, không có nữa thì ngày đặt
  const ngayXong = (o) => toDate(o.completed_at) || (o.delivery_date ? new Date(`${o.delivery_date}T00:00:00+07:00`) : toDate(o.created_at));
  // SQLite (máy local) lưu ngày giờ dạng chữ nên không so sánh ngày bằng câu truy vấn được → lọc lại bằng toDate
  const trongKy = await db('orders').where({ status: 'completed' }).modify((q) => db.isMysql && q.where((w) => w.whereNull('completed_at').orWhere((x) => x.where('completed_at', '>=', start).andWhere('completed_at', '<', end))));
  const rows = await gan(trongKy.filter((o) => { const t = ngayXong(o); return t >= start && t < end && tinh(o); }).sort((a, b) => ngayXong(b) - ngayXong(a) || b.id - a.id));
  const cong = (ds) => ds.reduce((t, o) => ({ don: t.don + 1, qty: t.qty + o.qty, doanhThu: t.doanhThu + o.doanhThu, von: t.von + o.von, lai: t.lai + o.lai, no: t.no + o.no, thue: t.thue + o.thue }), { don: 0, qty: 0, doanhThu: 0, von: 0, lai: 0, no: 0, thue: 0 });
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const ngay = new Map();
  for (let t = start.getTime(); t < end.getTime(); t += 86400000) ngay.set(dayKey.format(new Date(t)), 0);
  for (const o of rows) { const k = dayKey.format(ngayXong(o)); ngay.set(k, (ngay.get(k) || 0) + o.doanhThu); }
  const hang = new Map();
  const ids = rows.map((o) => o.id);
  const tra = await require('./tra-hang').daTra(ids);
  for (let i = 0; i < ids.length; i += 500) {
    for (const it of await db('order_items').whereIn('order_id', ids.slice(i, i + 500)).select('id', 'name', 'qty', 'price', 'line_total')) {
      const h = hang.get(it.name) || { ten: it.name, qty: 0, tien: 0 };
      const t = tra.get(it.id)?.qty || 0;
      h.qty += Number(it.qty) - t; h.tien += Number(it.line_total) - t * Number(it.price); hang.set(it.name, h);
    }
  }
  return {
    rows, tong: cong(rows), si: cong(rows.filter((o) => o.si)), le: cong(rows.filter((o) => !o.si)), thieuVon: rows.filter((o) => o.thieuVon).length,
    ngay: [...ngay].map(([k, v]) => ({ ngay: k, tien: v })), hang: [...hang.values()].sort((a, b) => b.tien - a.tien),
  };
}

/** Đơn đang làm, chưa giao xong: lãi tạm tính, không cộng vào báo cáo. */
const chuaGiao = async () => gan((await db('orders').whereNotIn('status', ['completed', 'cancelled']).orderBy('id', 'desc')).filter(tinh));
/** Cộng lãi, vốn, thuế của nhiều đơn đã qua gan(); đơn thiếu giá nhập thì chưa biết lãi nên không cộng lãi. */
const congLai = (ds) => ds.filter(tinh).reduce((t, o) => ({ don: t.don + 1, doanhThu: t.doanhThu + o.doanhThu, von: t.von + o.von, thue: t.thue + o.thue, lai: t.lai + (o.thieuVon ? 0 : o.lai), thieu: t.thieu + (o.thieuVon ? 1 : 0) }), { don: 0, doanhThu: 0, von: 0, thue: 0, lai: 0, thieu: 0 });

module.exports = { chuaGiao, congLai, soDt, daThu, conNo, themLog, tinh, thu, ghiThu, xoaThu, lichSu, gan, khachHang, donCuaKhach, thuNo, baoCao };
