/** Khóa sổ: từ ngày khóa trở về trước không ai thêm, sửa, xóa tiền, đơn đã giao hay phiếu nhập được, nên số của tháng đã chốt không đổi nữa. Chỉ chủ khóa và mở.
 *  Ngày khóa luôn là ngày cuối của một tháng đã qua, nên việc ghi hôm nay không bao giờ bị chặn. */
const db = require('../db');
const { todayVN, toDate, ymd } = require('./format');

const ngayVN = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(toDate(v));
/** Khóa tới hết ngày nào; '' = chưa khóa. Đang trong giao dịch thì đưa trx vào q. */
const den = async (q = db) => (await q('settings').where({ key: 'khoa_so' }).first('value'))?.value || '';
const thang = (d) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;
const loi = (d) => `Sổ đã khóa đến hết ${ymd(d)}, không sửa được. Cần sửa thì chủ cửa hàng mở khóa trong Cài đặt, mục Khóa sổ.`;
/** Có ngày nào nằm trong phần đã khóa thì trả câu báo, không thì null. */
async function chan(q, ...ngay) { const d = await den(q); return d && ngay.some((n) => n && n <= d) ? loi(d) : null; }
/** Ngày mà báo cáo tính cho đơn đã giao xong (giống lib/thu-tien.js baoCao). */
const ngayXong = (o) => (o.completed_at ? ngayVN(o.completed_at) : o.delivery_date || ngayVN(o.created_at));
const chanDon = (q, o) => (o && o.status === 'completed' ? chan(q, ngayXong(o)) : null);
/** Ngày đầu tiên còn mở: khoản của bot hay web về muộn thì ghi vào ngày này, tháng đã khóa giữ nguyên. */
const ngayMo = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10);

/** Hộp không có công thức đang mượn giá nhập hiện tại của mẫu: ghi luôn giá đó vào đơn, để sau này đổi giá mẫu thì lãi tháng đã khóa không đổi theo. */
async function chotVon(d) {
  const ct = new Set(await db('cong_thuc').distinct('product_id').pluck('product_id'));
  const rows = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id').join('products as p', 'p.id', 'i.product_id').where('o.status', 'completed').whereNull('i.unit_cost').whereNotNull('p.cost_price').select('i.id', 'i.product_id', 'p.cost_price', 'o.completed_at', 'o.delivery_date', 'o.created_at');
  const chon = rows.filter((r) => !ct.has(r.product_id) && ngayXong(r) <= d); if (chon.length) await db.transaction(async (trx) => { for (const r of chon) await trx('order_items').where({ id: r.id }).whereNull('unit_cost').update({ unit_cost: r.cost_price }); });
}

const cuoiThang = (t) => new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0)).toISOString().slice(0, 10);
const thangTruoc = (t) => new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
/** t: 'YYYY-MM' đã qua. khoa: khóa tới hết tháng này; false: mở tháng này và các tháng sau nó. → { den } hoặc { error } */
async function dat(t, khoa) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(t)) || t >= todayVN().slice(0, 7)) return { error: 'Chỉ khóa được tháng đã qua.' };
  const cu = await den(); if (khoa ? cu >= cuoiThang(t) : !cu || cu < cuoiThang(t)) return { error: khoa ? `Tháng ${thang(t)} đã khóa rồi.` : `Tháng ${thang(t)} đang mở.` };
  const truoc = thangTruoc(t); const dau = await require('./bao-cao-thang').thangDau(); if (khoa && (!dau || t < dau)) return { error: `Tháng ${thang(t)} chưa có đơn hay thu chi nào.` };
  const moi = khoa ? cuoiThang(t) : dau && truoc >= dau ? cuoiThang(truoc) : ''; // mở tới tháng đầu tiên có sổ thì bỏ khóa hẳn
  if (khoa) await chotVon(moi); await require('./settings').save({ khoa_so: moi }); return { den: moi, cu };
}
module.exports = { den, chan, chanDon, ngayXong, ngayVN, ngayMo, dat, cuoiThang, thangTruoc, thang };
