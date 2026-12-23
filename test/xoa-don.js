/**
 * Kiểm thử xóa đơn: kho, mã giảm giá, giao dịch ngân hàng, đơn có tiền, đơn đã chốt đối soát.
 * Chạy: node test/xoa-don.js (chỉ với database local)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const db = require('../src/db');

if (db.isMysql && !process.env.ALLOW_REMOTE) {
  console.error('Test này tạo/xóa dữ liệu thử — chỉ chạy với database local.');
  process.exit(1);
}
// Không gửi gì ra ngoài khi thử: chỉ ghi lại lời gọi
const notify = require('../src/lib/notify');
const tele = [];
const mails = [];
notify.tgApi = async (m, d) => { tele.push([m, Number(d.message_id)]); return {}; };
notify.sendMail = async (m) => { mails.push(m); };
const { deleteOrder } = require('../src/lib/orders');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fails++; };

(async () => {
  await db.migrate.latest();
  const p = await db('products').first();
  const stock = async () => { const r = await db('products').where({ id: p.id }).first('stock', 'sold'); return [r.stock, r.sold]; };
  await db('products').where({ id: p.id }).update({ stock: 10, sold: 5 });
  await db('coupons').where({ code: 'XOATHU' }).del();
  await db('coupons').insert({ code: 'XOATHU', type: 'fixed', value: 1000, used_count: 3 });
  const used = async () => (await db('coupons').where({ code: 'XOATHU' }).first()).used_count;
  let n = 0;
  async function make(over = {}) {
    const code = `LNXOATHU${Date.now() % 100000}${n++}`;
    await db('orders').insert({
      code, customer_name: 'Thử', phone: '0900000001', email: 'thu@example.com', address: 'x', province: 'Hà Nội', delivery_date: '2031-01-15',
      payment_method: 'bank', payment_status: 'pending', status: 'new', subtotal: 1000, discount: 0, shipping_fee: 0, vat_fee: 0, total: 1000, ...over,
    });
    const o = await db('orders').where({ code }).first();
    await db('order_items').insert({ order_id: o.id, product_id: p.id, name: p.name, price: 500, qty: 2, line_total: 1000 });
    return o;
  }
  const con = async (o) => [Number((await db('orders').where({ id: o.id }).count({ n: '*' }))[0].n), Number((await db('order_items').where({ order_id: o.id }).count({ n: '*' }))[0].n)].join();

  const giu = await make();
  const a = await make({ coupon_code: 'xoathu', tg_chat_id: '-1', tg_message_id: 11, tg_ship_chat_id: '-1', tg_ship_message_id: 12 });
  const r = await deleteOrder(a.id, { by: 'Thử' });
  ok(r.order && (await con(a)) === '0,0', 'Xóa đơn chưa trả tiền: mất cả đơn và dòng hàng');
  ok((await stock()).join() === '12,3', 'Trả lại 2 giỏ vào kho, giảm số đã bán');
  ok((await used()) === 2, 'Trả lại lượt mã giảm giá');
  ok(tele.map((x) => x.join(':')).join() === 'deleteMessage:11,deleteMessage:12', 'Gỡ tin đơn và thẻ giao hàng trên Telegram');
  ok(mails.length === 0, 'Không gửi email cho khách');
  ok((await con(giu)) === '1,1', 'Đơn khác giữ nguyên');

  await deleteOrder((await make({ status: 'cancelled' })).id);
  ok((await stock()).join() === '12,3', 'Đơn đã hủy: không cộng kho lần nữa');

  const c = await make({ payment_status: 'paid' });
  await db('bank_transactions').where({ id: 'thu:xoa' }).del();
  await db('bank_transactions').insert({ id: 'thu:xoa', provider: 'thu', amount: 1000, order_id: c.id, result: 'paid' });
  ok((await deleteOrder(c.id)).error && (await deleteOrder(c.id, { confirmCode: 'SAI' })).error && (await con(c)) === '1,1', 'Đơn đã có tiền: thiếu/sai mã thì không xóa');
  ok((await deleteOrder(c.id, { confirmCode: ` ${c.code.toLowerCase()} ` })).order && (await con(c)) === '0,0', 'Gõ đúng mã thì xóa');
  const tx = await db('bank_transactions').where({ id: 'thu:xoa' }).first();
  ok(tx && tx.order_id === null, 'Giao dịch ngân hàng vẫn còn');

  const d = await make({ settlement_id: 9 });
  ok((await deleteOrder(d.id)).error && (await con(d)) === '1,1', 'Đơn đã chốt đối soát: không cho xóa');
  ok((await deleteOrder(99999999)) === null && (await deleteOrder('abc')) === null, 'Đơn không tồn tại → bỏ qua');

  const truoc = (await stock())[0];
  const e = await make();
  const hai = await Promise.all([deleteOrder(e.id), deleteOrder(e.id)]);
  ok(hai.filter(Boolean).length === 1 && (await stock())[0] === truoc + 2, 'Bấm 2 lần cùng lúc: chỉ trả kho 1 lần');

  await db('order_items').whereIn('order_id', [giu.id, d.id]).del();
  await db('orders').whereIn('id', [giu.id, d.id]).del();
  await db('bank_transactions').where({ id: 'thu:xoa' }).del();
  await db('coupons').where({ code: 'XOATHU' }).del();
  await db('products').where({ id: p.id }).update({ stock: p.stock, sold: p.sold });
  console.log(fails ? `\n${fails} mục lỗi` : '\nTất cả đạt');
  await db.destroy();
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
