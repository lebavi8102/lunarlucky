/** Hóa đơn VAT mua hàng: việc cần làm, tình trạng từng phiếu nhập, thêm file, đọc Gmail. */
const express = require('express');
const db = require('../db');
const hd = require('../lib/hoa-don-vat');
const thu = require('../lib/doc-thu');
const kho = require('../lib/kho');
const { duoc } = require('../lib/quyen');
const { bao } = require('../lib/bao');
const { todayVN } = require('../lib/format');

const router = express.Router();
const docFile = express.raw({ type: () => true, limit: '10mb' });
const U = '/hoa-don-vat';
const veDau = (v) => (/^\/(hoa-don-vat|nhap-hang)(\/PN\w{1,18})?(\?thang=\d{4}-\d{2})?$/.test(String(v || '')) ? v : U);
/** Báo xong việc; làm được thì kèm nút Hoàn tác. */
const xong = (req, r, cau) => { bao(req, r.error ? 'error' : 'success', r.error || cau); if (!r.error) { req.session.flash.noi = true; req.session.flash.lui = !!r.lui?.length; req.session.hdLui = r.lui?.length ? r.lui : null; } };
const lam = (f, cau) => async (req, res) => { xong(req, await f(req), cau); res.redirect(veDau(req.body.ve)); };

router.get(U, async (req, res) => {
  const { ps, viec, rieng, link } = await hd.tinhHinh(); const nay = todayVN().slice(0, 7); const cacThang = [...new Set([nay, ...ps.map((p) => p.ngay.slice(0, 7))])].sort();
  const thang = cacThang.includes(req.query.thang) ? req.query.thang : nay; const i = cacThang.indexOf(thang);
  res.render('hoa-don-vat', { title: 'Hóa đơn VAT mua hàng', viec, rieng, link, ds: ps.filter((p) => p.ngay.startsWith(thang)), cho: ps.filter((p) => p.tt === 'cho' || p.tt === 'sai'), thang, truoc: cacThang[i - 1], sau: cacThang[i + 1], hd, daNoi: await thu.daNoi(), nay: todayVN() });
});
router.post(`${U}/doc-thu`, async (req, res) => { const r = await thu.doc(); xong(req, r, r.moi ? `Đã đọc Gmail, có ${r.moi} hóa đơn mới` : 'Đã đọc Gmail, chưa có hóa đơn mới'); res.redirect(U); });
router.post(`${U}/nhap-file`, docFile, async (req, res) => {
  const r = await hd.nhapFile(req.body, { phieu: String(req.query.phieu || '').slice(0, 20) || null, thu: req.query.thu, by: req.user.ten }); if (r.error) return res.json({ loi: [r.error] });
  xong(req, {}, r.cau); return res.json({ loi: [] });
});
router.post(`${U}/hoan-tac`, async (req, res) => { const l = req.session.hdLui; const r = l ? await hd.hoanTac(l) : { error: 'Không còn gì để hoàn tác.' }; xong(req, r, 'Đã trả lại như trước'); res.redirect(veDau(req.body.ve)); });
router.post(`${U}/hd/:id/ghep`, lam((req) => hd.ghep(req.params.id, String(req.body.phieu || '')), 'Đã ghép hóa đơn'));
router.post(`${U}/hd/:id/khong-phai`, lam((req) => hd.khongPhai(req.params.id, String(req.body.phieu || '')), 'Đã ghi là không phải đơn này'));
router.post(`${U}/hd/:id/bo`, lam((req) => hd.boHd(req.params.id), 'Đã bỏ qua hóa đơn này'));
router.post(`${U}/thu/bo-het`, async (req, res) => { const r = await hd.boHetThu(req.body.den); xong(req, r, `Đã bỏ qua ${r.n} thư`); res.redirect(veDau(req.body.ve)); });
router.post(`${U}/thu/:id/bo`, lam((req) => hd.boThu(req.params.id), 'Đã bỏ qua thư này'));
router.post(`${U}/phieu/:phieu/lay`, async (req, res) => { const lay = req.body.lay === '1'; xong(req, await hd.doiLay(req.params.phieu, lay), lay ? 'Đã chuyển thành có lấy' : 'Đã chuyển thành không lấy'); res.redirect(veDau(req.body.ve)); });
router.get(`${U}/file/:id`, async (req, res, next) => {
  const h = await db('hoa_don_vat').where({ id: Number(req.params.id) || 0 }).first('xml', 'ky_hieu', 'so', 'mst_ban'); if (!h) return next();
  return res.set({ 'Content-Type': 'application/xml', 'Content-Disposition': `attachment; filename="${`hoa-don-${h.mst_ban}-${h.ky_hieu}-${h.so}`.replace(/[^\w-]/g, '')}.xml"` }).send(h.xml);
});
router.get(`${U}/:phieu`, async (req, res, next) => {
  const [vat] = await hd.phieuNhap(db, String(req.params.phieu)); if (!vat) return next(); const [x] = await kho.dsPhieu('nhap', 1, vat.phieu); if (!x) return next();
  return res.render('phieu-nhap', { title: `Hóa đơn VAT ${vat.phieu}`, x, vat, hd, quaHd: true, coHang: duoc(req.user, 'phieu') });
});
module.exports = router;
