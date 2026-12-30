/** Điền giá nhập một lượt cho các món chưa có giá. Mỗi tên một dòng: ghi một lần thì mọi màu còn thiếu cùng có giá, đơn đang chờ tính lại lãi luôn.
 *  Giá gợi ý lấy từ màu khác cùng tên đã có giá, hoặc từ dòng hàng trên hóa đơn VAT mua vào; người dùng bấm thì mới ghi. */
const db = require('../db');
const kho = require('./kho');
const dh = require('./dong-hop');
const lo = require('./lo');
const { ghiGia } = require('./tao-set');
const { dongHang } = require('./doc-hoa-don');
const { chuan, gan } = require('../../public/js/tim');

/** Dòng hàng của các hóa đơn mua vào, mới nhất trước. Mỗi hóa đơn chỉ đọc file một lần rồi nhớ lại. */
const nho = new Map();
async function dongMua() {
  const hs = await db('hoa_don_vat').where({ trang_thai: '' }).orderBy('ngay', 'desc').orderBy('id', 'desc').limit(300).select('id', 'khoa', 'ngay'); const khoa = (h) => `${h.id}|${h.khoa}`; const chua = hs.filter((h) => !nho.has(khoa(h)));
  for (let i = 0; i < chua.length; i += 40) for (const h of await db('hoa_don_vat').whereIn('id', chua.slice(i, i + 40).map((x) => x.id)).select('id', 'khoa', 'xml')) { let ds = []; try { ds = h.xml ? dongHang(Buffer.from(h.xml), h.khoa) : []; } catch { /* file hỏng: coi như không có dòng nào */ } nho.set(khoa(h), ds.map((d) => ({ ...d, tu: tach(d.ten) }))); }
  return hs.flatMap((h) => nho.get(khoa(h)).map((d) => ({ ...d, ngay: h.ngay })));
}

const CHUNG = new Set('banh keo hop tui goi lo chai tra ca phe vi huong loai set thung lon qua tet hat mut quy bo socola ruou vang do xanh trang den hong nau tim cam gold kem sua nhap khau cao cap the loai mau cai chiec'.split(' '));
/** Tên → chữ riêng (tên hãng, tên dòng) và cỡ (200g). Chữ chung như bánh, kẹo, hộp không đủ để nhận ra món. */
function tach(ten) {
  const tu = chuan(ten).replace(/\b(\d+) ?(?:gr|gram|g)\b/g, '$1g').replace(/\b(\d+) (ml|kg|l)\b/g, '$1$2').split(' ').filter(Boolean);
  return { co: tu.filter((t) => /^\d+(g|ml|kg|l)$/.test(t)), rieng: [...new Set(tu.filter((t) => t.length > 1 && !/^\d/.test(t) && !CHUNG.has(t)))] };
}
/** Món này là dòng nào trên hóa đơn: phải trúng quá nửa số chữ riêng, có ghi cỡ thì cỡ phải giống; chỉ trúng một chữ ngắn thì phải trúng cả cỡ. Không chắc thì thôi. */
function giongNhat(ten, dvt, mua) {
  const m = tach(ten); if (!m.rieng.length) return null; let nhat = null;
  for (const d of mua) {
    if (m.co.length && d.tu.co.length && !m.co.some((c) => d.tu.co.includes(c))) continue; if (/^(thung|kien|loc|carton)/.test(chuan(d.dvt)) && !/^(thung|kien|loc|carton)/.test(chuan(dvt))) continue;
    const trung = m.rieng.filter((t) => d.tu.rieng.some((x) => x === t || (t.length > 5 && gan(t, x)))); const cungCo = !!(m.co.length && d.tu.co.length); const diem = trung.length / m.rieng.length + (cungCo ? 0.2 : 0);
    if (trung.length / m.rieng.length >= 0.6 && (cungCo || trung.length > 1 || trung[0].length > 5) && (!nhat || diem > nhat.diem)) nhat = { ...d, diem };
  }
  return nhat;
}

