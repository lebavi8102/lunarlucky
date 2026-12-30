/** Trang Điền giá nhập. */
const express = require('express');
const db = require('../db');
const gn = require('../lib/gia-nhap');
const { duoc } = require('../lib/quyen');

const router = express.Router();
router.use('/gia-nhap', (req, res, next) => (duoc(req.user, 'von') ? next() : req.method === 'POST' ? res.status(403).json({ error: 'Tài khoản của bạn không ghi được giá nhập.' }) : res.status(403).render('loi', { title: 'Chưa được phép', chu: 'Tài khoản của bạn không xem được giá nhập. Cần thì nhờ chủ cửa hàng mở quyền.' })));
router.get('/gia-nhap', async (req, res, next) => {
  const don = Number(req.query.don) ? await db('orders').where({ id: Number(req.query.don) }).first('id', 'customer_name') : null; if (req.query.don && !don) return next();
  res.render('gia-nhap', { title: don ? `Giá nhập cho đơn ${don.customer_name}` : 'Điền giá nhập', don, dt: don ? { lui: `/don-hang/${don.id}` } : {}, ...await gn.danhSach(don && don.id) });
});
router.post('/gia-nhap/:id', async (req, res) => {
  const chu = String(req.body.gia ?? '').replace(/[.,\s₫]/g, ''); const r = await gn.ghi(Number(req.params.id), /^\d+$/.test(chu) ? Number(chu) : NaN); res.status(r.error ? 422 : 200).json(r);
});
module.exports = router;
