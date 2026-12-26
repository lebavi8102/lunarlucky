/** Các màn quản lý, bố trí kiểu KiotViet: Tổng quan · Hàng hóa · Mua hàng · Đơn hàng · Khách hàng · Sổ quỹ · Báo cáo · Bán hàng. */
const express = require('express');
const db = require('../db');
const kho = require('../lib/kho');
const tt = require('../lib/thu-tien');
const ncc = require('../lib/ncc');
const khach = require('../lib/khach');
const traHang = require('../lib/tra-hang');
const quy = require('../lib/so-quy');
const don = require('../lib/orders');
const hang = require('../lib/hang');
const dh = require('../lib/dong-hop');
const lo = require('../lib/lo');
const mauHang = require('../lib/mau');
const kiem = require('../lib/kiem');
const hangVe = require('../lib/hang-ve');
const giao = require('../lib/giao');
const nhapFile = require('../lib/nhap-file');
const hdVat = require('../lib/hoa-don-vat');
const { c, T, S, gui, HANG, dongHang, KIEM } = require('../lib/xuat-file');
const { loHan } = require('./dong-hop');
const { taoDon, TINH, laSoDt, chu } = require('../lib/don-moi');
const botChi = require('../lib/bot-chi');
const { ky: chonKy, laNgay, NHOM_CHI_PHI } = require('../lib/ky');
const { bao } = require('../lib/bao');
const vietqr = require('../lib/vietqr');
const { noiDung } = require('../lib/hoa-don-gui');
const { CONG_TY } = require('../lib/cong-ty');
const { duoc } = require('../lib/quyen');
const timHang = require('../../public/js/tim'); const { todayVN, money, slugify, normalizePhone, ymd, toDate } = require('../lib/format');

const router = express.Router();
const docFile = express.raw({ type: () => true, limit: '5mb' }); // file Excel gửi thẳng, mã bảo vệ nằm ở header
const G = '';
const so = (v) => { const s = String(v ?? '').replace(/[.,\s₫]/g, ''); return s === '' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN; };
const docJson = (v) => { try { return JSON.parse(String(v || '')); } catch (_) { return null; } };

const chuaTraDu = (q) => q.whereNot('status', 'cancelled').whereNotIn('payment_status', ['paid', 'refunded']);

const KY_TQ = { 'hom-nay': 'Hôm nay', 'hom-qua': 'Hôm qua', '7-ngay': '7 ngày qua', 'thang-nay': 'Tháng này', 'thang-truoc': 'Tháng trước' };
/** Tiền hàng đang nằm trong kho theo giá nhập; thieu: số mã còn hàng mà chưa có giá nhập. */
async function giaTriTon(bang) {
  const [lots, gia] = await Promise.all([lo.tonLo(), lo.gia()]); const dang = new Set(bang.map((h) => h.id)); const hop = bang.filter((h) => h.loai !== 'mon' && h.daDem && h.ton > 0);
  const ct = await dh.congThuc(hop.map((h) => h.id)); const kq = { tien: 0, sl: 0, thieu: 0 }; const chua = new Set();
  const cong = (id, sl, g) => { kq.sl += sl; if (g == null) chua.add(id); else kq.tien += sl * g; };
  for (const l of lots) if (l.ton > 0 && dang.has(l.id)) cong(l.id, l.ton, gia.lo(l.id, l.han));
  for (const h of hop) cong(h.id, h.ton, ct.has(h.id) ? dh.tamTinh(ct.get(h.id), gia) : h.cost_price_si ?? h.cost_price);
  return { tien: Math.round(kq.tien), sl: kq.sl, thieu: chua.size };
}
router.get('/khac', (req, res) => res.render('khac', { title: 'Khác' }));
router.get('/', async (req, res) => {
  const today = todayVN(); const q = (viec) => duoc(req.user, viec); const kyXem = Object.hasOwn(KY_TQ, String(req.query.ky)) ? req.query.ky : 'thang-nay'; const kh = chonKy(kyXem, today);
  // So với đúng từng ấy ngày của tháng trước
  const [nam, th, ng] = today.split('-').map(Number); const dauTruoc = new Date(Date.UTC(nam, th - 2, 1)).toISOString().slice(0, 8); const cuoiTruoc = new Date(Date.UTC(nam, th - 1, 0)).getUTCDate(); const von = q('von');
  // Các phần không dính nhau: hỏi cùng lúc cho nhanh. kho.bang() ghi khớp sổ kho nên xong trước rồi mới xem hạn dùng
  const traHangKy = (tu, den) => (von ? db('tra_hang').where({ da_huy: false }).whereBetween('ngay', [tu, den]).select('tien_hang', 'phi').then((ds) => ({ n: ds.length, tien: ds.reduce((t, x) => t + Number(x.tien_hang) - Number(x.phi), 0) })) : { n: 0, tien: 0 });
  const [nay, qua, thang, truoc, [mau, sapHet, tonKho], khach, ncNo, chuaTra, canGiao, ganDay, vat, choGia, traNay, traKy] = await Promise.all([
    von ? tt.baoCao(today, today) : null, von ? tt.baoCao(todayVN(-1), todayVN(-1)) : null, von ? tt.baoCao(kh.from, kh.to) : null, // thang = kỳ đang xem, mặc định tháng này
    von && kyXem === 'thang-nay' ? tt.baoCao(`${dauTruoc}01`, `${dauTruoc}${String(Math.min(ng, cuoiTruoc)).padStart(2, '0')}`) : null,
    q('kho') ? kho.bang().then(async (b) => [b, (await loHan()).filter((l) => l.muc !== 'con'), von ? await giaTriTon(b) : null]) : [[], [], null],
    q('don') ? tt.khachHang() : [], q('ncc') && !q('kho') ? ncc.danhSach().then((ds) => ds.filter((n) => n.no > 0)) : [],
    db('orders').modify(chuaTraDu).count({ n: '*' }).first().then((r) => Number(r.n)),
    // Đơn phải giao tới hôm nay, quá hẹn đứng trước
    db('orders').whereNotIn('status', ['completed', 'cancelled']).whereNotNull('delivery_date').where('delivery_date', '<=', today).orderBy('delivery_date').orderBy('id'),
    db('orders').orderBy('id', 'desc').limit(30).then((ds) => ds.filter(tt.tinh).slice(0, 10)),
    q('ncc') ? hdVat.tinhHinh() : null, q('kho') ? hangVe.choGia() : [], traHangKy(today, today), traHangKy(kh.from, kh.to),
  ]);
  const cungKy = truoc ? truoc.tong.doanhThu : 0;
  // Ảnh cho 5 mẫu bán chạy
  const anh = new Map(thang && thang.hang.length ? (await db('products').whereIn('name', [...thang.hang.slice(0, 5), ...[...thang.hang].sort((x, y) => y.qty - x.qty).slice(0, 5)].map((h) => h.ten)).select('id', 'name', 'image_id')).map((p) => [p.name, p]) : []);
  const canDong = mau.filter((h) => h.thieu && h.coCT); const no = khach.reduce((t, k) => t + k.no, 0);
  const soDong = canDong.reduce((t, h) => t + h.thieu, 0);
  const viec = [
    ['ban', '/ban-hang', 'bag', 'Bán hàng', 'Tạo đơn mới'],
    ['kho', '/nhap-hang/tao', 'truck', 'Nhập hàng', 'Ghi số lượng và giá'],
    ['kho', '/dong-hop', 'box', 'Đóng hộp', soDong ? `${res.locals.vnd(soDong)} hộp cần đóng` : 'Không có hộp chờ đóng'],
    ['thu', '/don-hang?loc=no', 'wallet', 'Thu tiền', chuaTra ? `${chuaTra} đơn chưa trả đủ` : 'Khách đã trả đủ'],
    ...(q('kho') ? [] : [['quy', '/so-quy?mo=phieu-chi', 'pen', 'Ghi chi tiền', 'Lập phiếu chi'], ['ncc', '/nha-cung-cap', 'building', 'Trả nhà cung cấp', ncNo.length ? `Đang nợ ${ncNo.length} nơi` : 'Không còn nợ'], ['von', '/bao-cao', 'chart', 'Báo cáo', 'Doanh thu, lãi']]),
  ].filter(([v]) => q(v));
  res.render('tong-quan', { title: 'Tổng quan', kyXem, KY_TQ, viec, vat, nay, qua, thang, cungKy, traNay, traKy, tonKho, anh, no, canGiao, giao: await giao.tienDo(canGiao.map((o) => o.id)), thieu: mau.filter((h) => h.thieu && !h.coCT), canDong, sapHet, ganDay, choGia, homNay: today, khachNo: khach.filter((k) => k.no > 0).sort((a, b) => b.no - a.no) });
});