/** Các dòng cần điền. don: chỉ món trong đơn đó. → { rows, tong } ; tong: số tên hàng đang xét, kể cả đã có giá. Món đơn đang cần đứng trước, rồi tới món còn trong kho. */
async function danhSach(don = null) {
  await kho.dongBoDon(); await dh.lamMoiVon(null, don);
  const [ps, gia, ton, ct, rieng, dong, mua] = await Promise.all([
    db('products').orderBy('name').select('id', 'sku', 'name', 'loai', 'don_vi', 'image_id', 'price', 'cost_price', 'is_active', 'cha_id', 'mau'), lo.gia(), db('kho_so').groupBy('product_id').select('product_id').sum({ n: 'delta' }), dh.congThuc(), db('cong_thuc_don'),
    db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotNull('i.product_id').whereNot('o.status', 'cancelled').where((w) => (don ? w.where('o.id', don) : w.whereNull('i.unit_cost').orWhereIn('o.status', dh.CHUA_DI))).orderBy('o.id').select('i.order_id', 'i.product_id', 'i.unit_cost', 'o.customer_name'),
    dongMua(),
  ]);
  const con = new Map(ton.map((r) => [r.product_id, Number(r.n)])); const by = new Map(ps.map((p) => [p.id, p])); const cua = new Map(rieng.map((r) => [`${r.order_id}:${r.product_id}`, JSON.parse(r.ds)]));
  const can = new Map(); const them = (id, i) => { if (!can.has(id)) can.set(id, new Map()); can.get(id).set(i.order_id, i.customer_name); };
  for (const i of dong) { const ds = cua.get(`${i.order_id}:${i.product_id}`) || ct.get(i.product_id)?.ds; if (ds) for (const m of ds) them(m.id, i); else if (i.unit_cost == null) them(i.product_id, i); }
  const trongGio = new Set([...ct].filter(([id]) => by.get(id)?.is_active).flatMap(([, c]) => c.ds.map((m) => m.id))); const coMau = new Set(ps.filter((p) => p.cha_id && p.is_active).map((p) => p.cha_id));
  const xet = (p) => can.has(p.id) || (!don && p.loai === 'mon' && (con.get(p.id) > 0 || trongGio.has(p.id) || (p.is_active && !coMau.has(p.id)))); const co = (p) => (p.loai === 'mon' ? gia.moi(p.id) : p.cost_price);
  const nha = new Map(); for (const p of ps) { const g = p.cha_id || p.id; if (!nha.has(g)) nha.set(g, []); nha.get(g).push(p); }
  const rows = []; let tong = 0;
  for (const [goc, cac] of nha) {
    cac.sort((a, b) => a.id - b.id);
    const dang = cac.filter(xet); if (!dang.length) continue; tong++; const thieu = dang.filter((p) => co(p) == null); if (!thieu.length) continue;
    const g = by.get(goc); const khach = new Map(thieu.flatMap((p) => [...(can.get(p.id) || [])])); const ban = cac.find((p) => p.cha_id && co(p)); const hd = !ban && g.loai === 'mon' && giongNhat(g.name, g.don_vi, mua); const mau = thieu.filter((p) => p.cha_id).map((p) => p.mau);
    rows.push({ id: thieu[0].id, ten: g.name, ma: cac.length === 1 ? g.sku || '' : cac.map((p) => p.sku).filter(Boolean).join(' '), mau, anh: [...thieu, ...cac].find((p) => p.image_id)?.image_id || null, ton: dang.reduce((t, p) => t + Math.max(0, con.get(p.id) || 0), 0), dv: g.don_vi || '', le: thieu.find((p) => p.price)?.price || null, khach: [...khach.values()],
      goiY: ban ? { gia: Math.round(co(ban)), chu: `Bằng màu ${ban.mau}` } : hd ? { gia: hd.gia, chu: `Hóa đơn ${hd.ngay.slice(8, 10)}/${hd.ngay.slice(5, 7)}: ${hd.ten}` } : null });
  }
  rows.sort((a, b) => Number(!!b.khach.length) - Number(!!a.khach.length) || Number(b.ton > 0) - Number(a.ton > 0)); return { rows, tong };
}

async function ghi(id, gia) {
  if (!Number.isInteger(gia) || gia < 0 || gia > 100000000) return { error: 'Giá nhập chỉ ghi số.' };
  const p = await db('products').where({ id }).first('id', 'name', 'loai'); if (!p) return { error: 'Hàng này không còn trong danh sách. Tải lại trang.' };
  if (p.loai === 'mon' ? (await lo.gia([id])).phieu(id) != null : (await dh.congThuc([id])).size) return { error: 'Hàng này vừa có giá từ phiếu nhập. Tải lại trang.' };
  await db.transaction((trx) => (p.loai === 'mon' ? ghiGia(trx, id, gia, true) : trx('products').where({ id }).update({ cost_price: gia }))); await dh.lamMoiVon([id]); return { gia };
}

module.exports = { danhSach, ghi, giongNhat, tach };
