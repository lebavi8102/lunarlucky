/** Công thức hộp · Đóng hộp · Món cần mua · Hạn sử dụng. */
const express = require('express');
const db = require('../db');
const kho = require('../lib/kho');
const dh = require('../lib/dong-hop');
const lo = require('../lib/lo');
const mau = require('../lib/mau');
const { laNgay } = require('../lib/ky');
const { bao } = require('../lib/bao');
const { duoc } = require('../lib/quyen');
const { todayVN } = require('../lib/format');

const KHONG_GIA = { moi: () => null, lo: () => null };
const layGia = (req) => (duoc(req.user, 'von') ? lo.gia() : KHONG_GIA); // không được xem giá vốn thì trang không nhận số nào

const router = express.Router();
const so = (v) => { const s = String(v ?? '').replace(/[.,\s₫]/g, ''); return s === '' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN; };
const docJson = (v) => { try { return JSON.parse(String(v || '')); } catch (_) { return null; } };
/** Món nhiều màu: dòng tên chung có thêm cac = các màu để chọn. */
const monMap = async () => { const ds = await db('products').where({ loai: 'mon' }).select('id', 'name', 'sku', 'don_vi', 'is_active', 'nhom', 'image_id', 'cha_id', 'mau'); const con = mau.gom(ds.filter((m) => m.is_active)); return new Map(ds.map((m) => [m.id, con.has(m.id) ? { ...m, cac: con.get(m.id) } : m])); };
const tenMon = (m) => (m.cac ? `${m.name} (chưa chọn màu)` : m.name);

/* ---------- Công thức: chuẩn của mẫu, hoặc riêng cho 1 đơn (?don=) ---------- */
router.get('/hang-hoa/:id/cong-thuc', async (req, res, next) => {
  const h = Number(req.params.id) ? await db('products').where({ id: Number(req.params.id), loai: 'hop' }).first() : null; if (!h) return next();
  const don = Number(req.query.don) ? await db('orders').where({ id: Number(req.query.don) }).first('id', 'code', 'customer_name', 'status') : null;
  if (req.query.don && (!don || !dh.CHUA_DI.includes(don.status))) { bao(req, 'error', 'Chỉ đổi món được cho đơn chưa đi giao.'); return res.redirect(don ? `/don-hang/${don.id}` : '/don-hang'); }
  const [ct, gia, mon] = await Promise.all([dh.congThucDon(don && don.id, h.id), layGia(req), monMap()]);
  const dang = new Set(ct ? ct.ds.map((m) => m.id) : []);
  res.render('cong-thuc', { title: `Công thức ${h.name}`, h, don, ct, du: { mon: [...mon.values()].filter((m) => (m.is_active && !m.cac) || dang.has(m.id)).map((m) => ({ id: m.id, ma: m.sku || '', ten: m.name, ...(m.cac ? { cac: m.cac.map((x) => ({ id: x.id, mau: x.mau })) } : {}), dv: m.don_vi || '', nhom: m.nhom || '', anh: m.image_id, gia: gia.moi(m.id) })), ds: ct ? ct.ds : [] } });
});
router.post('/hang-hoa/:id/cong-thuc', async (req, res) => {
  const id = Number(req.params.id) || 0; const orderId = Number(req.body.don) || null; const raw = docJson(req.body.data);
  const cong = duoc(req.user, 'von') ? so(req.body.cong) : ((await dh.congThucDon(orderId, id)) || (await dh.congThucDon(null, id)) || { cong: 0 }).cong; // không thấy công đóng thì giữ nguyên
  const r = !Array.isArray(raw) ? { error: 'Công thức không hợp lệ, thử lại.' } : await dh.luuCongThuc(id, { ds: raw.map((m) => ({ id: Number(m && m.id) || 0, sl: so(m && m.sl) })), cong, orderId });
  bao(req, r.error ? 'error' : 'success', r.error || `Đã lưu công thức ${r.ten}.`);
  res.redirect(r.error ? `/hang-hoa/${id}/cong-thuc${orderId ? `?don=${orderId}` : ''}` : orderId ? `/don-hang/${orderId}` : `/hang-hoa/${id}`);
});

