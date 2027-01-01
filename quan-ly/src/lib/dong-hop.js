/**
 * Công thức hộp + đóng hộp (24/12/2026).
 *   Đóng hộp: trừ món lẻ theo lô, cộng hộp thành phẩm, giá vốn hộp = giá mua thật của các món + công đóng.
 *   Đóng cho đơn nào thì giá vốn thật ghi vào đơn đó → lãi đơn đúng. Phần chưa đóng tạm tính theo giá mua gần nhất.
 */
const db = require('../db');
const { todayVN, maSo, maTam } = require('./format');
const { awaitingMoney } = require('./orders');
const lo = require('./lo');
const giao = require('./giao');

const CHUA_DI = ['new', 'confirmed', 'packing'];
const loiND = (m) => Object.assign(new Error(m), { nguoiDung: true });
const bat = async (f) => { try { return await db.transaction(f); } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; } };
const khoaDong = (q) => (db.isMysql ? q.forUpdate() : q);

/** Công thức chuẩn: Map(mẫu hộp → { ds: [{ id, sl }], cong }). */
async function congThuc(ids = null, q = db) {
  const rows = await q('cong_thuc as c').join('products as p', 'p.id', 'c.product_id').modify((s) => ids && s.whereIn('c.product_id', ids)).orderBy('c.id').select('c.*', 'p.cong_dong');
  const map = new Map();
  for (const r of rows) { const x = map.get(r.product_id) || { ds: [], cong: r.cong_dong }; x.ds.push({ id: r.mon_id, sl: r.qty }); map.set(r.product_id, x); }
  return map;
}
/** Công thức dùng cho 1 đơn: riêng của đơn, không có thì công thức chuẩn. */
async function congThucDon(orderId, productId, q = db) {
  const r = orderId ? await q('cong_thuc_don').where({ order_id: orderId, product_id: productId }).first() : null;
  if (r) return { ds: JSON.parse(r.ds), cong: r.cong_dong, rieng: true };
  return (await congThuc([productId], q)).get(productId) || null;
}
/** Giá vốn tạm tính 1 hộp; thiếu giá món nào thì null. */
function tamTinh(ct, gia) {
  let t = ct.cong;
  for (const m of ct.ds) { const g = gia.moi(m.id); if (g == null) return null; t += g * m.sl; }
  return Math.round(t);
}

/** Giá vốn 1 hộp chưa gắn phiếu đóng nào: kho đang có hộp đóng sẵn thì lấy giá thật của lần đóng sẵn gần nhất, không thì tạm tính. */
async function vonChuaDong(productId, ct, gia, q = db) {
  if (!ct.rieng) {
    const ton = Number((await q('kho_so').where({ product_id: productId }).sum({ n: 'delta' }).first()).n) || 0;
    const p = ton > 0 && await q('phieu_dong').where({ product_id: productId, da_huy: false }).whereNull('order_id').orderBy('id', 'desc').first('gia_von');
    if (p) return p.gia_von;
  }
  return tamTinh(ct, gia);
}

/** Ghi lại giá vốn vào đơn: phần đã đóng theo giá thật, phần còn lại tạm tính. */
async function capNhatVon(trx, orderId, productId) {
  const ct = await congThucDon(orderId, productId, trx); if (!ct) return;
  const dong = await trx('order_items').where({ order_id: orderId, product_id: productId }); const tong = dong.reduce((t, i) => t + i.qty, 0); if (!tong) return;
  let con = tong; let tien = 0;
  for (const p of await trx('phieu_dong').where({ order_id: orderId, product_id: productId, da_huy: false }).orderBy('id')) { const sl = Math.min(con, p.qty); con -= sl; tien += sl * p.gia_von; }
  const tam = con ? await vonChuaDong(productId, ct, await lo.gia(ct.ds.map((m) => m.id), trx), trx) : 0;
  const von = tam != null ? Math.round((tien + con * tam) / tong) : con < tong ? Math.round(tien / (tong - con)) : null;
  await trx('order_items').where({ order_id: orderId, product_id: productId }).update({ unit_cost: von }); await require('./vat').ghiDong(trx, orderId, productId, ct, von);
}