/* ---------- Hàng hóa ---------- */
const tonDt = (h) => (h.daDem ? h.ton : 0);
const XEP_HANG = { moi: ['Mới thêm trước', (x, y) => y.id - x.id], cu: ['Cũ nhất trước', (x, y) => x.id - y.id], 'ten-za': ['Tên Z đến A', (x, y) => y.name.localeCompare(x.name, 'vi')], 'gia-cao': ['Giá cao trước', (x, y) => (y.price || 0) - (x.price || 0)], 'gia-thap': ['Giá thấp trước', (x, y) => (x.price || 0) - (y.price || 0)], 'ton-nhieu': ['Tồn nhiều trước', (x, y) => tonDt(y) - tonDt(x)], 'ton-it': ['Tồn ít trước', (x, y) => tonDt(x) - tonDt(y)] };
/** Món nhiều màu gom về một dòng tên chung: số cộng mọi màu, ảnh lấy của tên chung hoặc của màu đầu tiên có ảnh. cac: từng màu. */
function gomMau(rows) {
  const con = mauHang.gom(rows.filter((h) => h.is_active || h.ton)); const co = new Set(rows.map((h) => h.id));
  return rows.filter((h) => !h.cha_id || !co.has(h.cha_id)).map((h) => { const cac = con.get(h.id); if (!cac) return h; const cong = (k) => h[k] + cac.reduce((t, m) => t + m[k], 0);
    return { ...h, cac, rieng: h, image_id: h.image_id || cac.find((m) => m.image_id)?.image_id || null, daDem: h.daDem || cac.some((m) => m.daDem), ton: cong('ton'), giu: cong('giu'), thieu: cong('thieu') }; });
}
router.get('/hang-hoa', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const loc = ['con', 'het', 'thieu', 'chua', 'nghi'].includes(req.query.loc) ? req.query.loc : '';
  const nhom = String(req.query.nhom || '').slice(0, 60); const loai = req.query.loai === 'mon' ? 'mon' : 'hop'; const gia = loai === 'mon' && duoc(req.user, 'von') ? await lo.gia() : null;
  const xep = Object.hasOwn(XEP_HANG, String(req.query.xep)) ? req.query.xep : '';
  const moiLoai = gomMau(await kho.bang({ nghi: loc === 'nghi', goc: true })); const tat = moiLoai.filter((h) => h.loai === loai); const cacNhom = [...new Set(tat.map((h) => h.nhom).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'vi'));
  const rows = tat.filter((h) => !nhom || h.nhom === nhom)
    .filter((h) => (loc === 'con' ? h.daDem && h.ton > 0 : loc === 'het' ? !h.daDem || h.ton <= 0 : loc === 'thieu' ? h.thieu : loc === 'chua' ? !h.daDem : loc === 'nghi' ? !h.is_active : true)); if (xep) rows.sort(XEP_HANG[xep][1]);
  
  // Mở trang có sẵn chữ tìm: xếp giống hệt lúc gõ trên máy khách, dòng không khớp vẫn có trong trang nhưng ẩn đi
  const tenTim = (h) => (h.cac ? [h.name, ...h.cac.flatMap((m) => [m.mau, m.sku])].join(' ') : h.name); const cot = (h) => ({ ten: tenTim(h), ma: h.sku, nhom: h.nhom }); const { khop, gan } = q ? timHang.tao(rows, cot)(q) : { khop: rows, gan: [] }; const hien = new Set([...khop, ...gan]); const gon = (h) => [h.id, tenTim(h), h.sku || '', h.nhom || '', tonDt(h), h.giu];
  const kia = moiLoai.filter((h) => h.loai !== loai); if (req.query.xuat) return gui(res, 'Danh-sach-hang-hoa', HANG(duoc(req.user, 'von')), khop.flatMap((h) => (h.cac ? [...(h.rieng.ton || h.rieng.giu ? [h.rieng] : []), ...h.cac] : [h])).map(dongHang));
  res.render('hang-hoa', { title: loai === 'mon' ? 'Món lẻ' : 'Hàng hóa', rows: [...hien, ...rows.filter((h) => !hien.has(h))], khop, gan, hien, benKia: q ? timHang.tao(kia, cot)(q).khop.length : 0, duTim: { ds: rows.map(gon), khac: kia.map(gon) }, q, loc, loai, nhom, cacNhom, gia, xep, XEP_HANG, tong: { ton: khop.reduce((t, h) => t + tonDt(h), 0), giu: khop.reduce((t, h) => t + h.giu, 0) } });
});
router.get('/hang-hoa/file-mau', (req, res) => gui(res, 'Mau-nhap-hang-hoa', HANG(duoc(req.user, 'von')).filter((x) => x && x.key !== 'giu'), [
  { lh: 'Hộp quà', nhom: 'Hộp Tết', sku: 'VIDU01', name: 'Hộp quà ví dụ (xóa dòng này)', price: 650000, gia_10: 600000, gia_50: 580000, gia_100: 550000, cost_price: 400000, cost_price_si: 380000, tonDem: 0, kd: 'Có' },
  { lh: 'Món lẻ', nhom: 'Bánh', sku: 'VIDU02', name: 'Bánh ví dụ 200g (xóa dòng này)', don_vi: 'hộp', cost_price: 90000, ch: 'Có', kd: 'Có' }]));
router.post('/hang-hoa/nhap-file', docFile, async (req, res) => {
  const co = (k) => req.query[k] === '1'; const coVon = duoc(req.user, 'von');
  const r = await nhapFile.hangHoa(req.body, { loaiMac: req.query.loai === 'mon' ? 'mon' : 'hop', doiTen: co('ten'), capNhatTon: co('ton'), capNhatVon: co('von') && coVon, coVon, thu: !co('ghi'), by: req.user.ten });
  if (co('ghi') && !r.loi.length) bao(req, 'success', `Đã nhập file: thêm ${r.them} hàng, sửa ${r.sua} hàng${r.ton ? `, cập nhật tồn ${r.ton} hàng (phiếu ${r.phieu})` : ''}.`);
  res.json(r);
});
const docHang = (b) => ({ ...(b.mau !== undefined && { mau: b.mau }), nhom: b.nhom, name: b.name, sku: b.sku, anh: b.anh, bo_anh: b.bo_anh === '1', ma_tu: b.ma_tu === '1', loai: b.loai === 'mon' ? 'mon' : 'hop', don_vi: b.don_vi, co_han: b.co_han === '1', is_active: b.is_active === '1', ...Object.fromEntries(Object.keys(hang.GIA).map((k) => [k, so(b[k])])) });
router.get('/hang-hoa/ma-goi-y', async (req, res) => res.json({ ma: await require('../lib/ma-mon').goiY(String(req.query.ten || '').slice(0, 200)) }));
router.get('/hang-hoa/moi', (req, res) => res.render('hang-sua', { title: 'Thêm hàng', h: null, mon: req.query.loai === 'mon', loi: null, giaPhieu: null }));
router.get('/hang-hoa/:id', async (req, res, next) => {
  const tat = await kho.bang({ nghi: true, goc: true }); const id = Number(req.params.id); const nha = tat.find((x) => x.id === id)?.cha_id || id;
  const h = gomMau(tat.filter((x) => x.id === id || (nha === id && x.cha_id === id))).find((x) => x.id === id); if (!h) return next();
  const cac = tat.filter((x) => x.cha_id === nha && (x.is_active || x.ton || x.id === id)); const goc = h.cha_id ? tat.find((x) => x.id === nha) : h; // các màu cùng tên chung
  const caNha = [h.id, ...(h.cac || []).map((m) => m.id)]; const mon = h.loai === 'mon'; const gia = await lo.gia(); const ct = mon ? null : (await dh.congThuc([h.id])).get(h.id) || null;
  const ten = new Map((await db('products').where({ loai: 'mon' }).select('id', 'name', 'don_vi')).map((m) => [m.id, m]));
  res.render('the-kho', { title: h.name, h, mon, cac, goc, ls: await kho.lichSu(caNha), LOAI: kho.LOAI, ct: ct && { cong: ct.cong, von: dh.tamTinh(ct, gia), ds: ct.ds.map((m) => ({ ...m, ...ten.get(m.id), gia: gia.moi(m.id) })) },
    lots: mon ? (await lo.tonLo(caNha)).map((l) => ({ ...l, gia: gia.lo(l.id, l.han), ...(!h.cac ? {} : l.id === h.id ? { mau: lo.tach(l.han).mau, han: lo.ngay(l.han) } : { mau: h.cac.find((m) => m.id === l.id).mau }) })) : [], giaMua: mon ? gia.moi(h.id) : null, nay: todayVN(),
    trongHop: mon ? await db('cong_thuc as c').join('products as p', 'p.id', 'c.product_id').join('products as m', 'm.id', 'c.mon_id').whereIn('c.mon_id', caNha).orderBy('p.name').select('p.id', 'p.name', 'c.qty', 'c.mon_id', 'm.mau') : [] });
});
/** Món đã nhập theo phiếu thì trang sửa hiện đúng giá trên phiếu, không để ô trống. */
const giaPhieu = async (id) => (id ? (await lo.gia([Number(id)])).phieu(Number(id)) : null);
router.get('/hang-hoa/:id/sua', async (req, res, next) => {
  const h = Number(req.params.id) ? await db('products').where({ id: Number(req.params.id) }).first() : null; if (h?.cha_id) h.name = (await db('products').where({ id: h.cha_id }).first('name')).name; // màu: ô tên là tên chung
  return h ? res.render('hang-sua', { title: h.name, h, mon: h.loai === 'mon', loi: null, giaPhieu: await giaPhieu(h.id) }) : next();
});
router.post(['/hang-hoa', '/hang-hoa/:id'], async (req, res) => {
  const id = Number(req.params.id) || null; const moi = docHang(req.body);
  // Người không được xem giá vốn thì không sửa được giá vốn: giữ số đang có
  if (!duoc(req.user, 'von')) Object.assign(moi, { cost_price: null, cost_price_si: null }, id ? await db('products').where({ id }).first('cost_price', 'cost_price_si') : null);
  const r = await db.transaction((trx) => hang.luu(id, moi, trx));
  if (r.error) return res.status(422).render('hang-sua', { title: 'Hàng hóa', h: { ...moi, id, cha_id: id && (await db('products').where({ id }).first('cha_id'))?.cha_id }, mon: moi.loai === 'mon', loi: r.error, giaPhieu: await giaPhieu(id) });
  bao(req, 'success', `Đã lưu ${moi.name}.`);
  res.redirect(`${G}/hang-hoa/${r.id}`);
});

