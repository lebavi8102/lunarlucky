/** Hàng mới về: người nhận hàng ghi món và số lượng, không thấy giá. Chủ cửa hàng điền giá ở /nhap-hang/:phieu/gia (routes/quan-ly.js). */
const express = require('express');
const lo = require('../lib/lo');
const hangVe = require('../lib/hang-ve');
const kh = require('../lib/kiem-hang');
const { duoc } = require('../lib/quyen');
const { todayVN, dateTime } = require('../lib/format');

const router = express.Router();
const TOI_DA = 500;
const doc = (v) => { let ds; try { ds = JSON.parse(v); } catch { ds = null; } return (Array.isArray(ds) ? ds : []).slice(0, TOI_DA + 1).map((l) => ({ productId: Number(l?.id) || 0, qty: /^\d{1,6}$/.test(String(l?.sl ?? '').trim()) ? Number(l.sl) : NaN, giaNhap: null, han: lo.ghep(String(l?.han || '').slice(0, 10), l?.mau) })); };
/** Danh sách hàng luôn ở dạng không có giá, dù chủ cửa hàng mở: trang này chỉ ghi số lượng. */
const duLieu = async (req) => {
  const cho = await hangVe.choGia(req.user.ten); const hang = await kh.danhSach(false, true, new Set(cho.flatMap((p) => p.dong.map((d) => d.product_id))));
  return { hang, cho: cho.map((p) => ({ phieu: p.phieu, luc: dateTime(p.luc), note: p.note, soMon: p.soMon, sl: p.sl, ban: p.ban, dong: p.dong.map((d) => ({ id: d.product_id, ...lo.tach(d.han_dung), sl: d.delta })) })) };
};

router.get('/hang-moi-ve', async (req, res) => {
  const d = await duLieu(req);
  res.render('hang-ve', { title: 'Hàng mới về', nhom: [...new Set(d.hang.filter((h) => h.mon && h.nhom).map((h) => h.nhom))].sort((a, b) => a.localeCompare(b, 'vi')), coKho: duoc(req.user, 'kho'), du: { nay: todayVN(), hanNhap: lo.HAN_NHAP, uid: req.user.id, ...d } });
});
router.get('/hang-moi-ve/ds', async (req, res) => res.json(await duLieu(req)));
router.post('/hang-moi-ve', async (req, res) => {
  const b = req.body; const lines = doc(b.ds); const chung = { lines, note: b.note, by: req.user.ten };
  const r = lines.length > TOI_DA ? { error: `Mỗi lần ghi tối đa ${TOI_DA} dòng.` } : b.phieu ? await hangVe.sua({ ...chung, phieu: String(b.phieu).slice(0, 20), ban: String(b.ban || '-'), cua: req.user.ten }) : await hangVe.ghi({ ...chung, khoa: b.khoa });
  if (r.error) return res.status(422).json(r); return res.json({ phieu: r.phieu, giu: r.giu.length, ...await duLieu(req) });
});
module.exports = router;
