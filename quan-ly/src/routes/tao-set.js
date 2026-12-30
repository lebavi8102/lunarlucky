/** Tạo set quà. */
const express = require('express');
const lo = require('../lib/lo');
const vat = require('../lib/vat');
const dh = require('../lib/dong-hop');
const set = require('../lib/tao-set');
const tt = require('../lib/thu-tien');
const { TINH } = require('../lib/don-moi');
const { bao } = require('../lib/bao');
const { duoc } = require('../lib/quyen');
const { todayVN } = require('../lib/format');

const router = express.Router();
const so = (v) => { const s = String(v ?? '').replace(/[.,\s₫]/g, ''); return s === '' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN; };
const docJson = (v) => { try { return JSON.parse(String(v || '')); } catch (_) { return null; } };

async function trang(req, res, b, san, loi = null) {
  const xemGia = duoc(req.user, 'von'); const [x, gia, khach, hd, sau] = await Promise.all([set.conTuDo(), xemGia ? lo.gia() : null, tt.khachHang(), xemGia ? vat.vao() : null, vat.mucSau()]);
  res.status(loi ? 422 : 200).render('tao-set', { title: 'Tạo set quà', b, loi, TINH, coMau: x.mau.length > 0,
    du: { uid: req.user.id, von: xemGia, them: x.them, homNay: todayVN(), san, mauChon: Number(b.mau) || null,
      vat: { het8: vat.HET_8, sau, ruou: vat.RUOU }, mon: set.monChon(x, gia, san.map((m) => m.id), hd),
      mau: x.mau.map((m) => ({ id: m.id, ten: m.name, le: m.price, t10: m.gia_10, t50: m.gia_50, t100: m.gia_100, cong: xemGia ? m.ct.cong : 0, ds: m.ct.ds, san: Math.max(0, m.ton) })),
      khach: khach.filter((k) => k.key !== 'le').map((k) => ({ ten: k.ten, dt: k.phone, dc: k.address, tinh: k.province })) } });
}
router.get('/tao-set', (req, res) => trang(req, res, { mau: req.query.mau, tinh: 'Hà Nội', xuat: '1' }, []));
router.get('/tao-set/kho/:id', async (req, res) => { const k = await set.khoMon(req.params.id); res.set('Cache-Control', 'no-store').status(k ? 200 : 404).json(k || { error: 'Không tìm thấy món này.' }); });
router.post('/tao-set', async (req, res) => {
  const xemGia = duoc(req.user, 'von');
  const b = Object.fromEntries(['ten', 'mau', 'sl', 'ngay', 'cong', 'gia', 'khach', 'dt', 'dc', 'tinh', 'tra', 'cach', 'note', 'xuat'].map((k) => [k, String(req.body[k] ?? '')])); const raw = docJson(req.body.data);
  const mon = (Array.isArray(raw) ? raw : []).slice(0, 61).map((m) => ({ id: Number(m?.id) || null, ten: String(m?.ten || ''), dv: String(m?.dv || ''), sl: so(m?.sl), gia: !xemGia || (m?.gia ?? '') === '' ? null : so(m.gia), hd: !xemGia || (m?.hd ?? '') === '' ? null : so(m.hd) })); const mau = Number(b.mau) || null;
  const cong = xemGia ? so(b.cong) : mau ? (await dh.congThucDon(null, mau))?.cong || 0 : 0; // không được xem giá vốn thì giữ công đóng của mẫu
  const r = await set.tao({ ten: b.ten, mau, mon, cong, gia: so(b.gia), sl: so(b.sl), don: req.body.lam === 'mau' ? null : { ten: b.khach, dt: b.dt, dc: b.dc, tinh: b.tinh, ngay: b.ngay, ghiChu: b.note, tra: so(b.tra), cach: b.cach, xuatVat: b.xuat === '1' } }, req.user.ten);
  if (r.error) return trang(req, res, b, mon.map((m) => ({ ...m, sl: m.sl || '' })), r.error);
  const thieu = r.order ? (await dh.nhuCau()).can.filter((x) => x.order_id === r.order.id).reduce((t, x) => t + x.thieuMon.length, 0) : 0;
  bao(req, 'success', !r.order ? 'Đã lưu mẫu vào Hàng hóa, chưa tạo đơn nào.' : `Đã tạo đơn ${r.order.code}.${thieu ? ` Kho thiếu ${thieu} món, xem ở Món cần mua.` : ''}`);
  res.redirect(r.order ? `/don-hang/${r.order.id}` : `/hang-hoa/${r.productId}`);
});
module.exports = router;