/** Trang của món nhiều màu: thêm màu (chỉ tạo mã, số lượng có khi nhập hàng), xóa màu thêm nhầm, chọn giỏ nào dùng màu nào. */
router.post('/hang-hoa/:id/them-mau', async (req, res) => {
  const r = await require('../lib/kiem-hang').themMau(req.params.id, { mau: String(req.body.mau || ''), ...(req.body.anh && { anh: req.body.anh }) }, req.user.ten, duoc(req.user, 'von')); const m = r.id && await db('products').where({ id: r.id }).first('mau');
  bao(req, r.error ? 'error' : 'success', r.error || `Đã thêm màu ${m.mau}.`); res.redirect(`${G}/hang-hoa/${Number(req.params.id) || ''}`);
});
router.post('/hang-hoa/:id/xoa-mau', async (req, res) => {
  const r = await require('../lib/kiem-hang').xoaMau(req.params.id, req.user.ten); bao(req, r.error ? 'error' : 'success', r.error || `Đã xóa màu ${r.mau}.`); res.redirect(`${G}/hang-hoa/${r.goc || Number(req.params.id) || 0}`);
});
router.post('/hang-hoa/:id/chon-mau', async (req, res) => {
  const id = Number(req.params.id) || 0; const chon = Object.entries(req.body).map(([k, v]) => ({ hop: Number(/^gio_(\d+)$/.exec(k)?.[1]) || 0, mau: Number(v) || 0 })).filter((x) => x.hop && x.mau);
  const r = chon.length ? await dh.chonMau(id, chon) : { error: 'Chọn màu cho giỏ rồi bấm Lưu.' }; bao(req, r.error ? 'error' : 'success', r.error || `Đã chọn màu cho ${r.n} giỏ.`); res.redirect(`${G}/hang-hoa/${id}`);
});

const PHIEU = {
  'nhap-hang': { loai: 'nhap', ten: 'Nhập hàng', cot: 'Số lượng nhập' },
  'kiem-kho': { loai: 'kiem', ten: 'Kiểm kho', cot: 'Thực tế' },
  'xuat-khac': { loai: 'xuat', ten: 'Xuất khác', cot: 'Số lượng xuất' },
};
const LOI_DAI = 'Phiếu quá dài, mỗi phiếu tối đa 2.000 dòng.';
/** Hàng để chọn trên phiếu. ids: chỉ lấy các mẫu này (sau khi đọc file). */
async function hangPhieu(req, loai, ids = null) {
  const [bang, lots, gia] = await Promise.all([kho.bang({ nghi: loai !== 'nhap' || !!ids, goc: !!ids }), lo.tonLo(), lo.gia()]); const canMua = loai === 'nhap' && req.query.can === '1';
  return bang.filter((h) => (ids ? ids.has(h.id) : loai === 'nhap' && h.soMau ? canMua && h.thieu : h.is_active || h.ton)).map((h) => {
    const mon = h.loai === 'mon'; const g = mon ? gia.moi(h.id) : h.cost_price_si ?? h.cost_price;
    return { id: h.id, ma: h.sku || '', ten: h.name, dvt: h.don_vi || '', nhom: h.nhom || '', anh: h.image_id, ton: h.ton, daDem: h.daDem, von: g == null || !duoc(req.user, 'von') ? '' : Math.round(g), mon, coHan: !!h.co_han, ...(mon && loai !== 'nhap' ? { lo: lots.filter((l) => l.id === h.id).map((l) => ({ han: l.han, ton: l.ton })) } : {}), ...(canMua && mon && h.thieu ? { can: h.thieu } : {}) };
  });
}
/** cho: phiếu hàng mới về đang điền giá { phieu, ban, nguoi, luc }, số lượng đã có sẵn. */
async function trangPhieu(req, res, duong, { san = [], loi = null, kk = null, note = '', cho = null, nccId = null } = {}) {
  const p = cho ? { ...PHIEU[duong], ten: 'Điền giá' } : PHIEU[duong]; const mau = await hangPhieu(req, p.loai); const thieu = new Set(san.map((l) => l.id)); mau.forEach((h) => thieu.delete(h.id));
  if (thieu.size) mau.push(...await hangPhieu(req, p.loai, thieu)); // hàng đã ngừng bán nhưng có trong phiếu tạm
  res.status(loi ? 422 : 200).render('phieu-tao', { khongHan: p.loai === 'nhap' && !lo.HAN_NHAP, title: `${p.ten}: ${cho?.phieu || kk || 'tạo phiếu'}`, p, duong, cho, choGia: duong === 'nhap-hang' && !cho ? await hangVe.choGia() : [], hang: mau, san, loi, kk, note, ncc: p.loai === 'nhap' ? await db('nha_cung_cap').orderBy('ten') : [], nccId: nccId || Number(req.query.ncc || req.body?.ncc) || null, layHd: req.body?.lay_hd !== '0' });
}
const docDong = (v) => { const raw = docJson(v); return (Array.isArray(raw) ? raw : []).slice(0, kiem.TOI_DA + 1).map((l) => ({ id: Number(l?.id) || 0, han: String(l?.han || '').slice(0, 60) || null, nsx: String(l?.nsx || '').slice(0, 10) || null, sl: String(l?.sl ?? '').trim() === '' ? null : so(l.sl), gia: String(l?.gia ?? '').trim() === '' ? null : so(l.gia) })); };

const thanhDong = (dong) => dong.map((l) => ({ productId: l.id, qty: l.sl ?? NaN, giaNhap: l.gia, han: l.han }));
/** Tiền và nhà cung cấp ghi trên phiếu nhập. Gõ tên nhà cung cấp mới thì thêm luôn, trùng tên thì dùng nơi đã có. */
async function tienNhap(req) {
  const b = req.body; let nccId = Number(b.ncc) || null;
  if (b.ncc === 'moi') {
    if (!duoc(req.user, 'ncc')) return { error: 'Chọn nhà cung cấp trong danh sách.' };
    const khoa = slugify(b.ncc_ten); nccId = (khoa && (await db('nha_cung_cap').select('id', 'ten')).find((n) => slugify(n.ten) === khoa)?.id) || null;
    if (!nccId) { const r = await ncc.luu(null, { ten: b.ncc_ten, noDau: 0 }, req.user.ten); if (r.error) return r; nccId = r.id; }
  }
  return nccId ? { nccId, layHd: b.lay_hd !== '0', giam: so(b.giam), tra: so(b.tra), cach: b.cach } : { nccId: null, layHd: false, giam: 0, tra: 0 };
}
/** Hóa đơn VAT có thể về trước khi ghi phiếu: ghép luôn. → câu báo thêm nếu còn chờ hóa đơn */
const choHd = async (nccId, phieu) => { if (!nccId) return ''; await hdVat.soatLai(); return (await hdVat.phieuNhap(db, phieu))[0]?.tt === 'cho' ? ' Đang chờ hóa đơn VAT.' : ''; };