/** Giá nhập vừa đổi ở các món này (ids null: món nào cũng xét): đơn chưa đi giao tính lại vốn phần chưa đóng; đơn đã giao chỉ điền khi trước đó thiếu giá, đã có vốn thì giữ nguyên. don: chỉ xét một đơn. → số dòng đã tính lại */
async function lamMoiVon(ids = null, don = null) {
  if (ids && !ids.length) return 0; let nha = null;
  if (ids) { const goc = (await db('products').whereIn('id', ids).select('id', 'cha_id')).map((p) => p.cha_id || p.id); nha = new Set(await db('products').whereIn('id', goc).orWhereIn('cha_id', goc).pluck('id')); }
  const tat = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotNull('i.product_id').whereNot('o.status', 'cancelled').modify((q) => don && q.where('o.id', don))
    .where((w) => { w.whereNull('i.unit_cost'); if (ids) w.orWhereIn('o.status', CHUA_DI); }).orderBy('i.id').select('i.order_id', 'i.product_id', 'i.unit_cost', 'o.status', 'o.completed_at', 'o.delivery_date', 'o.created_at');
  const ks = require('./khoa-so'); const den = await ks.den(); const dong = tat.filter((i) => !(den && i.status === 'completed' && ks.ngayXong(i) <= den)); // tháng đã khóa thì giữ nguyên
  if (!dong.length) return 0; const [ct, rieng, gia] = await Promise.all([congThuc([...new Set(dong.map((i) => i.product_id))]), db('cong_thuc_don').whereIn('order_id', [...new Set(dong.map((i) => i.order_id))]), lo.gia()]);
  const cua = new Map(rieng.map((r) => [`${r.order_id}:${r.product_id}`, { ds: JSON.parse(r.ds), cong: r.cong_dong }])); const lam = new Map();
  for (const i of dong) { const k = `${i.order_id}:${i.product_id}`; const c = cua.get(k) || ct.get(i.product_id); if (c && (!nha || c.ds.some((m) => nha.has(m.id))) && (i.unit_cost != null || tamTinh(c, gia) != null)) lam.set(k, i); }
  for (const i of lam.values()) await db.transaction(async (trx) => { await khoaDong(trx('orders').where({ id: i.order_id })).first('id'); await capNhatVon(trx, i.order_id, i.product_id); });
  return lam.size;
}

/** ds: [{ id, sl }] số món trong 1 hộp. Có orderId: chỉ đổi cho đơn đó. ds rỗng: bỏ công thức. */
const luuCongThuc = (productId, d) => bat((trx) => ghiCongThuc(trx, productId, d));
async function ghiCongThuc(trx, productId, { ds, cong, orderId = null }) {
  if (!Number.isInteger(cong) || cong < 0 || cong > 100000000) throw loiND('Công đóng không hợp lệ.');
  if (ds.length > 60 || new Set(ds.map((m) => m.id)).size !== ds.length) throw loiND('Có món bị trùng trong công thức.');
  if (ds.some((m) => !Number.isInteger(m.sl) || m.sl < 1 || m.sl > 1000)) throw loiND('Có món chưa ghi đúng số lượng.');
  const don = orderId ? await khoaDong(trx('orders').where({ id: orderId })).first() : null;
  const hop = await khoaDong(trx('products').where({ id: productId, loai: 'hop' })).first();
  if (!hop) throw loiND('Không tìm thấy mẫu hộp.');
  const mon = ds.length ? await trx('products').where({ loai: 'mon' }).whereIn('id', ds.map((m) => m.id)).select('id') : [];
  if (mon.length !== ds.length) throw loiND('Có món không còn trong danh sách.');
  if (orderId) {
    if (!don || !CHUA_DI.includes(don.status)) throw loiND('Chỉ đổi món được cho đơn chưa đi giao.');
    if (!(await trx('order_items').where({ order_id: orderId, product_id: productId }).first('id'))) throw loiND('Đơn này không có mẫu hộp đó.');
    const chuan = (await congThuc([productId], trx)).get(productId);
    if (!chuan) throw loiND('Mẫu này chưa có công thức chuẩn.');
    await trx('cong_thuc_don').where({ order_id: orderId, product_id: productId }).del();
    const xep = (a) => JSON.stringify([...a].sort((x, y) => x.id - y.id).map((m) => [m.id, m.sl]));
    if (ds.length && (cong !== chuan.cong || xep(ds) !== xep(chuan.ds))) await trx('cong_thuc_don').insert({ order_id: orderId, product_id: productId, cong_dong: cong, ds: JSON.stringify(ds) });
    await capNhatVon(trx, orderId, productId);
    return { ten: hop.name };
  }
  await trx('cong_thuc').where({ product_id: productId }).del();
  if (ds.length) await trx('cong_thuc').insert(ds.map((m) => ({ product_id: productId, mon_id: m.id, qty: m.sl })));
  else await trx('cong_thuc_don').where({ product_id: productId }).del();
  await trx('products').where({ id: productId }).update({ cong_dong: cong });
  // Đơn chưa đi giao tính lại giá vốn theo công thức mới; đơn đã giao giữ nguyên
  for (const o of await trx('order_items as i').join('orders as o', 'o.id', 'i.order_id').where('i.product_id', productId).whereIn('o.status', CHUA_DI).distinct('o.id')) await capNhatVon(trx, o.id, productId);
  return { ten: hop.name };
}

