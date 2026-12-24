/** Báo giá → đơn hàng · các đợt giao của đơn · phiếu giao hàng. */
const express = require('express');
const db = require('../db');
const kho = require('../lib/kho');
const bg = require('../lib/bao-gia');
const giao = require('../lib/giao');
const tt = require('../lib/thu-tien');
const don = require('../lib/orders');
const { CONG_TY, bangChu } = require('../lib/cong-ty');
const { TINH, chu } = require('../lib/don-moi');
const { c, T, S, gui } = require('../lib/xuat-file');
const { bao } = require('../lib/bao');
const { todayVN, slugify, normalizePhone, ymd } = require('../lib/format');

const router = express.Router();
const so = (v) => { const s = String(v ?? '').replace(/[.,\s₫]/g, ''); return s === '' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN; };
const docJson = (v) => { try { return JSON.parse(String(v || '')); } catch (_) { return null; } };

/* ---------- Báo giá ---------- */
router.get('/bao-gia', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60); const loc = ['cho', 'qua-han', 'chot', 'huy'].includes(req.query.loc) ? req.query.loc : ''; const page = Math.max(1, Number(req.query.trang) || 1);
  const tat = (await db('bao_gia').modify((s) => q && s.where((w) => w.where('code', 'like', `%${q}%`).orWhere('khach', 'like', `%${q}%`).orWhere('phone', 'like', `%${q}%`))).orderBy('id', 'desc')).map(bg.doc)
    .filter((b) => (loc === 'cho' ? b.trang_thai === 'mo' && !b.quaHan : loc === 'qua-han' ? b.quaHan : loc === 'chot' || loc === 'huy' ? b.trang_thai === loc : true));
  if (req.query.xuat) return gui(res, 'Danh-sach-bao-gia', [c('Mã báo giá', 'code'), c('Ngày lập', 'ngay', 12, 'date'), c('Khách', 'khach', 28), c('Điện thoại', 'phone'), c('Mẫu', 'mau', 50), S('Số lượng', 'sl'), T('Tổng tiền', 'tong'), c('Hiệu lực đến', 'den', 14, 'date'), c('Trạng thái', 'tt', 18)], tat.map((b) => ({ ...b, mau: b.hang.map((l) => l.ten).join(', '), tt: bg.tenTT(b) })));
  res.render('bao-gia', { title: 'Báo giá', rows: tat.slice((page - 1) * 30, page * 30), q, loc, page, pages: Math.max(1, Math.ceil(tat.length / 30)), tenTT: bg.tenTT });
});
async function trangTao(req, res, b, { id = null, loi = null } = {}) {
  const [bang, khach, tp] = await Promise.all([kho.bang({ nghi: true }), tt.khachHang(), bg.thanhPhan()]); const dang = new Set(b.hang.map((l) => l.id));
  res.status(loi ? 422 : 200).render('bao-gia-tao', { title: id ? `Sửa báo giá ${b.code || ''}` : 'Tạo báo giá', b, id, loi, TINH,
    du: { hang: bang.filter((h) => h.loai === 'hop' && (h.is_active || dang.has(h.id))).map((h) => ({ id: h.id, ma: h.sku || '', ten: h.name, nhom: h.nhom || '', anh: h.image_id, le: h.price, t10: h.gia_10, t50: h.gia_50, t100: h.gia_100, tp: tp.get(h.id) || '' })), san: b.hang, khach: khach.filter((k) => k.key !== 'le').map((k) => ({ ten: k.ten, dt: k.phone, dc: k.address, tinh: k.province })) } });
}
router.get('/bao-gia/tao', async (req, res) => {
  const cu = req.query.chep ? await bg.lay(req.query.chep) : null;
  await trangTao(req, res, cu ? { ...cu, code: null, note: cu.note, ngay: todayVN() } : { ...bg.MAC_DINH, ngay: todayVN(), province: 'Hà Nội', hang: [] });
});
const moBao = async (req, res, next) => { req.b = await bg.lay(req.params.id); if (req.b) next(); else next('route'); };
router.get('/bao-gia/:id/sua', moBao, async (req, res) => {
  if (req.b.trang_thai !== 'mo') { bao(req, 'error', 'Báo giá đã chốt hoặc đã hủy, chép thành báo giá mới để sửa.'); return res.redirect(`/bao-gia/${req.b.id}`); }
  await trangTao(req, res, req.b, { id: req.b.id });
});
router.post(['/bao-gia', '/bao-gia/:id/sua'], async (req, res) => {
  const id = Number(req.params.id) || null; const b = req.body; const raw = docJson(b.data);
  const d = { ...Object.fromEntries(['khach', 'phone', 'address', 'province', 'ngay', 'phu_de', 'don_vi', 'kieu', 'kem_theo', 'quy_cach', 'dieu_khoan', 'note'].map((k) => [k, String(b[k] ?? '')])), hieu_luc: so(b.hieu_luc), gom_vat: b.gom_vat === '1',
    hang: (Array.isArray(raw) ? raw : []).slice(0, 31).map((l) => ({ id: l?.id === 'khac' || l?.id == null ? 'khac' : Number(l.id), ten: String(l?.ten || ''), sl: String(l?.sl ?? '').trim() === '' ? null : so(l.sl), gia: so(l?.gia), tp: String(l?.tp || '') })) };
  const r = await bg.luu(id, d, req.user.ten);
  if (r.error) return trangTao(req, res, { ...d, code: id ? (await bg.lay(id))?.code : null }, { id, loi: r.error });
  bao(req, 'success', id ? 'Đã lưu báo giá.' : `Đã tạo báo giá ${r.code}.`); res.redirect(`/bao-gia/${r.id}`);
});
router.get('/bao-gia/:id', moBao, async (req, res) => {
  const { b } = req; const o = b.order_id ? await db('orders').where({ id: b.order_id }).first('id', 'code', 'status') : null;
  res.render('bao-gia-xem', { title: `Báo giá ${b.code}`, b, o, tenTT: bg.tenTT(b), homNay: todayVN(), TINH });
});
router.get('/bao-gia/:id/in', moBao, async (req, res) => {
  const { b } = req; const sp = new Map((await db('products').whereIn('id', b.hang.map((l) => l.id).filter(Boolean)).select('id', 'image_id')).map((p) => [p.id, p.image_id]));
  res.render('in-bao-gia', { b: { ...b, hang: b.hang.map((l) => ({ ...l, anh: sp.get(l.id) || null })) }, ct: CONG_TY, bangChu, cap: bg.cap, dot: (n) => new Intl.NumberFormat('vi-VN').format(n), tenFile: ['BaoGia', b.code, slugify(b.khach || '')].filter(Boolean).join('_') });
});
router.post('/bao-gia/:id/chot', moBao, async (req, res) => {
  const b = req.body; const r = await bg.chot(req.b.id, { hang: req.b.hang.map((l, i) => ({ i, sl: so(b[`sl_${i}`]) })), ten: b.ten, dt: b.dt, dc: b.dc, tinh: b.tinh, ngay: b.ngay, tra: so(b.tra), cach: b.cach }, req.user.ten);
  if (r.error) { bao(req, 'error', r.error); return res.redirect(r.orderId ? `/don-hang/${r.orderId}` : `/bao-gia/${req.b.id}`); }
  bao(req, 'success', `Báo giá ${req.b.code} đã thành đơn ${r.order.code}.`); res.redirect(`/don-hang/${r.order.id}`);
});
router.post('/bao-gia/:id/:viec', moBao, async (req, res, next) => {
  const f = { huy: bg.huy, 'mo-lai': bg.moLai }[req.params.viec]; if (!f) return next();
  const r = await f(req.b.id); bao(req, r.error ? 'error' : 'success', r.error || (req.params.viec === 'huy' ? 'Đã hủy báo giá.' : 'Đã mở lại báo giá.')); res.redirect(`/bao-gia/${req.b.id}`);
});