for (const [duong, p] of Object.entries(PHIEU)) {
  if (p.loai !== 'kiem') router.get(`/${duong}`, async (req, res) => {
    const nhap = p.loai === 'nhap'; const von = duoc(req.user, 'von'); const q = nhap ? String(req.query.q || '').trim().slice(0, 60) : ''; const loc = nhap && ['cho', 'xong', 'huy'].includes(req.query.loc) ? req.query.loc : ''; const ky = nhap && Object.hasOwn(KY_TQ, String(req.query.ky)) ? req.query.ky : '';
    let ds = await kho.dsPhieu(p.loai, req.query.xuat || q || loc || ky ? 100000 : 60);
    if (loc) ds = ds.filter((x) => (x.nhap?.da_huy ? 'huy' : x.choGia ? 'cho' : 'xong') === loc);
    if (ky) { const r = chonKy(ky); const tu = new Date(`${r.from}T00:00:00+07:00`); const den = new Date(new Date(`${r.to}T00:00:00+07:00`).getTime() + 86400000); ds = ds.filter((x) => { const d = toDate(x.created_at); return d >= tu && d < den; }); }
    if (q) { const tu = slugify(q).split('-').filter(Boolean); ds = tu.length ? ds.filter((x) => { const chu = [x.phieu, x.nhap?.ten, x.note, ...x.dong.flatMap((d) => [d.name, d.sku])].map(slugify).join(' '); return tu.every((t) => chu.includes(t)); }) : []; }
    if (req.query.xuat && p.loai === 'nhap') return gui(res, 'Danh-sach-nhap-hang', [c('Mã nhập hàng', 'phieu', 18), c('Thời gian', 'created_at', 17, 'datetime'), c('Nhà cung cấp', 'ten', 28), S('Số lượng', 'sl'), von && T('Tổng tiền hàng', 'tien'), von && T('Giảm giá', 'giam'), von && T('Cần trả NCC', 'can'), c('Trạng thái', 'tt', 16), c('Người tạo', 'created_by'), c('Ghi chú', 'note', 30)],
      ds.map((x) => ({ ...x, ten: x.nhap?.ten, sl: x.tongSl, giam: x.nhap?.giam, can: x.nhap?.ncc_id ? x.nhap.tien_hang - x.nhap.giam : null, tt: x.nhap?.da_huy ? 'Đã hủy' : x.choGia ? 'Chờ giá' : 'Đã nhập hàng' })));
    res.render('phieu', { title: p.ten, p, duong, ds, q, loc, ky, KY_TQ });
  });
  router.get(`/${duong}/tao`, async (req, res) => (p.loai === 'nhap' && req.query.ds ? res.json(await hangPhieu(req, p.loai)) : trangPhieu(req, res, duong))); // ?ds: phiếu đang mở hỏi lại danh sách món
  if (p.loai !== 'xuat') router.post(`/${duong}/doc-file`, docFile, async (req, res) => {
    const r = await nhapFile.phieu(req.body, { loai: p.loai, them: req.query.them === '1' });
    res.json({ ...r, hang: r.dong.length ? await hangPhieu(req, p.loai, new Set(r.dong.map((l) => l.id))) : [] });
  });
  if (p.loai !== 'kiem') router.post(`/${duong}`, async (req, res) => {
    const dong = docDong(req.body.data); const tien = p.loai === 'nhap' ? await tienNhap(req) : {};
    const r = tien.error ? tien : dong.length > kiem.TOI_DA ? { error: LOI_DAI } : await kho.ghiPhieu({ loai: p.loai, lines: thanhDong(dong), note: req.body.note, by: req.user.ten, ...tien });
    if (r.error) return trangPhieu(req, res, duong, { san: dong, loi: r.error, note: String(req.body.note || ''), nccId: tien.nccId }); // giữ nguyên các dòng đang gõ
    bao(req, 'success', `Đã lưu phiếu ${r.phieu}.${await choHd(tien.nccId, r.phieu)}`); res.redirect(`${G}/${duong}?xong=${duong}`);
  });
}