const hanToiThieu = async () => { const n = Number((await require('./settings').all()).han_toi_thieu); return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : 90; };
const ngayGiao = (d) => { const nay = todayVN(); return d && d > nay ? d : nay; };

/** Hộp cần đóng và món cần mua cho mọi đơn chưa đi giao. Gọi sau kho.dongBoDon(). */
async function nhuCau() {
  const [ct, rieng, dong, daDong, ton, lots, them, daGiao, conHen] = await Promise.all([
    congThuc(), db('cong_thuc_don'),
    db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotNull('i.product_id').whereIn('o.status', CHUA_DI)
      .select('i.product_id', 'i.name', 'i.qty', 'o.id as order_id', 'o.code', 'o.customer_name', 'o.delivery_date', 'o.status', 'o.payment_method', 'o.payment_status', 'o.deposit_amount'),
    db('phieu_dong').where({ da_huy: false }).whereNotNull('order_id').groupBy('order_id', 'product_id').select('order_id', 'product_id').sum({ n: 'qty' }),
    db('kho_so').groupBy('product_id').select('product_id').sum({ n: 'delta' }), lo.tonLo(), hanToiThieu(), giao.daGiao(), giao.conHen(),
  ]);
  const ctDon = new Map(rieng.map((r) => [`${r.order_id}:${r.product_id}`, { ds: JSON.parse(r.ds), cong: r.cong_dong }]));
  const roi = new Map(daDong.map((r) => [`${r.order_id}:${r.product_id}`, Number(r.n)])); const tonHop = new Map(ton.map((r) => [r.product_id, Number(r.n)]));
  const gom = new Map();
  for (const i of dong) {
    if (!ct.has(i.product_id) || (i.status === 'new' && awaitingMoney(i))) continue;
    const k = `${i.order_id}:${i.product_id}`; const x = gom.get(k);
    if (x) x.qty += i.qty; else gom.set(k, { ...i, rieng: ctDon.has(k), ct: ctDon.get(k) || ct.get(i.product_id), ngay: i.delivery_date || null });
  }
  // Đơn giao nhiều đợt: bỏ phần đã giao, mỗi đợt còn hẹn là 1 dòng theo ngày của đợt; hộp đã đóng dành cho đợt gần nhất
  const ra = new Map(daGiao.map((r) => [`${r.order_id}:${r.product_id}`, Number(r.n)])); const ds = [];
  for (const [k, x] of gom) {
    const g = ra.get(k) || 0; let coSan = Math.max(0, Math.min(x.qty, roi.get(k) || 0) - g); let con = x.qty - g; let cuoi = x.ngay;
    const them1 = (qty, ngay) => { if (!qty) return; const d = Math.min(qty, coSan); coSan -= d; con -= qty; ds.push({ ...x, qty, ngay, daDong: d }); };
    for (const h of conHen) if (`${h.order_id}:${h.product_id}` === k) { cuoi = h.ngay; them1(Number(h.n), h.ngay); }
    them1(con, cuoi);
  }
  ds.sort((a, b) => (a.ngay || '9999').localeCompare(b.ngay || '9999') || a.order_id - b.order_id);
  const can = [];
  for (const [id, c] of ct) {
    const cua = ds.filter((x) => x.product_id === id); let du = (tonHop.get(id) || 0) - cua.reduce((t, x) => t + x.daDong, 0);
    if (du < 0) can.push({ product_id: id, order_id: null, ct: c, ngay: todayVN(), can: -du }); // hộp đã giao mà chưa ghi đóng
    for (const x of cua) {
      let thieu = x.qty - x.daDong;
      if (!x.rieng && du > 0) { const lay = Math.min(du, thieu); du -= lay; thieu -= lay; } // hộp đóng sẵn dùng cho đơn thường
      if (thieu) can.push({ ...x, can: thieu });
    }
  }
  can.sort((a, b) => (a.ngay || '9999').localeCompare(b.ngay || '9999'));
  const hop = new Map(); const mon = new Map();
  const loCua = new Map(); const hanDau = [...lots].sort((x, y) => ((a, b) => (a < b ? -1 : a > b ? 1 : 0))(x.han || '~', y.han || '~')); // tìm lô theo món, khỏi dò cả kho cho từng đơn. Giỏ chưa chọn màu thì tính gộp mọi màu, để không báo thiếu oan
  for (const l of hanDau) for (const k of l.cha ? [l.id, l.cha] : [l.id]) { const y = loCua.get(k); if (y) y.push(l); else loCua.set(k, [l]); }
  for (const x of can) {
    x.thieuMon = []; const hanTu = lo.congNgay(ngayGiao(x.ngay), them);
    hop.set(x.product_id, (hop.get(x.product_id) || 0) + x.can);
    for (const m of x.ct.ds) { const y = mon.get(m.id) || { can: 0, thieu: 0 }; const { thieu } = lo.chia(loCua.get(m.id) || [], null, m.sl * x.can, hanTu); y.can += m.sl * x.can; y.thieu += thieu; if (thieu) x.thieuMon.push({ id: m.id, sl: thieu }); mon.set(m.id, y); }
  }
  return { can, hop, mon, coCT: new Set(ct.keys()), con: lots }; // con: lô còn lại sau khi dành cho các đơn
}

