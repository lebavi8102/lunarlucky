/** Hỏi số liệu: câu bấm sẵn tra thẳng, câu quen phần mềm tự hiểu, câu khó mới nhờ Gemini hiểu; số liệu luôn do phần mềm tự tra. */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const hoi = require('../lib/hoi'); const hieu = require('../lib/hieu'); const gemini = require('../lib/gemini');

const router = express.Router();
const trang = async (req, res, luot = [], st = 200) => res.status(st).render('hoi', { title: 'Hỏi số liệu', luot, nhanh: hoi.nhanhCua(req.user), traDuoc: hoi.traDuoc(req.user), noi: !!(await gemini.duoiKhoa()) });
const gioiHan = rateLimit({ windowMs: 60000, limit: 15, keyGenerator: (req) => `u${req.user.id}`, standardHeaders: false, legacyHeaders: false,
  handler: (req, res) => trang(req, res, [{ hoi: String(req.body?.cau || '').slice(0, 300), loi: 'Hỏi nhanh quá, đợi 1 phút rồi hỏi tiếp.' }], 429) });

router.get('/hoi', (req, res) => { if (req.query.khung !== 'tiep') delete req.session.hoi; return trang(req, res); }); // mở lại trang = cuộc hỏi mới; khung chat đang có câu cũ thì hỏi tiếp
/** Câu đã tự hiểu cũng ghi vào phần câu trước (che tên) để câu sau nhờ Gemini vẫn nối được ý. */
async function nho(phien, cau, ham) {
  const gon = (a) => Object.fromEntries(Object.entries(a).filter(([k, v]) => v != null && !['ten', 'hang', 'ncc', 'muc', 'nguoi'].includes(k)));
  phien.truoc = [...phien.truoc, `- ${await gemini.che(cau, phien.ten)} → ${ham.map((h) => `${h.ten}(${JSON.stringify(gon(h.a))})`).join(', ')}`.slice(0, 400)].slice(-3);
}
const chay = async (req, ham) => { const ra = []; for (const h of ham) ra.push(await hoi.tra(req.user, h.ten, h.a)); req.session.hoi.cuoi = ham.at(-1)?.ten in hoi.HAM ? ham.at(-1) : null; return ra; };
router.post('/hoi', async (req, res, next) => {
  if (req.body.nhanh != null) {
    const x = hoi.nhanhCua(req.user).find((n) => String(n.i) === req.body.nhanh); if (!x) return trang(req, res, [], 422);
    const [cau, ten, a] = hoi.NHANH[x.i]; return trang(req, res, [{ hoi: cau, tra: [await hoi.tra(req.user, ten, a)] }]);
  }
  const cau = String(req.body.cau || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!cau) return trang(req, res, [], 422);
  const p = req.session.hoi || { ten: [], truoc: [] }; const phien = p.ten.length > 30 ? { ten: [], truoc: [], cuoi: p.cuoi } : { ten: p.ten, truoc: p.truoc, cuoi: p.cuoi }; req.session.hoi = phien;
  const r = await hieu.hieu(cau, phien.cuoi); // câu quen: phần mềm tự hiểu, trả lời ngay, không gửi gì ra ngoài
  if (r && !r.thua.length) { const tra = await chay(req, r.ham); await nho(phien, cau, r.ham); return trang(req, res, [{ hoi: cau, tra }]); }
  Object.assign(res.locals, { cau, tam: r }); if (await gemini.duoiKhoa()) return next(); return tamHieu(req, res, {});
}, gioiHan, async (req, res) => { // chỉ câu phải nhờ Gemini mới bị giới hạn số lần
  const r = await gemini.hieu(res.locals.cau, req.session.hoi); if (r.loi || (res.locals.tam && r.ham.every((h) => h.ten === 'khong_tra_duoc'))) return tamHieu(req, res, r);
  return trang(req, res, [{ hoi: res.locals.cau, tra: await chay(req, r.ham), gui: r.gui }]);
});
/** Không nhờ được Gemini: trả lời phần đã hiểu và nói rõ chữ nào chưa hiểu; không hiểu gì thì gợi ý cách hỏi. */
async function tamHieu(req, res, { loi, gui }) {
  const { cau, tam } = res.locals; if (!tam) return trang(req, res, [{ hoi: cau, ...(loi ? { loi } : { tra: [await hoi.tra(req.user, 'khong_tra_duoc', {})] }), gui }]);
  const [h] = tam.ham; if (['ton_kho', 'gia_hang', 'han_su_dung'].includes(h.ten) && !h.a.ten && !h.a.loc && !h.a.chua_gia) { h.a.ten = tam.cum; return trang(req, res, [{ hoi: cau, tra: await chay(req, tam.ham), gui }]); } // chữ lạ trong câu hỏi hàng: coi là tên hàng, không có thì nói không tìm thấy
  const tra = await chay(req, tam.ham); tra[0] = { ...tra[0], ghi: [`Em chưa hiểu "${tam.thua.join(' ')}" nên trả lời phần còn lại.`, tra[0].ghi].filter(Boolean).join(' ') }; return trang(req, res, [{ hoi: cau, tra, gui }]);
}
module.exports = router;