/* ---------- Kiểm kho ---------- */
router.get('/kiem-kho', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40); const tt = Object.hasOwn(kiem.TT, String(req.query.tt || '')) ? req.query.tt : ''; const kyXem = ['hom-nay', '7-ngay', 'thang-nay', 'thang-truoc', 'nam-nay'].includes(req.query.ky) ? req.query.ky : '';
  const ds = await kiem.danhSach({ q, tt, kyXem, limit: req.query.xuat ? 2000 : 200 }); const von = duoc(req.user, 'von'); const chung = [c('Mã kiểm kho', 'phieu', 16), c('Thời gian', 'created_at', 17, 'datetime'), c('Trạng thái', 'tt', 16)];
  if (req.query.xuat === 'chi-tiet') return gui(res, 'Kiem-kho-chi-tiet', [...chung, ...KIEM(von)], ds.flatMap((p) => p.dong.map((l) => ({ ...l, phieu: p.phieu, created_at: p.created_at, tt: kiem.TT[p.trang_thai] }))));
  if (req.query.xuat) return gui(res, 'Danh-sach-kiem-kho', [...chung, S('Tổng thực tế', 'thucTe', 14), S('Tổng chênh lệch', 'lech', 16), S('SL lệch tăng', 'tang', 14), S('SL lệch giảm', 'giam', 14), von && T('Giá trị lệch', 'gt'), c('Ngày cân bằng', 'xong_luc', 17, 'datetime'), c('Người tạo', 'created_by'), c('Người cân bằng', 'xong_by', 16), c('Ghi chú', 'note', 30)], ds.map((p) => ({ ...p, gt: p.gtTang + p.gtGiam, tt: kiem.TT[p.trang_thai] })));
  res.render('kiem-kho', { title: 'Phiếu kiểm kho', ds, q, tt, ky: kyXem, TT: kiem.TT });
});
router.get('/kiem-kho/file-mau', async (req, res) => {
  const dong = (await hangPhieu(req, 'kiem')).flatMap((h) => (h.mon && h.lo.length ? h.lo : [{ han: null, ton: h.ton }]).map((l) => ({ ma: h.ma, ten: h.ten, nhom: h.nhom || (h.mon ? 'Món lẻ' : 'Hộp quà'), dvt: h.dvt, han: lo.ngay(l.han), ton: l.ton })));
  gui(res, 'Mau-kiem-kho', KIEM(false).filter((x) => x && x.key !== 'lech'), dong);
});
router.post('/kiem-kho', async (req, res) => {
  const b = req.body; const lines = docDong(b.data); const kk = String(b.phieu || '').slice(0, 40) || null; const xong = b.lam === 'xong';
  const r = lines.length > kiem.TOI_DA ? { error: LOI_DAI } : await kiem.luu({ phieu: kk, lines, note: b.note, by: req.user.ten, xong });
  if (r.error) return trangPhieu(req, res, 'kiem-kho', { san: lines, loi: r.error, kk, note: String(b.note || '') });
  const u = `${G}/kiem-kho/${r.phieu}`; if (b.lam === 'in') return res.redirect(`${u}?in=1`);
  bao(req, 'success', xong ? `Đã cân bằng kho theo phiếu ${r.phieu}.` : `Đã lưu tạm phiếu ${r.phieu}. Kho chưa thay đổi.`); res.redirect(u);
});
router.get('/kiem-kho/:phieu', async (req, res, next) => {
  const p = await kiem.mot(req.params.phieu); if (!p) return next(); const von = duoc(req.user, 'von');
  if (req.query.xuat) return gui(res, `Kiem-kho-${p.phieu}`, KIEM(von), p.dong);
  if (req.query.in) return res.render('in-phieu', { tieuDe: 'PHIẾU KIỂM KHO', ma: p.phieu, luc: p.created_at, ve: `${G}/kiem-kho/${p.phieu}${p.trang_thai === 'tam' ? '/sua' : ''}`, dau: [['Người tạo', p.created_by], ['Trạng thái', kiem.TT[p.trang_thai]]], note: p.note, trong: p.trang_thai === 'tam' ? 8 : 0, ky: ['Người kiểm', 'Thủ kho'],
    cot: [['Mã hàng', 'ma'], ['Tên hàng', 'ten'], ['ĐVT', 'dvt'], ['Hạn sử dụng', 'h'], ['Tồn kho', 'ton', 1], ['Thực tế', 'sl', 1, 1], ['Lệch', 'lech', 1, 1], ['Ghi chú', 'x', 0, 1]], dong: p.dong.map((l) => ({ ...l, h: l.han ? ymd(l.han) : '' })) });
  res.render('kiem', { title: `Phiếu kiểm ${p.phieu}`, p, TT: kiem.TT });
});
router.get('/kiem-kho/:phieu/sua', async (req, res, next) => {
  const p = await kiem.mot(req.params.phieu); if (!p) return next(); if (p.trang_thai !== 'tam') return res.redirect(`${G}/kiem-kho/${p.phieu}`);
  return trangPhieu(req, res, 'kiem-kho', { san: p.ds, kk: p.phieu, note: p.note || '' });
});
router.post('/kiem-kho/:phieu/huy', async (req, res) => {
  const r = await kiem.huy(req.params.phieu, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã hủy phiếu ${req.params.phieu}.${r.tam ? '' : ' Tồn kho đã trả về như trước khi kiểm.'}${r.giu.length ? ` ${r.giu.length} hàng đã kiểm lại sau phiếu này nên giữ nguyên số tồn.` : ''}`);
  res.redirect(`${G}/kiem-kho`);
});

router.get('/nhap-hang/:phieu', async (req, res, next) => {
  const [x] = await kho.dsPhieu('nhap', 1, req.params.phieu);
  if (!x) return next(); const von = duoc(req.user, 'von'); const dong = x.dong.map((d) => ({ ma: d.sku || '', ten: d.name, han: lo.ngay(d.han_dung), h: d.han_dung ? ymd(d.han_dung) : '', sl: d.delta, gia: von ? d.gia_nhap : null, tt: von && d.gia_nhap != null ? d.gia_nhap * d.delta : null }));
  if (req.query.xuat) return gui(res, `Nhap-hang-${x.phieu}`, [c('Mã hàng', 'ma'), c('Tên hàng', 'ten', 38), c('Hạn sử dụng', 'han', 14, 'date'), S('Số lượng', 'sl'), von && T('Đơn giá', 'gia'), von && T('Thành tiền', 'tt')], dong);
  if (req.query.in) return res.render('in-phieu', { tieuDe: 'PHIẾU NHẬP HÀNG', ma: x.phieu, luc: x.created_at, ve: `${G}/nhap-hang/${x.phieu}`, dau: [['Nhà cung cấp', x.nhap?.ten], ['Người tạo', x.created_by]], note: x.note, trong: 0, ky: ['Người giao', 'Người nhận'], tong: von ? x.tien : null,
    cot: [['Mã hàng', 'ma'], ['Tên hàng', 'ten'], ['Hạn sử dụng', 'h'], ['Số lượng', 'sl', 1], ...(von ? [['Đơn giá', 'gia', 1], ['Thành tiền', 'tt', 1]] : [])], dong });
  const [vat] = duoc(req.user, 'ncc') ? await hdVat.phieuNhap(db, x.phieu) : [];
  res.render('phieu-nhap', { title: `Phiếu nhập ${x.phieu}`, x, vat: vat || null, hd: hdVat, quaHd: false, coHang: true, dien: duoc(req.user, 'kho') && hangVe.suaDuoc(x, von) ? (x.choGia ? 'Điền giá' : 'Ghi nhà cung cấp') : '' });
});
/* Điền giá cho hàng mới về: người nhận hàng đã ghi số lượng, hàng đã vào kho, ở đây chỉ thêm tiền */
const dangCho = async (req) => { const [x] = await kho.dsPhieu('nhap', 1, req.params.phieu); return x && { x, duoc: hangVe.suaDuoc(x, duoc(req.user, 'von')), cho: { phieu: x.phieu, ban: hangVe.dau(x.dong), nguoi: x.created_by, luc: x.created_at }, san: x.dong.map((d) => ({ id: d.product_id, han: d.han_dung || null, nsx: null, sl: d.delta, gia: d.gia_nhap, cu: true })) }; };
router.get('/nhap-hang/:phieu/gia', async (req, res, next) => {
  const d = await dangCho(req); if (!d) return next(); if (!d.duoc) return res.redirect(`${G}/nhap-hang/${d.x.phieu}`); // đã điền giá rồi thì mở phiếu ra xem
  return trangPhieu(req, res, 'nhap-hang', { cho: d.cho, san: d.san, note: d.x.note || '' });
});
router.post('/nhap-hang/:phieu/gia', async (req, res, next) => {
  const d = await dangCho(req); if (!d) return next(); const { phieu } = d.x; const b = req.body; const dong = docDong(b.data); const tien = d.duoc ? await tienNhap(req) : {};
  const r = !d.duoc ? { error: `Phiếu ${phieu} ${d.x.nhap?.da_huy ? 'đã hủy' : 'đã ghi tiền rồi'}.` } : tien.error ? tien : dong.length > kiem.TOI_DA ? { error: LOI_DAI } : await hangVe.sua({ phieu, ban: String(b.ban || '-'), lines: thanhDong(dong), note: b.note, by: req.user.ten, tien });
  if (!r.error) { bao(req, 'success', `Đã ghi giá phiếu ${phieu}.${r.giu.length ? ` ${r.giu.length} mặt hàng đã kiểm sau khi hàng về nên giữ nguyên số tồn.` : ''}${await choHd(tien.nccId, phieu)}`); return res.redirect(`${G}/nhap-hang`); }
  const m = await dangCho(req); if (!m?.duoc) { bao(req, 'error', r.error); return res.redirect(`${G}/nhap-hang/${phieu}`); }
  // Người nhận hàng vừa sửa số: lấy số mới, giữ giá đang gõ
  const doi = m.cho.ban !== b.ban; const gia = new Map(dong.map((l) => [lo.khoa(l.id, l.han), l.gia])); const cu = new Set(m.san.map((l) => lo.khoa(l.id, l.han)));
  return trangPhieu(req, res, 'nhap-hang', { cho: m.cho, loi: r.error, note: String(b.note || ''), nccId: tien.nccId, san: doi ? m.san.map((l) => ({ ...l, gia: gia.get(lo.khoa(l.id, l.han)) ?? l.gia })) : dong.map((l) => ({ ...l, cu: cu.has(lo.khoa(l.id, l.han)) })) });
});
router.post('/nhap-hang/:phieu/huy', async (req, res) => {
  const r = await kho.huyNhap(req.params.phieu, req.user.ten); if (!r.error) await hdVat.soatLai();
  bao(req, r.error ? 'error' : 'success', r.error || `Đã hủy phiếu ${req.params.phieu}.${r.giu.length ? ` ${r.giu.length} mẫu đã kiểm kho sau phiếu này nên giữ nguyên số tồn.` : ''} Tiền đã trả nhà cung cấp (nếu có) vẫn còn trong Sổ quỹ.`);
  res.redirect(`${G}/nhap-hang`);
});

/* ---------- Nhà cung cấp ---------- */
router.get('/nha-cung-cap', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const loc = req.query.loc === 'no' ? 'no' : '';
  const rows = (await ncc.danhSach()).filter((n) => (!loc || n.no > 0) && (!q || n.khoa.includes(slugify(q) || '\n') || n.ma.includes(q.toUpperCase()) || (/\d/.test(q) && String(n.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '')))));
  if (req.query.xuat) return gui(res, 'Nha-cung-cap', [c('Mã', 'ma'), c('Tên', 'ten', 30), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Mã số thuế', 'mst'), T('Tổng mua', 'tongMua'), T('Đã trả', 'daTra'), T('Còn nợ', 'no')], rows);
  res.render('nha-cung-cap', { title: 'Nhà cung cấp', rows, q, loc });
});
router.get('/nha-cung-cap/:id', async (req, res, next) => {
  const n = (await ncc.danhSach()).find((x) => x.id === Number(req.params.id));
  if (!n) return next();
  res.render('ncc', { title: n.ten, n, homNay: todayVN() });
});
router.post(['/nha-cung-cap', '/nha-cung-cap/:id'], async (req, res) => {
  const b = req.body; const id = Number(req.params.id) || null;
  const r = await ncc.luu(id, { ten: b.ten, phone: b.phone, address: b.address, note: b.note, noDau: so(b.no_dau), mst: b.mst }, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã lưu nhà cung cấp ${b.ten}.`); if (!r.error) await hdVat.soatLai();
  res.redirect(`${G}/nha-cung-cap${r.id || id ? `/${r.id || id}` : ''}`);
});
router.post('/nha-cung-cap/:id/tra', async (req, res) => {
  const b = req.body;
  const r = await ncc.tra(Number(req.params.id), { amount: so(b.amount), paidOn: b.paid_on, method: b.method, note: b.note }, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || (r.no < 0 ? `Đã trả ${r.ten}. Đang trả trước ${money(-r.no)}.` : `Đã trả ${r.ten}. Còn nợ ${money(r.no)}.`));
  res.redirect(`${G}/nha-cung-cap/${Number(req.params.id)}`);
});
router.post('/nha-cung-cap/:id/xoa', async (req, res) => {
  const r = await ncc.xoa(Number(req.params.id));
  bao(req, r.error ? 'error' : 'success', r.error || `Đã xóa nhà cung cấp ${r.ten}.`);
  res.redirect(`${G}/nha-cung-cap`);
});

/* ---------- Trả hàng ---------- */
router.get('/tra-hang', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const loc = ['da-tra', 'huy'].includes(req.query.loc) ? req.query.loc : '';
  const rows = (await traHang.danhSach({ q })).filter((t) => !loc || !!t.da_huy === (loc === 'huy'));
  res.render('tra-hang', { title: 'Trả hàng', rows, q, loc });
});
router.get('/tra-hang/tao', async (req, res) => {
  if (Number(req.query.don)) {
    const order = await db('orders').where({ id: Number(req.query.don) }).first();
    const loi = traHang.khongTraDuoc(order);
    if (loi) { bao(req, 'error', loi); return res.redirect(`${G}/tra-hang/tao`); }
    return res.render('tra-hang-tao', { title: 'Trả hàng', order, t: await traHang.tinhTra(order), conNo: tt.conNo(order), homNay: todayVN() });
  }
  const q = String(req.query.q || '').trim().slice(0, 60);
  const rows = await db('orders').where({ status: 'completed' }).whereNot('payment_status', 'refunded')
    .modify((s) => q && s.where((w) => w.where('code', 'like', `%${q}%`).orWhere('phone', 'like', `%${q}%`).orWhere('customer_name', 'like', `%${q}%`))).orderBy('id', 'desc').limit(50);
  res.render('tra-hang-chon', { title: 'Chọn hóa đơn trả hàng', rows, q });
});
router.post('/tra-hang', async (req, res) => {
  const b = req.body; const raw = docJson(b.data); const maDon = Number(b.don) || 0;
  const r = await traHang.tao(maDon, { lines: (Array.isArray(raw) ? raw : []).slice(0, 200).map((l) => ({ id: Number(l.id) || 0, sl: Number(l.sl) })), phi: so(b.phi), ngay: b.ngay, method: b.method, nhapKho: b.hong !== '1', note: b.note }, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã lưu phiếu trả ${r.ma}. ${r.hoan ? `Cần đưa lại khách ${money(r.hoan)}.` : `Đã trừ ${money(r.tra)} vào nợ của đơn.`}`);
  res.redirect(r.error ? `${G}/tra-hang/tao${maDon ? `?don=${maDon}` : ''}` : `${G}/tra-hang/${r.id}`);
});
router.get('/tra-hang/:id', async (req, res, next) => {
  const [t] = Number(req.params.id) ? await traHang.danhSach({ id: Number(req.params.id) }) : [];
  if (!t) return next();
  res.render('phieu-tra', { title: `Phiếu trả ${t.ma}`, t });
});
router.post('/tra-hang/:id/huy', async (req, res) => {
  const r = await traHang.huy(Number(req.params.id), req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã hủy phiếu trả ${r.ma}.`);
  res.redirect(`${G}/tra-hang`);
});

