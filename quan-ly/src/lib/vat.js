/**
 * VAT của từng đơn (29/12/2026). Giá bán và giá nhập đều ĐÃ GỒM VAT.
 *   Thuế phải đóng = VAT bán ra − VAT mua vào của các món có hóa đơn. Lãi = tiền bán − tiền vốn − thuế phải đóng.
 *   Rượu bia luôn 10%. Món khác 8% cho hàng giao tới hết 31/12/2026 (Nghị quyết 204/2025/QH15), từ 01/01/2027 theo Cài đặt (mặc định 10%).
 *   Hộp có cả rượu lẫn món khác: chia giá bán theo giá nhập của từng món rồi tính mỗi phần theo mức của nó.
 */
const db = require('../db');
const { todayVN, toDate } = require('./format');

const HET_8 = '2026-12-31'; const RUOU = 10; const MUC_VAO = [0, 5, 8, 10];
const RE = /(^|[\s,])(rượu|bia)(?=$|[\s,])/;
const laRuou = (p) => RE.test(String(p?.nhom || p?.name || '').normalize('NFC').toLowerCase());
const mucSau = async () => { const n = Number((await require('./settings').all()).vat_tu_2027); return [8, 10].includes(n) ? n : 10; };
const mucNgay = (ngay, sau) => (ngay && ngay > HET_8 ? sau : 8);
const ngayVN = (v) => { const d = toDate(v); return d ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d) : todayVN(); };
const tach = (gop, muc) => gop - Math.round((gop * 100) / (100 + muc)); // tiền thuế nằm trong số đã gồm thuế

/** Chia tiền bán ra từng mức thuế. ruou: phần rượu bia (0 → 1); khac: [{ muc, phan }] mức của các món còn lại theo ngày giao. → [{ muc, ruou, gop, thue }] */
function chiaRa(gop, ruou, khac) {
  const nhom = new Map(); const them = (muc, tien, r) => { const x = nhom.get(muc) || { muc, ruou: false, gop: 0 }; x.gop += tien; x.ruou = x.ruou || r; nhom.set(muc, x); };
  const phanRuou = Math.round(gop * ruou); let con = gop - phanRuou; const ds = khac.filter((k) => k.phan > 0);
  ds.forEach((k, i) => { const t = i === ds.length - 1 ? con : Math.round((gop - phanRuou) * k.phan); con -= t; if (t) them(k.muc, t, false); });
  if (phanRuou) them(RUOU, phanRuou, true);
  return [...nhom.values()].sort((a, b) => a.muc - b.muc).map((x) => ({ ...x, ruou: x.ruou && nhom.size > 1, thue: tach(x.gop, x.muc) }));
}