/* ---------- Đóng hộp ---------- */
router.get('/dong-hop', async (req, res) => {
  await kho.dongBoDon();
  const [nc, ds] = await Promise.all([dh.nhuCau(), dh.danhSach()]); const ten = new Map((await db('products').where({ loai: 'hop' }).select('id', 'name')).map((p) => [p.id, p.name]));
  res.render('dong-hop', { title: 'Đóng hộp', can: nc.can.map((x) => ({ ...x, ten: ten.get(x.product_id) })), ds });
});
router.get('/dong-hop/tao', async (req, res) => {
  await kho.dongBoDon();
  const [ct, hop, mon, lots, gia, them, nc] = await Promise.all([dh.congThuc(), db('products').where({ loai: 'hop' }).orderBy('name').select('id', 'name', 'image_id'), monMap(), lo.tonLo(), layGia(req), dh.hanToiThieu(), dh.nhuCau()]);
  const don = Number(req.query.don) ? await db('orders').where({ id: Number(req.query.don) }).first() : null; const sp = Number(req.query.sp) || null;
  const chon = sp && await dh.congThucDon(don && don.id, sp);
  if (req.query.sp && !chon) { bao(req, 'error', 'Mẫu này chưa có công thức.'); return res.redirect('/dong-hop'); }
  const x = sp && nc.can.find((c) => c.product_id === sp && c.order_id === (don ? don.id : null));
  res.render('dong-hop-tao', { title: 'Đóng hộp: tạo phiếu', chuaMau: chon ? chon.ds.map((m) => mon.get(m.id)).filter((m) => m.cac).map((m) => m.name) : [], ngay: x?.ngay || don?.delivery_date, don, sp, chon, sl: so(req.query.sl) || (x ? x.can : ''), hanTu: lo.congNgay(dh.ngayGiao(x ? x.ngay : don && don.delivery_date), them),
    hop: hop.filter((h) => ct.has(h.id)).map((h) => ({ ...h, can: nc.can.reduce((t, c) => t + (c.product_id === h.id ? c.can : 0), 0) })).sort((a, b) => b.can - a.can),
    du: { ct: chon ? { cong: duoc(req.user, 'von') ? chon.cong : 0, mon: chon.ds.map((m) => ({ ten: tenMon(mon.get(m.id)), dv: mon.get(m.id).don_vi || '', sl: m.sl, gia: gia.moi(m.id), lo: lots.filter((l) => l.id === m.id && l.ton > 0).map((l) => ({ han: l.han, ton: l.ton, gia: gia.lo(m.id, l.han) })) })) } : null } });
});
router.post('/dong-hop', async (req, res) => {
  const b = req.body; const productId = Number(b.sp) || 0; const orderId = Number(b.don) || null;
  const r = !laNgay(b.han_tu) ? { error: 'Chọn hạn sử dụng tối thiểu.' } : await dh.dong({ productId, orderId, sl: so(b.sl), hanTu: b.han_tu < todayVN() ? todayVN() : b.han_tu, note: b.note, by: req.user.ten });
  bao(req, r.error ? 'error' : 'success', r.error || `Đã đóng ${so(b.sl)} hộp.${duoc(req.user, 'von') ? ` Giá vốn thật ${res.locals.vnd(r.giaVon)} một hộp.` : ''}`);
  res.redirect(r.error ? `/dong-hop/tao?sp=${productId}${orderId ? `&don=${orderId}` : ''}&sl=${so(b.sl) || ''}` : `/dong-hop/${r.phieu}`);
});
router.get('/dong-hop/:phieu', async (req, res, next) => {
  const [x] = await dh.danhSach({ phieu: req.params.phieu, limit: 1 });
  return x ? res.render('phieu-dong', { title: `Phiếu đóng hộp ${x.phieu}`, x }) : next();
});
router.post('/dong-hop/:phieu/huy', async (req, res) => {
  const r = await dh.huy(req.params.phieu, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã hủy phiếu ${req.params.phieu}, món lẻ đã trả về kho.${r.giu.length ? ` ${r.giu.length} hàng đã kiểm kho sau phiếu này nên giữ nguyên số tồn.` : ''}`);
  res.redirect('/dong-hop');
});

/* ---------- Món cần mua ---------- */
router.get('/can-mua', async (req, res) => {
  const [ds, gia] = await Promise.all([kho.bang(), layGia(req)]);
  const mau = new Map(); for (const h of ds) if (h.cha_id) mau.set(h.cha_id, (mau.get(h.cha_id) || 0) + Math.max(0, h.ton - h.giu)); const chung = new Set(ds.filter((h) => h.giu).map((h) => h.id)); // đơn chưa chọn màu thì màu nào cũng dùng được: tồn là các màu cộng lại, trừ phần đơn khác đã chọn đúng màu
  const rows = ds.filter((h) => h.loai === 'mon' && h.giu).map((h) => ({ ...h, ton: h.ton + (mau.get(h.id) || 0), nhuong: chung.has(h.cha_id), gia: gia.moi(h.id) })).sort((a, b) => Number(b.thieu > 0) - Number(a.thieu > 0));
  res.render('can-mua', { title: 'Món cần mua', rows, tien: rows.reduce((t, h) => t + h.thieu * (h.gia || 0), 0), thieuGia: rows.filter((h) => h.thieu && h.gia == null).length });
});

/* ---------- Hạn sử dụng ---------- */
async function loHan() {
  const [lots, gia, mon, them] = await Promise.all([lo.tonLo(), lo.gia(), monMap(), dh.hanToiThieu()]); const nay = todayVN();
  return lots.filter((l) => lo.ngay(l.han) && l.ton > 0).map((l) => { const con = Math.round((Date.parse(lo.ngay(l.han)) - Date.parse(nay)) / 86400000); return { ...l, ...mon.get(l.id), con, tien: Math.round((gia.lo(l.id, l.han) || 0) * l.ton), muc: con < 0 ? 'het' : con <= them ? 'sap' : 'con' }; }).sort((a, b) => a.han.localeCompare(b.han));
}
router.get('/han-dung', async (req, res) => {
  const loc = ['het', 'sap', 'con'].includes(req.query.loc) ? req.query.loc : ''; const all = await loHan();
  res.render('han-dung', { title: 'Hạn sử dụng', rows: all.filter((l) => !loc || l.muc === loc), loc, moc: await dh.hanToiThieu() });
});

module.exports = router;
module.exports.loHan = loHan;
