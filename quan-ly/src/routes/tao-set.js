/** Tạo set quà. */
const express = require('express');
const lo = require('../lib/lo');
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
  const xemGia = duoc(req.user, 'von'); const [x, gia, khach] = await Promise.all([set.conTuDo(), xemGia ? lo.gia() : null, tt.khachHang()]);
  const dung = new Set([...san.map((m) => m.id), ...x.mau.flatMap((m) => m.ct.ds.map((c) => c.id))]);
  res.status(loi ? 422 : 200).render('tao-set', { title: 'Tạo set quà', b, loi, TINH, coMau: x.mau.length > 0,
    du: { them: x.them, homNay: todayVN(), san, mauChon: Number(b.mau) || null,
      mon: x.mon.filter((m) => m.is_active || dung.has(m.id)).map((m) => ({ id: m.id, ma: m.sku || '', ten: m.name, dv: m.don_vi || '', nhom: m.nhom || '', anh: m.image_id, ton: m.ton, lo: m.lo, gia: gia ? gia.moi(m.id) : null })),
      mau: x.mau.map((m) => ({ id: m.id, ten: m.name, le: m.price, t10: m.gia_10, t50: m.gia_50, t100: m.gia_100, cong: xemGia ? m.ct.cong : 0, ds: m.ct.ds, san: Math.max(0, m.ton) })),
      khach: khach.filter((k) => k.key !== 'le').map((k) => ({ ten: k.ten, dt: k.phone, dc: k.address, tinh: k.province })) } });
}
router.get('/tao-set', (req, res) => trang(req, res, { mau: req.query.mau, tinh: 'Hà Nội' }, []));
router.post('/tao-set', async (req, res) => {
  const b = Object.fromEntries(['ten', 'mau', 'sl', 'ngay', 'cong', 'gia', 'khach', 'dt', 'dc', 'tinh', 'tra', 'cach', 'note'].map((k) => [k, String(req.body[k] ?? '')])); const raw = docJson(req.body.data);
  const mon = (Array.isArray(raw) ? raw : []).slice(0, 61).map((m) => ({ id: Number(m?.id) || null, ten: String(m?.ten || ''), dv: String(m?.dv || ''), sl: so(m?.sl) })); const mau = Number(b.mau) || null;
  const cong = duoc(req.user, 'von') ? so(b.cong) : mau ? (await dh.congThucDon(null, mau))?.cong || 0 : 0; // không được xem giá vốn thì giữ công đóng của mẫu
  const r = await set.tao({ ten: b.ten, mau, mon, cong, gia: so(b.gia), sl: so(b.sl), don: req.body.lam === 'mau' ? null : { ten: b.khach, dt: b.dt, dc: b.dc, tinh: b.tinh, ngay: b.ngay, ghiChu: b.note, tra: so(b.tra), cach: b.cach } }, req.user.ten);
  if (r.error) return trang(req, res, b, mon.map((m) => ({ ...m, sl: m.sl || '' })), r.error);
  bao(req, 'success', r.order ? `Đã tạo đơn ${r.order.code}. Món còn thiếu nằm ở mục Món cần mua.` : 'Đã lưu set quà vào Hàng hóa.');
  res.redirect(r.order ? `/don-hang/${r.order.id}` : `/hang-hoa/${r.productId}`);
});
module.exports = router;
