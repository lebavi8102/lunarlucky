/** Chuông thông báo và bật thông báo trên máy đang dùng. */
const express = require('express');
const tb = require('../lib/thong-bao');
const day = require('../lib/day');
const { date, toDate, todayVN, ymd } = require('../lib/format');

const router = express.Router();
const gio = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
router.get('/thong-bao', async (req, res) => {
  const ngay = new Map(); const ten = { [ymd(todayVN())]: 'Hôm nay', [ymd(todayVN(-1))]: 'Hôm qua' };
  for (const x of await tb.danhSach(req.user)) { const d = date(x.luc); const k = ten[d] || d; if (!ngay.has(k)) ngay.set(k, []); ngay.get(k).push({ ...x, gio: gio.format(toDate(x.luc)) }); }
  res.locals.chuaXem = 0; res.render('thong-bao', { title: 'Thông báo', ngay: [...ngay], nhom: tb.nhomCua(req.user), khoaDay: (await day.khoa()).chung });
});
router.get('/thong-bao/moi', (req, res) => res.json({ n: res.locals.chuaXem }));
router.post('/thong-bao/may', async (req, res) => {
  let d = null; try { d = JSON.parse(req.body.may); } catch { /* báo bên dưới */ }
  const khoa = d && await tb.nhanMay(req.user, d); if (!khoa) return res.status(422).json({ error: 'Máy này chưa nhận được thông báo.' });
  req.session.may = khoa; return res.json({ ok: 1 });
});
router.post('/thong-bao/loai', async (req, res) => (await tb.datNhom(req.user, String(req.body.ma || ''), req.body.bat === '1') ? res.json({ ok: 1 }) : res.status(422).json({ error: 'Không có loại thông báo này.' })));
router.post('/thong-bao/tat', async (req, res) => { await tb.boMay(req.session.may); delete req.session.may; res.json({ ok: 1 }); });
router.post('/thong-bao/thu', async (req, res) => res.json({ kq: await tb.guiThu(req.user, req.session.may) }));
module.exports = router;