/* ---------- Giao nhiều đợt ---------- */
const ve = (req, res, r, xong) => { bao(req, r.error ? 'error' : 'success', r.error || xong); res.redirect(`/don-hang/${Number(req.params.id) || ''}`); };
router.post(['/don-hang/:id/dot', '/don-hang/:id/dot/:dot'], async (req, res) => {
  const b = req.body; const dong = Object.keys(b).map((k) => [/^sl_(\d+)$/.exec(k), b[k]]).filter(([m]) => m).map(([m, v]) => ({ id: Number(m[1]), sl: so(v) }));
  const r = await giao.luu(Number(req.params.id), Number(req.params.dot) || null, { ngay: b.ngay, diaChi: chu(b.dia_chi, 300), nguoiNhan: chu(b.nguoi_nhan, 120), dt: normalizePhone(b.dt), note: chu(b.note, 200), dong }, req.user.ten);
  ve(req, res, r, `Đã lưu đợt ${r.stt}: ${r.sl} hộp, giao ngày ${ymd(b.ngay)}.`);
});
router.post('/don-hang/:id/dot/:dot/:viec', async (req, res, next) => {
  const f = { xong: giao.xong, chua: giao.chua, xoa: giao.xoa }[req.params.viec]; if (!f) return next();
  const r = await f(Number(req.params.id), Number(req.params.dot), req.user.ten);
  ve(req, res, r, req.params.viec === 'xoa' ? `Đã xóa đợt ${r.stt}.` : req.params.viec === 'chua' ? `Đợt ${r.stt} chuyển lại chưa giao, hàng cộng lại vào kho.` : r.het ? `Đã giao đủ ${r.tong} hộp, đơn hoàn thành.` : `Đã giao đợt ${r.stt}. Tổng đã giao ${r.da}/${r.tong} hộp.`);
});
router.get('/don-hang/:id/phieu-giao', async (req, res, next) => {
  const data = await don.loadOrder(req.params.id); if (!data) return next(); const { order: o, items } = data;
  const x = await giao.xem(o.id); const d = req.query.dot ? x.dot.find((y) => y.id === Number(req.query.dot)) : null; if (req.query.dot && !d) return next();
  // Cộng các đợt đã giao và chính đợt này để khách đối chiếu
  const truoc = d ? x.dot.filter((y) => y.id !== d.id && y.da_giao && (!d.da_giao || y.ngay < d.ngay || (y.ngay === d.ngay && y.stt < d.stt))).reduce((t, y) => t + y.sl, 0) : 0;
  const dong = (d ? d.dong : items.map((i) => ({ ten: i.name, qty: i.qty }))).map((y) => ({ ten: y.ten, dvt: 'Hộp', sl: y.qty, ghi: '' })); const sl = dong.reduce((t, y) => t + y.sl, 0);
  res.render('in-phieu', { tieuDe: 'PHIẾU GIAO HÀNG', ma: `${o.code}${d ? `-${d.stt}` : ''}`, luc: null, congTy: CONG_TY, ve: `/don-hang/${o.id}`,
    dau: [['Khách hàng', o.customer_name], ['Ngày giao', ymd(d ? d.ngay : o.delivery_date)], ['Đợt', d ? `${d.stt}` : ''], ['Người nhận', d?.nguoi_nhan || (d ? o.customer_name : '')], ['Điện thoại', d?.dt || o.phone], ['Nơi giao', d?.dia_chi || [o.address, o.province].filter(Boolean).join(', ')]], note: d ? d.note : o.note, trong: 0,
    cot: [['Tên hàng', 'ten'], ['Đơn vị', 'dvt'], ['Số lượng', 'sl', 1], ['Ghi chú', 'ghi', 0, 1]], dong, tong: null, tongSl: sl, duoi: d ? `Đơn ${o.code} đặt ${x.tong} hộp. Các đợt trước đã giao ${truoc}, đợt này giao ${sl}, còn lại ${x.tong - truoc - sl}.` : null, ky: ['Người giao hàng', 'Người nhận hàng'] });
});
module.exports = router;