/** Chọn lô cho `sl` hộp, trừ thẳng vào lots. → { lay, tien, hanSom } cùng những gì còn vướng: thieu, chuaMau, chuaGia (mã món). hanTu null: lấy cả hàng đã qua hạn, dùng khi ghi lại hộp đã giao. */
function chonLo(ct, sl, lots, gia, hanTu, nhieuMau) {
  const x = { lay: [], tien: 0, hanSom: null, thieu: [], chuaMau: [], chuaGia: [] };
  for (const m of ct.ds) {
    const co = lots.filter((l) => l.id === m.id).reduce((t, l) => t + l.ton, 0); const r = lo.chia(lots, m.id, m.sl * sl, hanTu || '');
    if (r.thieu && nhieuMau.has(m.id)) { x.chuaMau.push(m.id); continue; }
    if (r.thieu) { x.thieu.push({ id: m.id, sl: r.thieu, co, kem: lots.filter((l) => l.id === m.id).reduce((t, l) => t + l.ton, 0) }); continue; }
    for (const l of r.lay) {
      const g = gia.lo(m.id, l.han); if (g == null) { if (!x.chuaGia.includes(m.id)) x.chuaGia.push(m.id); continue; }
      x.tien += g * l.sl; const hd = lo.ngay(l.han); if (hd && (!x.hanSom || hd < x.hanSom)) x.hanSom = hd; x.lay.push({ product_id: m.id, loai: 'dong', delta: -l.sl, han_dung: l.han, gia_nhap: Math.round(g) });
    }
  }
  return x;
}

