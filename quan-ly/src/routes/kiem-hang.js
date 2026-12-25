/** Kiểm hàng bằng điện thoại. */
const express = require('express');
const kh = require('../lib/kiem-hang');
const { duoc } = require('../lib/quyen');
const { todayVN } = require('../lib/format');

const router = express.Router();
const so = (v) => { const s = String(v ?? '').replace(/[.,\s₫]/g, ''); return s === '' ? null : /^\d+$/.test(s) ? Number(s) : NaN; };
const doc = (b) => {
  const x = {}; if (b.anh) x.anh = b.anh; if (b.ten !== undefined) x.ten = b.ten; if (b.gia !== undefined) x.gia = so(b.gia); if (b.gia_nhap !== undefined) x.giaNhap = so(b.gia_nhap);
  if (b.ds !== undefined) { try { x.ds = JSON.parse(b.ds).map((l) => ({ han: String(l?.han || '') || null, mau: String(l?.mau || ''), sl: so(l?.sl) })); } catch { x.ds = []; } } return x;
};
const von = (req) => duoc(req.user, 'von'); const chiDem = (req) => !duoc(req.user, 'kho'); const ds = (req) => kh.danhSach(von(req), chiDem(req));
const tra = async (req, res, r) => { if (r.error) return res.status(422).json(r); return res.json({ mon: (await ds(req)).find((h) => h.id === r.id) || null }); };

router.get('/kiem-hang', async (req, res) => { const hang = await ds(req); res.render('kiem-hang', { title: 'Kiểm hàng', nhom: [...new Set(hang.filter((h) => h.mon && h.nhom).map((h) => h.nhom))].sort((a, b) => a.localeCompare(b, 'vi')), du: { nay: todayVN(), hang, chiDem: chiDem(req) } }); });
router.get('/kiem-hang/ds', async (req, res) => res.json(await ds(req)));
router.post('/kiem-hang/mon', async (req, res) => tra(req, res, await kh.themMon({ ...doc(req.body), ten: req.body.ten, dvt: req.body.dvt, nhom: req.body.nhom }, req.user.ten, von(req), chiDem(req))));
router.post('/kiem-hang/mon/:sp', async (req, res) => tra(req, res, await kh.luuMon(req.params.sp, doc(req.body), req.user.ten, von(req), chiDem(req))));
module.exports = router;