/* ---------- Sổ quỹ ---------- */
const NHOM_THU = Object.entries(quy.THU);
const NHOM_CHI = [...NHOM_CHI_PHI.map((c) => [`chi_phi|${c}`, c]), ['nop_thue|Thuế VAT', 'Nộp thuế VAT'], ['nop_thue|Thuế khác', 'Nộp thuế khác'], ['rut_tien', 'Rút tiền']];
const tenNguoi = async () => [...new Set([...await require('../lib/nguoi-chi').ds(), ...(await quy.noUng()).map((n) => n.ten)])].filter((t) => t !== 'Chưa rõ tên');
router.get('/so-quy', async (req, res) => {
  const chon = (v, ds) => (ds.includes(v) ? v : '');
  let ky = chon(req.query.ky, ['hom-nay', '7-ngay', '30-ngay', 'thang-nay', 'thang-truoc', 'nam-nay', 'tuy']) || 'thang-nay';
  let r = chonKy(ky);
  if (ky === 'tuy' && laNgay(req.query.tu) && laNgay(req.query.den) && req.query.tu <= req.query.den) r = { from: req.query.tu, to: req.query.den };
  const q = String(req.query.q || '').trim().slice(0, 60); const k = slugify(q);
  const loai = chon(req.query.loai, ['thu', 'chi']); const q1 = chon(req.query.quy, ['cash', 'bank']);
  const s = await quy.soQuy({ ...r, quy: q1 });
  const rows = s.rows.filter((x) => (loai === 'thu' ? x.tien > 0 : loai === 'chi' ? x.tien < 0 : true) && (!q || slugify(`${x.ma} ${x.nguoi} ${x.note || ''} ${x.loai}`).includes(k || '\n')));
  if (req.query.xuat) return gui(res, 'So-quy', [c('Ngày', 'ngay', 12, 'date'), c('Mã phiếu', 'ma', 18), c('Loại', 'loai', 26), c('Người nộp/nhận', 'nguoi', 26), T('Thu (+) / Chi (−)', 'tien'), c('Quỹ', 'pt'), c('Người chi', 'chi', 26), c('Ghi chú', 'note', 30)], rows.map((x) => ({ ...x, chi: x.chi === '?' ? 'Chưa rõ' : x.chi, pt: quy.tenQuy(x) })));
  const cd = await require('../lib/settings').all(); const bot = await botChi.daNoi() ? { luc: Number(cd.bot_lan_cuoi), loi: cd.bot_loi } : null;
  res.render('so-quy', { title: 'Sổ quỹ', noUng: await quy.noUng(), bot, so: s, rows, q, loai, quy: q1, ky, ...r, homNay: todayVN(), nhomThu: NHOM_THU, nhomChi: NHOM_CHI, tenNguoi: await tenNguoi() });
});
const oPhieu = (b) => { const nhom = [...NHOM_THU, ...NHOM_CHI].find(([v]) => v === b.nhom); const [loai, category] = nhom ? nhom[0].split('|') : []; return { loai, category, amount: so(b.amount), ngay: b.ngay, method: b.method, nguoi: b.nguoi, note: b.note, ai: b.ai, moi: b.moi }; };
router.post('/so-quy', async (req, res) => {
  const r = await quy.lap(oPhieu(req.body), req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã lưu phiếu ${r.ma}.`);
  res.redirect(`${G}/so-quy`);
});
router.post('/so-quy/lay-bot', async (req, res) => {
  const r = await botChi.lay({ tay: true });
  bao(req, r.error ? 'error' : 'success', r.error || (r.moi || r.sua || r.xoa ? `Từ bot Telegram: ${[r.moi && `${r.moi} khoản mới`, r.sua && `${r.sua} khoản sửa`, r.xoa && `${r.xoa} khoản xóa`].filter(Boolean).join(', ')}.` : 'Bot chưa có khoản nào mới.'));
  res.redirect(`${G}/so-quy`);
});
router.post('/so-quy/nhap-da-dem', async (req, res) => {
  const ids = String(req.body.ids || '').split(',').map(Number); const bo = req.body.bo === '1'; const r = await quy.datDaDem(ids, !bo);
  bao(req, r.error ? 'error' : 'success', r.error || (bo ? 'Khoản này lại chờ lập phiếu nhập.' : `Đã ghi: hàng của ${r.n} khoản này có trong kho rồi, không cần lập phiếu nhập.`));
  res.redirect(`${G}/so-quy${req.body.ve === '1' && Number.isInteger(ids[0]) ? `/${ids[0]}` : ''}`);
});
router.post('/so-quy/so-du', async (req, res) => {
  const cash = so(req.body.cash); const bank = so(req.body.bank); const ngay = req.body.ngay;
  const loi = !Number.isInteger(cash) || !Number.isInteger(bank) ? 'Số dư không hợp lệ.' : !laNgay(ngay) || ngay > todayVN() ? 'Chọn ngày hợp lệ, không ở tương lai.' : '';
  if (!loi) await require('../lib/settings').save({ quy_tu_ngay: ngay, quy_dau_tien_mat: cash, quy_dau_ngan_hang: bank });
  bao(req, loi ? 'error' : 'success', loi || 'Đã lưu số dư ban đầu.');
  res.redirect(`${G}/so-quy`);
});
router.get('/so-quy/tien-ung', async (req, res) => {
  const ds = await quy.noUng(); const n = ds.find((x) => x.ten === req.query.ten) || ds[0] || null;
  res.render('tien-ung', { title: 'Công ty nợ lại', ds, n, homNay: todayVN() });
});
router.post('/so-quy/tien-ung', async (req, res) => {
  const b = req.body; const r = await quy.traUng({ ten: String(b.ten || ''), amount: so(b.amount), ngay: b.ngay, method: b.method, note: b.note }, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã ghi công ty trả lại ${r.ten}. Còn nợ ${money(r.con)}.`);
  res.redirect(`${G}/so-quy/tien-ung?ten=${encodeURIComponent(String(b.ten || ''))}`);
});
router.post('/so-quy/:id/nguoi-chi', async (req, res) => {
  const b = req.body; const id = Number(req.params.id) || 0; const nhom = [...NHOM_CHI.map(([v]) => v), 'nhap_hang'].find((v) => v === b.nhom);
  const [loai, category] = nhom ? nhom.split('|') : [];
  const r = await quy.datNguoi(id, { ai: b.ai, moi: b.moi, nhom: nhom ? [loai, category || { rut_tien: 'Rút tiền', nhap_hang: 'Nhập hàng' }[loai]] : null });
  if (!r.error) botChi.baoNgay();
  bao(req, r.error ? 'error' : 'success', r.error || `${r.ma}: người chi là ${r.ten}.`);
  // Về đúng chỗ đang xem trong bảng
  const q = new URLSearchParams([...new URLSearchParams(String(b.ve || ''))].filter(([k]) => ['ky', 'tu', 'den', 'loai', 'quy', 'q'].includes(k)));
  res.redirect(`${G}/so-quy?${q}#p${id}`);
});
router.get('/so-quy/:id', async (req, res, next) => {
  const x = Number(req.params.id) ? await db('expenses').where({ id: Number(req.params.id) }).first() : null;
  if (!x) return next();
  const { loai } = x; const vao = !!quy.THU[loai]; const ma = `${vao ? 'PT' : 'PC'}${quy.so6(x.id)}`; const dem = await quy.daDem();
  res.render('phieu-thu-chi', { ...(quy.suaDuoc(x) ? { sua: true, homNay: todayVN(), nhomThu: NHOM_THU, nhomChi: NHOM_CHI, tenNguoi: await tenNguoi() } : { sua: false }), nguoiChi: quy.nguoiChi(x), title: `Phiếu ${ma}`, khoa: !!x.web_id && await botChi.daNoi(), taiKhoan: quy.tenQuy({ quy: x.method, ngoai: quy.ngoai(x, dem) }), daDem: dem.has(Number(x.web_id)), x, vao, ma, ten: ['chi_phi', 'nop_thue'].includes(loai) || x.web_id ? x.category : quy.THU[loai] || quy.CHI[loai] || x.category });
});
router.post('/so-quy/:id/sua', async (req, res) => {
  const id = Number(req.params.id) || 0; const r = await quy.sua(id, oPhieu(req.body), req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã sửa phiếu ${r.ma}.`);
  res.redirect(`${G}/so-quy/${id}`);
});
router.post('/so-quy/:id/xoa', async (req, res) => {
  const x = await db('expenses').where({ id: Number(req.params.id) || 0 }).first('id', 'web_id');
  if (x?.web_id && await botChi.daNoi()) { bao(req, 'error', 'Khoản này do bot ghi, xóa ở đây thì lần sau bot lại gửi về. Xóa ở trang quản trị web, mục Sổ thu chi.'); return res.redirect(`${G}/so-quy/${x.id}`); }
  const n = x ? await db('expenses').where({ id: x.id }).del() : 0;
  bao(req, n ? 'success' : 'error', n ? 'Đã xóa phiếu.' : 'Không tìm thấy phiếu.');
  res.redirect(`${G}/so-quy`);
});

router.get('/don-hang', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const loc = ['no', 'chua-giao', 'da-giao', 'huy'].includes(req.query.loc) ? req.query.loc : '';
  const page = Math.max(1, Number(req.query.trang) || 1);
  const kyXem = Object.hasOwn(KY_TQ, String(req.query.ky)) ? req.query.ky : ''; const cu = req.query.xep === 'cu'; const chieu = cu ? 'asc' : 'desc';
  let query = db('orders');
  if (kyXem) {
    const r = chonKy(kyXem); const tu = new Date(`${r.from}T00:00:00+07:00`); const den = new Date(new Date(`${r.to}T00:00:00+07:00`).getTime() + 86400000);
    // SQLite lưu giờ dạng chữ nên lọc lại bằng toDate
    const ds = await db('orders').modify((x) => db.isMysql && x.where('created_at', '>=', tu).andWhere('created_at', '<', den)).select('id', 'created_at'); const id = ds.filter((o) => { const d = toDate(o.created_at); return d >= tu && d < den; }).map((o) => o.id); query = query.whereIn('id', id);
  }
  if (q) query = query.where((w) => w.where('code', 'like', `%${q}%`).orWhere('phone', 'like', `%${q}%`).orWhere('customer_name', 'like', `%${q}%`));
  if (loc === 'huy') query = query.where({ status: 'cancelled' });
  if (loc === 'da-giao') query = query.where({ status: 'completed' });
  if (loc === 'chua-giao') query = query.whereNotIn('status', ['completed', 'cancelled']);
  if (loc === 'no') query = query.modify(chuaTraDu);
  if (req.query.xuat) return gui(res, 'Danh-sach-don-hang', [c('Mã đơn', 'code', 18), c('Ngày đặt', 'created_at', 17, 'datetime'), c('Khách', 'customer_name', 26), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Khu vực', 'province'), c('Ngày giao', 'delivery_date', 12, 'date'), c('Trạng thái', 'tt', 16), c('Thanh toán', 'ttt', 16), T('Tiền hàng', 'subtotal'), T('Giảm giá', 'discount'), T('Phí giao', 'shipping_fee'), T('Phí VAT', 'vat_fee'), T('Tổng cộng', 'total'), T('Đã thu', 'thu'), T('Còn nợ', 'conNo'), c('Ghi chú', 'note', 30)],
    (await query.orderBy('id', chieu)).map((o) => ({ ...o, tt: don.ORDER_STATUS[o.status], ttt: don.PAYMENT_STATUS[o.payment_status], thu: tt.daThu(o), conNo: tt.conNo(o) })));
  const [{ n }] = await query.clone().count({ n: '*' });
  const rows = await tt.gan(await query.orderBy('id', chieu).limit(30).offset((page - 1) * 30));
  // Điện thoại: tổng tiền theo bộ lọc (không cộng đơn hủy) và tên hàng trong từng đơn
  const ca = await query.clone().modify((x) => loc !== 'huy' && x.whereNot('status', 'cancelled')).select('*'); const cong = (f) => ca.reduce((t, o) => t + (Number(f(o)) || 0), 0);
  const mon = new Map(); for (const i of await db('order_items').whereIn('order_id', rows.map((o) => o.id)).orderBy('id').select('order_id', 'name', 'qty')) { if (!mon.has(i.order_id)) mon.set(i.order_id, []); mon.get(i.order_id).push(i); }
  res.render('don-hang', { title: 'Đơn hàng', rows, mon, tong: { n: ca.length, tien: cong((o) => o.total), thu: cong(tt.daThu), no: cong(tt.conNo) }, giao: await giao.tienDo(rows.map((o) => o.id)), q, loc, ky: kyXem, KY_TQ, cu, page, pages: Math.max(1, Math.ceil(Number(n) / 30)) });
});

router.get('/don-hang/:id', async (req, res, next) => {
  const data = await don.loadOrder(req.params.id);
  if (!data) return next();
  const { order } = data;
  // Phần đóng hộp: chỉ hiện với mẫu có công thức
  await kho.dongBoDon(); const g = await giao.xem(order.id);
  const ct = await dh.congThuc(data.items.map((i) => i.product_id).filter(Boolean)); const nc = ct.size ? await dh.nhuCau() : null; const phieu = ct.size ? (await dh.danhSach({ orderId: order.id, limit: 1000 })).filter((p) => !p.da_huy) : [];
  const dong = []; for (const id of ct.keys()) {
    const cua = data.items.filter((i) => i.product_id === id); const x = nc.can.filter((c) => c.order_id === order.id && c.product_id === id).reduce((t, c) => t + c.can, 0);
    const qty = cua.reduce((t, i) => t + i.qty, 0); const daDong = phieu.filter((p) => p.product_id === id).reduce((t, p) => t + p.qty, 0);
    const raKho = ['shipping', 'completed'].includes(order.status) ? qty : order.status === 'cancelled' ? 0 : g.hang.filter((h) => cua.some((i) => i.id === h.id)).reduce((t, h) => t + h.da, 0);
    const am = raKho > daDong && nc.can.find((c) => !c.order_id && c.product_id === id); // đã giao mà quên ghi đóng
    dong.push({ id, ten: cua[0].name, qty, daDong, can: x + (am ? Math.min(am.can, raKho - daDong) : 0), rieng: !!(await db('cong_thuc_don').where({ order_id: order.id, product_id: id }).first('id')), von: cua[0].unit_cost });
  }
  const [lai] = dong.length ? await tt.gan([order]) : [null];
  const anh = new Map((await db('products').whereIn('id', data.items.map((i) => i.product_id).filter(Boolean)).select('id', 'sku', 'image_id')).map((p) => [p.id, p]));
  res.render('hoa-don', { title: `Hóa đơn ${order.code}`, ...data, anh, khoaKhach: tt.soDt(order.phone) || 'le', dong, giao: g, baoGia: await db('bao_gia').where({ order_id: order.id }).first('id', 'code'), lai, tt_tinh: tt.tinh, doiMon: dh.CHUA_DI.includes(order.status), daThu: tt.daThu(order), conNo: tt.conNo(order), ls: await tt.lichSu(order), tra: await traHang.danhSach({ orderId: order.id }), traDuoc: !traHang.khongTraDuoc(order), homNay: todayVN(), TINH, tk: await vietqr.taiKhoan() });
});
/** Mã QR để khách chuyển khoản. ?tien= số khách trả lần này, không quá số còn nợ */
router.get('/don-hang/:id/qr', async (req, res) => {
  const [data, tk] = await Promise.all([don.loadOrder(req.params.id), vietqr.taiKhoan()]); const no = data && tk ? tt.conNo(data.order) : 0; if (!no) return res.status(404).end();
  const t = so(req.query.tien); res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).send(vietqr.svg(tk, t > 0 && t <= no ? t : no, `LUNAR ${data.order.code}`));
});
const veDon = (req, res, r, xong) => { bao(req, r.error ? 'error' : 'success', r.error || xong); res.redirect(`${G}/don-hang/${Number(req.params.id) || r.orderId || ''}`); };
router.post('/don-hang/:id/trang-thai', async (req, res) => {
  const st = String(req.body.status || '');
  veDon(req, res, await don.doiTrangThai(Number(req.params.id), st, { by: req.user.ten, hoan: req.body.hoan === '1' }), `Đơn đã chuyển sang "${don.ORDER_STATUS[st]}".`);
});
router.post('/don-hang/:id/hoan-tien', async (req, res) => veDon(req, res, await don.hoanTien(Number(req.params.id), req.user.ten), 'Đã ghi trả lại tiền cho khách.'));
router.post('/don-hang/:id/thu', async (req, res) => {
  const b = req.body; const r = await tt.thu(Number(req.params.id), { amount: so(b.amount), paidOn: b.paid_on, method: b.method, note: b.note }, req.user.ten);
  veDon(req, res, r, r.conLai ? `Đã thu. Khách còn nợ ${money(r.conLai)}.` : 'Đã thu đủ tiền.');
});
router.post('/thu-tien/:thu/xoa', async (req, res) => { const r = await tt.xoaThu(Number(req.params.thu), req.user.ten); if (r.error) { bao(req, 'error', r.error); return res.redirect(`${G}/don-hang`); } veDon(req, res, r, `Đã xóa lần thu ${money(r.amount)}.`); });
router.post('/don-hang/:id/sua', async (req, res) => {
  const b = req.body; const phone = normalizePhone(b.phone);
  const r = phone && !laSoDt(phone) ? { error: 'Số điện thoại chưa đúng (VD: 0912 345 678).' } : b.delivery_date && !laNgay(b.delivery_date) ? { error: 'Ngày giao không hợp lệ.' }
    : await don.suaThongTin(Number(req.params.id), { customer_name: chu(b.customer_name, 120), phone, address: chu(b.address, 300), province: TINH.includes(b.province) ? b.province : null, delivery_date: b.delivery_date || null, note: chu(b.note, 500) }, req.user.ten);
  veDon(req, res, r, 'Đã lưu thông tin đơn.');
});
router.post('/don-hang/:id/dieu-chinh', async (req, res) => {
  const r = await don.dieuChinh(Number(req.params.id), { soTien: so(req.body.so_tien) * (req.body.huong === 'bot' ? -1 : 1), lyDo: chu(req.body.ly_do, 200) }, req.user.ten);
  veDon(req, res, r, `Tổng đơn mới: ${money(r.total)}.`);
});

async function trangKhach(req, res, { loi = null, gui: vua = null } = {}) {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const loc = req.query.loc === 'no' ? 'no' : '';
  const all = await tt.khachHang(); const so = q.replace(/\D/g, '');
  const rows = all.filter((k) => (!loc || k.no > 0) && (!q || slugify(k.ten).includes(slugify(q) || '\n') || (so && (String(k.phone).includes(so) || String(k.mst || '').replace(/\D/g, '').includes(so)))));
  if (req.query.xuat) return gui(res, 'Danh-sach-khach-hang', [c('Tên khách', 'ten', 28), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Khu vực', 'province'), c('Mã số thuế', 'mst'), T('Tổng bán', 'tongBan'), T('Còn nợ', 'no'), c('Ghi chú', 'note', 30)], rows);
  res.status(loi ? 422 : 200).render('khach-hang', { title: 'Khách hàng', rows, q, loc, loi, vua, TINH, tong: { no: rows.reduce((t, k) => t + k.no, 0), ban: rows.reduce((t, k) => t + k.tongBan, 0) } });
}
async function trangMotKhach(req, res, next, { loi = null, gui: vua = null } = {}) {
  const k = (await tt.khachHang()).find((x) => x.key === req.params.key);
  if (!k) return next();
  const cua = await tt.donCuaKhach(k.key);
  const thu = cua.length ? await db('thu_tien').whereIn('order_id', cua.slice(0, 500).map((o) => o.id)).orderBy('id', 'desc').limit(50) : [];
  const ma = new Map(cua.map((o) => [o.id, o.code]));
  res.status(loi ? 422 : 200).render('khach', { title: k.ten, k, loi, vua, TINH, don: cua, thu: thu.map((t) => ({ ...t, code: ma.get(t.order_id) })), homNay: todayVN() });
}
router.get('/khach-hang', (req, res) => trangKhach(req, res));
router.post('/khach-hang', async (req, res) => {
  const r = await khach.luu(null, req.body, req.user.ten);
  if (r.error) return trangKhach(req, res, { loi: r.error, gui: req.body });
  bao(req, 'success', `Đã thêm khách hàng ${r.ten}.`); res.redirect(`${G}/khach-hang/${r.key}`);
});
router.get('/khach-hang/:key', (req, res, next) => trangMotKhach(req, res, next));
router.post('/khach-hang/:key/sua', async (req, res, next) => {
  const r = await khach.luu(req.params.key, req.body, req.user.ten);
  if (r.error) return trangMotKhach(req, res, next, { loi: r.error, gui: req.body });
  bao(req, 'success', `Đã lưu khách hàng ${r.ten}.`); res.redirect(`${G}/khach-hang/${r.key}`);
});
router.post('/khach-hang/:key/xoa', async (req, res) => {
  const r = await khach.xoa(req.params.key);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã xóa khách hàng ${r.ten}.`);
  res.redirect(`${G}/khach-hang${r.error ? `/${encodeURIComponent(req.params.key)}` : ''}`);
});
router.post('/khach-hang/:key/thu-no', async (req, res) => {
  const r = await tt.thuNo(req.params.key, { amount: so(req.body.amount), paidOn: req.body.paid_on, method: req.body.method, note: req.body.note }, req.user.ten);
  bao(req, r.error ? 'error' : 'success', r.error || `Đã thu: ${r.chia.join(', ')}. Khách còn nợ ${money(r.conNo)}.`);
  res.redirect(`${G}/khach-hang/${encodeURIComponent(req.params.key)}`);
});