/** Đóng `sl` hộp. hanTu: chỉ lấy món còn hạn tới ngày này. */
async function dong(d) {
  if (!Number.isInteger(d.sl) || d.sl < 1 || d.sl > 10000) return { error: 'Ghi số hộp cần đóng.' };
  await require('./kho').dongBoDon();
  const truoc = await congThucDon(d.orderId, d.productId); if (!truoc) return { error: 'Mẫu này chưa có công thức.' };
  return bat((trx) => ghiDong(trx, { ...d, truoc }));
}
/** truoc: công thức đọc TRƯỚC khi mở giao dịch. Trong giao dịch phải khóa xong mới đọc, đọc sớm thì MySQL giữ số tồn cũ. */
async function ghiDong(trx, { productId, orderId = null, sl, hanTu, note, by, truoc }) {
  // Khóa đơn rồi khóa hàng theo thứ tự mã, xong mới đọc tồn
  const o = orderId ? await khoaDong(trx('orders').where({ id: orderId })).first() : null;
  if (orderId && (!o || o.status === 'cancelled')) throw loiND('Đơn không còn hoặc đã hủy.');
  const khoa = await require('./khoa-so').chanDon(trx, o); if (khoa) throw loiND(khoa);
  if (db.isMysql) await trx('products').whereIn('id', [productId, ...truoc.ds.map((m) => m.id)]).orderBy('id').forUpdate().select('id');
  const hop = await trx('products').where({ id: productId, loai: 'hop' }).first(); if (!hop) throw loiND('Không tìm thấy mẫu hộp.');
  const ct = await congThucDon(orderId, productId, trx); if (JSON.stringify(ct) !== JSON.stringify(truoc)) throw loiND('Công thức vừa được sửa, xem lại rồi đóng.');
  if (o) {
    const dat = Number((await trx('order_items').where({ order_id: orderId, product_id: productId }).sum({ n: 'qty' }).first()).n) || 0;
    const roi = Number((await trx('phieu_dong').where({ order_id: orderId, product_id: productId, da_huy: false }).sum({ n: 'qty' }).first()).n) || 0;
    if (!dat) throw loiND('Đơn này không có mẫu hộp đó.');
    if (sl > dat - roi) throw loiND(`Đơn ${o.code} chỉ còn ${Math.max(0, dat - roi)} hộp chưa đóng.`);
  }
  const ids = ct.ds.map((m) => m.id); const ten = new Map((await trx('products').whereIn('id', ids).select('id', 'name')).map((m) => [m.id, m.name]));
  const lots = await lo.tonLo(ids, trx); const gia = await lo.gia(ids, trx); const nhieuMau = new Set(await trx('products').whereIn('cha_id', ids).where({ is_active: true }).distinct('cha_id').pluck('cha_id'));
  const { lay: dongKho, tien, hanSom, thieu, chuaMau, chuaGia } = chonLo(ct, sl, lots, gia, hanTu, nhieuMau);
  if (chuaMau.length) throw loiND(`Chọn màu trước khi đóng: ${chuaMau.map((id) => ten.get(id)).join('; ')}.`);
  if (thieu.length) throw loiND(`Chưa đủ món: ${thieu.map((t) => `${ten.get(t.id)} thiếu ${t.sl} (kho có ${t.co}${t.kem > 0 ? `, ${t.kem} không đủ hạn` : ''})`).join('; ')}.`);
  if (chuaGia.length) throw loiND(`${chuaGia.map((id) => ten.get(id)).join('; ')} chưa có giá nhập. Ghi giá rồi đóng lại.`);
  const giaVon = Math.round(tien / sl) + ct.cong; const ghi = String(note || '').trim().slice(0, 200) || null;
  const [idPhieu] = await trx('phieu_dong').insert({ phieu: maTam(), product_id: productId, order_id: orderId, qty: sl, gia_von: giaVon, cong_dong: ct.cong, han_som: hanSom, note: ghi, created_by: by || null }); const phieu = maSo('PD', idPhieu); await trx('phieu_dong').where({ id: idPhieu }).update({ phieu });
  await trx('kho_so').insert([...dongKho, { product_id: productId, loai: 'dong', delta: sl, han_dung: null, gia_nhap: giaVon }].map((x) => ({ ...x, phieu, note: `Đóng ${sl} ${hop.name}`.slice(0, 200), created_by: by || null })));
  if (orderId) await capNhatVon(trx, orderId, productId);
  return { phieu, giaVon };
}