/** Món mua vào có hóa đơn thuế bao nhiêu: theo phiếu nhập gần nhất (khoa: 1, không gõ lại), chưa có phiếu thì theo ghi tay. → id => { muc, khoa } */
async function vao(ids = null, q = db) {
  const nha = (c) => (s) => ids && s.where((w) => w.whereIn(`${c}id`, ids).orWhereIn(`${c}cha_id`, ids).orWhereIn(`${c}id`, q('products').whereIn('id', ids).whereNotNull('cha_id').select('cha_id')).orWhereIn(`${c}cha_id`, q('products').whereIn('id', ids).whereNotNull('cha_id').select('cha_id')));
  const mon = await q('products').where({ loai: 'mon' }).modify(nha('')).select('id', 'cha_id', 'name', 'nhom', 'vat_vao'); const by = new Map(mon.map((p) => [p.id, p])); const phieu = new Map();
  for (const r of await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').join('phieu_nhap as n', 'n.phieu', 'k.phieu').where({ 'k.loai': 'nhap', 'n.da_huy': false }).where('k.delta', '>', 0).where('k.gia_nhap', '>', 0).modify(nha('p.')).orderBy('k.id').select('p.id', 'p.cha_id', 'n.lay_hd', 'n.created_at')) phieu.set(r.cha_id || r.id, r);
  const sau = await mucSau();
  return (id) => {
    const p = by.get(id); if (!p) return { muc: 0, khoa: false }; const n = phieu.get(p.cha_id || p.id);
    if (n) return { muc: !n.lay_hd ? 0 : laRuou(p) ? RUOU : mucNgay(ngayVN(n.created_at), sau), khoa: true };
    return { muc: p.vat_vao || 0, khoa: false };
  };
}
/** Ghi tay mức thuế trên hóa đơn mua vào; các màu cùng tên thì như nhau. */
async function ghiVao(trx, id, muc) {
  const p = await trx('products').where({ id, loai: 'mon' }).first('id', 'cha_id'); if (!p) return; const goc = p.cha_id || p.id;
  await trx('products').where((w) => w.where({ id: goc }).orWhere({ cha_id: goc })).update({ vat_vao: muc });
}

/** Món vừa đổi hóa đơn mua vào: các đơn chưa đi giao có món đó tính lại theo. tru: đơn đã tính rồi. */
async function lamMoi(trx, ids, tru = 0) {
  if (!ids.length) return; const ps = await trx('products').whereIn('id', ids).select('id', 'cha_id'); const goc = [...new Set(ps.map((p) => p.cha_id || p.id))]; const nha = new Set(await trx('products').whereIn('id', goc).orWhereIn('cha_id', goc).pluck('id'));
  const mo = (b) => trx(`${b} as c`).join('order_items as i', 'i.product_id', 'c.product_id').join('orders as o', 'o.id', 'i.order_id').where('o.xuat_vat', true).whereIn('o.status', require('./dong-hop').CHUA_DI).whereNot('o.id', tru);
  const don = new Set(await mo('cong_thuc').whereIn('c.mon_id', [...nha]).distinct('o.id').pluck('o.id')); for (const r of await mo('cong_thuc_don').whereRaw('c.order_id = o.id').select('o.id', 'c.ds')) if (JSON.parse(r.ds).some((m) => nha.has(m.id))) don.add(r.id);
  for (const id of don) await ghiDon(trx, id);
}

/** Ghi vào dòng hàng của đơn: VAT mua vào của 1 hộp và phần rượu bia trong hộp. ct: công thức của đơn; von: giá vốn 1 hộp đang ghi ở đơn. */
async function ghiDong(trx, orderId, productId, ct, von) {
  const ids = ct.ds.map((m) => m.id); const [gia, hd, ps] = await Promise.all([require('./lo').gia(ids, trx), vao(ids, trx), trx('products').whereIn('id', ids).select('id', 'name', 'nhom')]); const by = new Map(ps.map((p) => [p.id, p]));
  let tong = 0; let ruou = 0; let thue = 0;
  for (const m of ct.ds) { const t = (gia.moi(m.id) || 0) * m.sl; const { muc } = hd(m.id); tong += t; if (laRuou(by.get(m.id))) ruou += t; thue += (t * muc) / (100 + muc); }
  const that = von == null ? tong : von - ct.cong; const tl = tong && Math.abs(that - tong) > 1 ? Math.max(0, that) / tong : 1; // đã đóng theo giá lô khác giá gần nhất thì tính theo tiền thật
  await trx('order_items').where({ order_id: orderId, product_id: productId }).update({ vat_vao: Math.round(thue * tl), phan_ruou: tong ? ruou / tong : 0 });
}
/** Tính lại cho cả đơn theo giá và hóa đơn hiện có, không đổi giá vốn. */
async function ghiDon(trx, orderId) {
  const dh = require('./dong-hop');
  for (const i of await trx('order_items').where({ order_id: orderId }).whereNotNull('product_id').groupBy('product_id').select('product_id').max({ von: 'unit_cost' })) { const ct = await dh.congThucDon(orderId, i.product_id, trx); if (ct) await ghiDong(trx, orderId, i.product_id, ct, i.von); }
}

/** VAT của các đơn có xuất hóa đơn: Map(mã đơn → { ra, vao, nop, dong, chuaMon }). dong: từng mức thuế để đưa kế toán. chuaMon: có giỏ chưa ghi món bên trong nên không tách được rượu bia. */
async function cuaDon(orders) {
  const co = orders.filter((o) => o.xuat_vat); const ra = new Map(); if (!co.length) return ra; const sau = await mucSau();
  const tra = await require('./tra-hang').daTra(co.map((o) => o.id));
  for (let i = 0; i < co.length; i += 500) {
    const phan = co.slice(i, i + 500); const ids = phan.map((o) => o.id);
    const [hang, dot] = await Promise.all([db('order_items as i').leftJoin('products as p', 'p.id', 'i.product_id').whereIn('i.order_id', ids).select('i.id', 'i.order_id', 'i.name', 'i.qty', 'i.price', 'i.line_total', 'i.vat_vao', 'i.phan_ruou', 'p.nhom'),
      db('giao_dot_dong as d').join('giao_dot as g', 'g.id', 'd.giao_dot_id').join('order_items as i', 'i.id', 'd.order_item_id').whereIn('g.order_id', ids).select('g.order_id', 'g.ngay', 'd.qty', 'i.price')]);
    for (const o of phan) {
      const cua = hang.filter((h) => h.order_id === o.id); const gop = Number(o.subtotal) - Number(o.discount) + (Number(o.adjustment) || 0) + Number(o.shipping_fee) + Number(o.vat_fee || 0);
      const tien = cua.reduce((t, h) => t + Number(h.line_total), 0); const giu = (h) => (Number(h.qty) ? (Number(h.line_total) * (Number(h.qty) - (tra.get(h.id)?.qty || 0))) / Number(h.qty) : 0); const con = cua.reduce((t, h) => t + giu(h), 0); // hàng khách trả lại thì không tính vào phần rượu
      const ruou = con ? cua.reduce((t, h) => t + giu(h) * (h.phan_ruou ?? (laRuou(h) ? 1 : 0)), 0) / con : 0;
      const ngay = o.status === 'completed' && o.completed_at ? ngayVN(o.completed_at) : o.delivery_date || todayVN(); let truoc = 0; let het = 0; // giao nhiều đợt qua năm mới thì mỗi đợt một mức
      for (const d of dot.filter((x) => x.order_id === o.id)) { het += d.qty * d.price; if (d.ngay <= HET_8) truoc += d.qty * d.price; }
      if (ngay <= HET_8) truoc += Math.max(0, tien - het); const p8 = tien ? Math.min(1, truoc / tien) : 1;
      const dong = Number(o.vat_fee) ? [{ muc: Number(o.vat_fee_percent) || 0, ruou: false, gop, thue: Number(o.vat_fee) }] : chiaRa(gop, ruou, [{ muc: 8, phan: p8 }, { muc: sau, phan: 1 - p8 }]);
      const vaoT = cua.reduce((t, h) => t + (Number(h.vat_vao) || 0) * (Number(h.qty) - (tra.get(h.id)?.kho || 0)), 0); const raT = dong.reduce((t, x) => t + x.thue, 0);
      ra.set(o.id, { ra: raT, vao: vaoT, nop: raT - vaoT, dong, chuaMon: cua.some((h) => h.phan_ruou == null && !laRuou(h)) });
    }
  }
  return ra;
}

/** Các món trong đơn kèm hóa đơn mua vào, để ghi ở trang đơn. */
async function monCuaDon(orderId) {
  const dh = require('./dong-hop'); const ids = new Set();
  for (const id of await db('order_items').where({ order_id: orderId }).whereNotNull('product_id').distinct('product_id').pluck('product_id')) for (const m of (await dh.congThucDon(orderId, id))?.ds || []) ids.add(m.id);
  if (!ids.size) return []; const hd = await vao([...ids]);
  return (await db('products').whereIn('id', [...ids]).orderBy('name').select('id', 'name', 'nhom')).map((p) => ({ id: p.id, ten: p.name.replace(' (chưa chọn màu)', ''), ruou: laRuou(p), ...hd(p.id) }));
}
/** Bật hoặc tắt xuất VAT cho đơn, ghi hóa đơn mua vào của từng món. hd: [[mã món, mức]] */
async function luu(orderId, { xuat, hd = [] }, by) {
  if (hd.some(([, m]) => !MUC_VAO.includes(m))) return { error: 'Mức thuế trên hóa đơn mua vào không hợp lệ.' };
  return db.transaction(async (trx) => {
    const o = await trx('orders').where({ id: orderId }).modify((q) => db.isMysql && q.forUpdate()).first(); if (!o) return { error: 'Không tìm thấy đơn.' };
    if (o.status === 'cancelled') return { error: 'Đơn đã hủy.' }; const khoa = await require('./khoa-so').chanDon(trx, o); if (khoa) return { error: khoa };
    if (xuat) { const cu = await vao(hd.map(([id]) => id), trx); const doiHd = hd.filter(([id, m]) => !cu(id).khoa && cu(id).muc !== m); for (const [id, m] of doiHd) await ghiVao(trx, id, m); await ghiDon(trx, orderId); await lamMoi(trx, doiHd.map(([id]) => id), orderId); }
    const doi = !!o.xuat_vat !== !!xuat; await trx('orders').where({ id: orderId }).update({ xuat_vat: !!xuat, ...(doi && { handled_log: require('./orders').themLog(o, xuat ? 'Xuất hóa đơn VAT' : 'Không xuất hóa đơn VAT', by) }), updated_at: new Date() }); return { xuat: !!xuat };
  });
}
module.exports = { HET_8, RUOU, MUC_VAO, laRuou, mucSau, mucNgay, chiaRa, vao, ghiVao, lamMoi, ghiDong, ghiDon, cuaDon, monCuaDon, luu };