router.get('/bao-cao', async (req, res) => {
  let ky = ['hom-nay', '7-ngay', '30-ngay', 'thang-nay', 'thang-truoc', 'nam-nay'].includes(req.query.ky) ? req.query.ky : 'thang-nay';
  let r = chonKy(ky);
  if (laNgay(req.query.tu) && laNgay(req.query.den) && req.query.tu <= req.query.den && Date.parse(req.query.den) - Date.parse(req.query.tu) <= 731 * 86400000) { r = { from: req.query.tu, to: req.query.den }; ky = ''; }
  const chi = await db('expenses').whereBetween('spent_on', [r.from, r.to]).andWhere({ loai: 'chi_phi' }).sum({ n: 'amount' }).first();
  res.render('bao-cao', { title: 'Báo cáo', ky, ...r, bc: await tt.baoCao(r.from, r.to), chi: Number(chi.n) || 0, bo: await kho.monBo(r.from, r.to) });
});

/* ---------- Màn bán hàng ---------- */
router.get('/ban-hang', async (req, res) => {
  const [bang, ds] = await Promise.all([kho.bang(), tt.khachHang()]);
  const vua = Number(req.query.xong) ? await db('orders').where({ id: Number(req.query.xong) }).first() : null; const ck = await vietqr.taiKhoan(); const xong = vua && { order: vua, conNo: tt.conNo(vua), tk: ck };
  res.render('ban-hang', {
    title: 'Bán hàng', xong, tab: String(req.query.tab || '').slice(0, 30), provinces: TINH,
    du: { uid: req.user.id, chu: duoc(req.user, 'chu'), ck: ck && { nganHang: ck.nganHang, so: ck.so, ten: ck.ten }, hang: bang.filter((h) => h.is_active && h.loai === 'hop').map((h) => ({ id: h.id, ma: h.sku || '', ten: h.name, nhom: h.nhom || '', le: h.price, t10: h.gia_10, t50: h.gia_50, t100: h.gia_100, anh: h.image_id, con: h.daDem ? h.trong : null })),
      homNay: todayVN(), khach: ds.filter((k) => k.key !== 'le').map((k) => ({ key: k.key, ten: k.ten, dt: k.phone, dc: k.address, tinh: k.province, no: k.no })) },
  });
});
/** Mã QR lúc thanh toán, khi đơn chưa lưu: nội dung là tên hoặc số điện thoại khách */
router.get('/ban-hang/qr', async (req, res) => {
  const ck = await vietqr.taiKhoan(); const t = so(req.query.tien); if (!ck || !(t > 0 && t < 1e12)) return res.status(404).end();
  res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).send(vietqr.svg(ck, t, `LUNAR ${String(req.query.nd || '').slice(0, 60)}`));
});
router.post('/ban-hang', async (req, res) => {
  const d = docJson(req.body.data); const banNgay = !!d && d.kieu !== 'dat';
  const r = !d || !Array.isArray(d.hang) ? { error: 'Đơn không hợp lệ, thử lại.' } : await taoDon({
    hang: d.hang.map((l) => ({ id: l.id === 'khac' ? 'khac' : Number(l.id), ten: l.ten, sl: Number(l.sl), gia: Number(l.gia), von: String(l.von ?? '').trim() === '' ? null : so(l.von) })),
    banNgay, ten: d.ten, dt: d.dt, tinh: d.tinh, dc: d.dc, ngay: d.ngay, ghiChu: d.ghiChu, giam: so(d.giam), ship: so(d.ship), tra: so(d.tra), cach: d.cach,
  }, req.user.ten);
  if (r.error) { bao(req, 'error', r.error); return res.redirect(`${G}/ban-hang`); } // đơn đang gõ vẫn còn trong máy
  res.redirect(`${G}/ban-hang?xong=${r.order.id}&tab=${encodeURIComponent(String(d.tab || ''))}`);
});
router.get('/hoa-don/:id/in', async (req, res, next) => {
  const data = await don.loadOrder(req.params.id);
  if (!data) return next();
  const h = await noiDung(data); if (req.query['du-lieu']) return res.set('Cache-Control', 'no-store').json(h);
  res.render(req.query.kho === '80' ? 'in-hoa-don-nho' : 'in-hoa-don', { h, ct: CONG_TY });
});
router.get('/media/:id', async (req, res) => {
  const m = Number(req.params.id) ? await db('media').where({ id: Number(req.params.id) }).first('mime', 'data') : null;
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=31536000, immutable' }).send(Buffer.from(m.data));
});

module.exports = router;