/** Hủy phiếu đóng ghi nhầm: trả món về đúng lô, trừ lại hộp. */
async function huy(phieu, by) {
  const kho = require('./kho'); await kho.dongBoDon();
  const p = await db('phieu_dong').where({ phieu }).first(); if (!p) return { error: 'Không tìm thấy phiếu đóng hộp.' };
  const ids = await db('kho_so').where({ phieu }).distinct('product_id').pluck('product_id');
  return bat(async (trx) => {
    if (p.order_id) { const khoa = await require('./khoa-so').chanDon(trx, await khoaDong(trx('orders').where({ id: p.order_id })).first()); if (khoa) throw loiND(khoa); }
    if (db.isMysql) await trx('products').whereIn('id', ids).orderBy('id').forUpdate().select('id');
    if (!(await trx('phieu_dong').where({ phieu, da_huy: false }).update({ da_huy: true }))) throw loiND('Phiếu này đã hủy rồi.');
    const ton = Number((await trx('kho_so').where({ product_id: p.product_id }).sum({ n: 'delta' }).first()).n) || 0;
    const luc = await trx('kho_so').where({ phieu, product_id: p.product_id }).max({ id: 'id' }).first();
    const demSau = await trx('kho_so').where({ product_id: p.product_id, loai: 'kiem' }).andWhere('id', '>', luc.id).first('id');
    if (!demSau && ton < p.qty) throw loiND(`Kho chỉ còn ${Math.max(0, ton)} hộp, phần còn lại đã giao nên không hủy phiếu ${p.qty} hộp được.`);
    const giu = await kho.daoPhieu(trx, phieu, by);
    if (p.order_id) await capNhatVon(trx, p.order_id, p.product_id);
    return { giu };
  });
}

/** Phiếu đóng gần nhất; có `phieu` thì 1 phiếu kèm các món đã dùng. */
async function danhSach({ phieu = null, productId = null, orderId = null, limit = 60 } = {}) {
  const rows = await db('phieu_dong as d').join('products as p', 'p.id', 'd.product_id').leftJoin('orders as o', 'o.id', 'd.order_id')
    .modify((q) => { if (phieu) q.where('d.phieu', phieu); if (productId) q.where('d.product_id', productId); if (orderId) q.where('d.order_id', orderId); })
    .orderBy('d.id', 'desc').limit(limit).select('d.*', 'p.name', 'o.code', 'o.customer_name');
  if (!phieu || !rows.length) return rows;
  rows[0].mon = await db('kho_so as k').join('products as p', 'p.id', 'k.product_id').where({ 'k.phieu': phieu, 'p.loai': 'mon' }).where('k.delta', '<', 0).orderBy('k.id').select('k.*', 'p.name', 'p.don_vi');
  return rows;
}

/** Chọn màu cho các giỏ đang ghi món theo tên chung. chon: [{ hop, mau: mã hàng của màu }]. Món đổi riêng cho đơn chưa đi giao cũng đổi theo. → { n } */
const chonMau = (gocId, chon) => bat(async (trx) => {
  const cac = new Set(await trx('products').where({ cha_id: gocId }).pluck('id')); let n = 0;
  const thay = (ds, mau) => { const m = new Map(); for (const x of ds) { const id = x.id === gocId ? mau : x.id; m.set(id, (m.get(id) || 0) + x.sl); } return [...m].map(([id, sl]) => ({ id, sl })); };
  for (const c of [...chon].sort((x, y) => x.hop - y.hop)) {
    if (!cac.has(c.mau)) throw loiND('Màu này không còn trong danh sách, tải lại trang.'); const ct = (await congThuc([c.hop], trx)).get(c.hop); let doi = false;
    for (const r of await trx('cong_thuc_don as r').join('orders as o', 'o.id', 'r.order_id').where('r.product_id', c.hop).whereIn('o.status', CHUA_DI).select('r.id', 'r.order_id', 'r.ds')) { const ds = JSON.parse(r.ds); if (!ds.some((m) => m.id === gocId)) continue; await trx('cong_thuc_don').where({ id: r.id }).update({ ds: JSON.stringify(thay(ds, c.mau)) }); await capNhatVon(trx, r.order_id, c.hop); doi = true; }
    if (ct?.ds.some((m) => m.id === gocId)) { await ghiCongThuc(trx, c.hop, { ds: thay(ct.ds, c.mau), cong: ct.cong }); doi = true; } if (doi) n++;
  }
  return { n };
});

module.exports = { chonMau, CHUA_DI, congThuc, congThucDon, tamTinh, vonChuaDong, capNhatVon, lamMoiVon, luuCongThuc, ghiCongThuc, hanToiThieu, ngayGiao, nhuCau, chonLo, dong, ghiDong, huy, danhSach };
