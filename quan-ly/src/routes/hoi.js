/** Hỏi số liệu: câu bấm sẵn tra thẳng, câu gõ tay nhờ Gemini hiểu rồi phần mềm tự tra. */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const hoi = require('../lib/hoi'); const gemini = require('../lib/gemini');

const router = express.Router();
const trang = async (req, res, luot = [], st = 200) => res.status(st).render('hoi', { title: 'Hỏi số liệu', luot, nhanh: hoi.nhanhCua(req.user), traDuoc: hoi.traDuoc(req.user), noi: !!(await gemini.duoiKhoa()) });
const gioiHan = rateLimit({ windowMs: 60000, limit: 15, keyGenerator: (req) => `u${req.user.id}`, skip: (req) => req.body?.nhanh != null, standardHeaders: false, legacyHeaders: false,
  handler: (req, res) => trang(req, res, [{ hoi: String(req.body?.cau || '').slice(0, 300), loi: 'Hỏi nhanh quá, đợi 1 phút rồi hỏi tiếp.' }], 429) });

router.get('/hoi', (req, res) => { if (req.query.khung !== 'tiep') delete req.session.hoi; return trang(req, res); }); // mở lại trang = cuộc hỏi mới; khung chat đang có câu cũ thì hỏi tiếp
router.post('/hoi', gioiHan, async (req, res) => {
  if (req.body.nhanh != null) {
    const x = hoi.nhanhCua(req.user).find((n) => String(n.i) === req.body.nhanh); if (!x) return trang(req, res, [], 422);
    const [cau, ten, a] = hoi.NHANH[x.i]; return trang(req, res, [{ hoi: cau, tra: [await hoi.tra(req.user, ten, a)] }]);
  }
  const cau = String(req.body.cau || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!cau) return trang(req, res, [], 422);
  const p = req.session.hoi || { ten: [], truoc: [] }; const phien = { ten: p.ten.length > 30 ? [] : p.ten, truoc: p.ten.length > 30 ? [] : p.truoc };
  const r = await gemini.hieu(cau, phien); req.session.hoi = phien;
  if (r.loi) return trang(req, res, [{ hoi: cau, loi: r.loi, gui: r.gui }]);
  const tra = []; for (const h of r.ham) tra.push(await hoi.tra(req.user, h.ten, h.a));
  return trang(req, res, [{ hoi: cau, tra, gui: r.gui }]);
});
module.exports = router;
