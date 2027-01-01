/**
 * Kho thực tế (23/12/2026). Tồn thực = tổng delta trong kho_so.
 *   Đang giữ = đơn đã chốt chưa đi giao · Còn trống = tồn thực − đang giữ · âm = phải nhập thêm
 * Đơn chuyển "Đang giao"/"Đã giao xong" thì tự xuất kho, quay lại/hủy thì tự nhập lại (dongBoDon). Đơn giao nhiều đợt: xuất theo từng đợt (lib/giao.js).
 */
const db = require('../db');
const { awaitingMoney } = require('./orders');
const { todayVN, ymd, maSo, maTam } = require('./format');
const lo = require('./lo');
const giao = require('./giao');
const tb = require('./thong-bao');
const mau = require('./mau');

const LOAI = { nhap: 'Nhập kho', xuat: 'Xuất khác', kiem: 'Kiểm kho', don: 'Đơn hàng', tra: 'Khách trả hàng', dong: 'Đóng hộp' };
const DA_DI = ['shipping', 'completed'];
const CHUA_DI = ['new', 'confirmed', 'packing'];

/** Khớp sổ kho với trạng thái đơn: chỉ ghi phần còn lệch nên gọi bao nhiêu lần cũng không trừ trùng. */
async function dongBoDon() {
  const [can, tra, co, dot] = await Promise.all([
    db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotNull('i.product_id').whereIn('o.status', DA_DI)
      .groupBy('i.order_id', 'i.product_id').select('i.order_id', 'i.product_id').sum({ n: 'i.qty' }),
    // Đơn có trả hàng rồi mới hủy: phần khách trả đã nhập kho, chỉ cộng lại phần còn thiếu
    db('kho_so as k').join('orders as o', 'o.id', 'k.order_id').where('k.loai', 'tra').whereNotIn('o.status', DA_DI).groupBy('k.order_id', 'k.product_id').select('k.order_id', 'k.product_id').sum({ n: 'k.delta' }),
    db('kho_so').where({ loai: 'don' }).whereNotNull('order_id').groupBy('order_id', 'product_id').select('order_id', 'product_id').sum({ n: 'delta' }),
    giao.daGiao(), // đơn giao nhiều đợt: chỉ phần đã giao ra khỏi kho
  ]);
  const lech = new Map();
  for (const r of [...can, ...tra, ...dot]) { const k = `${r.order_id}:${r.product_id}`; lech.set(k, Math.max(lech.get(k) || 0, Number(r.n))); }
  for (const r of co) { const k = `${r.order_id}:${r.product_id}`; lech.set(k, (lech.get(k) || 0) + Number(r.n)); }
  const orderIds = [...new Set([...lech].filter(([, n]) => n !== 0).map(([k]) => Number(k.split(':')[0])))];
  for (const id of orderIds) await dongBoMotDon(id);
  return orderIds.length;
}

async function dongBoMotDon(orderId) {
  await db.transaction(async (trx) => {
    // Khóa đơn: 2 người mở trang cùng lúc không ghi trùng
    const o = await trx('orders').where({ id: orderId }).modify((q) => db.isMysql && q.forUpdate()).first('id', 'status');
    if (!o) return;
    const items = await trx('order_items').where({ order_id: orderId }).whereNotNull('product_id').groupBy('product_id').select('product_id').sum({ n: 'qty' });
    const moves = await trx('kho_so').where({ order_id: orderId, loai: 'don' }).groupBy('product_id').select('product_id').sum({ n: 'delta' });
    const diff = new Map(moves.map((m) => [m.product_id, -Number(m.n)]));
    const can = DA_DI.includes(o.status) ? items : await trx('kho_so').where({ order_id: orderId, loai: 'tra' }).groupBy('product_id').select('product_id').sum({ n: 'delta' });
    const ra = new Map(); for (const i of [...can, ...await giao.daGiao(trx, orderId)]) ra.set(i.product_id, Math.max(ra.get(i.product_id) || 0, Number(i.n)));
    for (const [id, n] of ra) diff.set(id, (diff.get(id) || 0) - n);
    for (const [product_id, delta] of diff) {
      if (delta) await trx('kho_so').insert({ product_id, order_id: orderId, loai: 'don', delta, note: delta < 0 ? 'Đi giao' : 'Đơn hủy / quay lại' });
    }
  });
}

/** Bảng kho: mẫu đang bán + mẫu đã có trong sổ kho. nghi: lấy cả mẫu ngừng bán chưa có gì trong kho. nhuCau: nơi gọi đã tính sẵn (sau dongBoDon) thì đưa vào, khỏi tính 2 lần.
 *  Món nhiều màu: mỗi màu một dòng; dòng tên chung chỉ còn khi giữ số cũ ghi gộp hoặc có giỏ chưa chọn màu. goc: lấy đủ dòng tên chung, kèm soMau. */
async function bang({ nghi = false, nhuCau = null, goc = false } = {}) {
  await dongBoDon();
  const [prods, ton, daDem, mo, nc, dot] = await Promise.all([
    db('products').orderBy('name').select('id', 'sku', 'name', 'price', 'gia_10', 'gia_50', 'gia_100', 'cost_price', 'cost_price_si', 'is_active', 'image_id', 'nhom', 'loai', 'don_vi', 'co_han', 'cong_dong', 'cha_id', 'mau', 'created_at'),
    db('kho_so').groupBy('product_id').select('product_id').sum({ n: 'delta' }),
    db('kho_so').whereIn('loai', ['nhap', 'xuat', 'kiem', 'dong']).distinct('product_id'),
    db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotNull('i.product_id').whereIn('o.status', CHUA_DI)
      .select('i.order_id', 'i.product_id', 'i.qty', 'o.status', 'o.payment_method', 'o.payment_status', 'o.deposit_amount'),
    nhuCau || require('./dong-hop').nhuCau(), giao.daGiao(),
  ]);
  const tonMap = new Map(ton.map((r) => [r.product_id, Number(r.n)]));
  const dem = new Set(daDem.map((r) => r.product_id));
  const giu = new Map();
  for (const l of mo) {
    if (l.status === 'new' && awaitingMoney(l)) continue; // đơn web chưa trả tiền, có thể tự hủy
    giu.set(l.product_id, (giu.get(l.product_id) || 0) + Number(l.qty));
  }
  const boQua = new Set(mo.filter((l) => l.status === 'new' && awaitingMoney(l)).map((l) => l.order_id));
  for (const r of dot) if (!boQua.has(r.order_id)) giu.set(r.product_id, (giu.get(r.product_id) || 0) - Number(r.n)); // đã giao theo đợt thì không còn giữ
  const coMau = new Set(prods.filter((p) => p.cha_id && (p.is_active || tonMap.get(p.id))).map((p) => p.cha_id));
  const rows = prods.filter((p) => nghi || p.is_active || coMau.has(p.id) || dem.has(p.id) || giu.has(p.id) || nc.mon.has(p.id)).map((p) => {
    const t = tonMap.get(p.id) || 0;
    // Món lẻ: "giữ" = số cần để đóng các đơn đang chờ, "thiếu" = phải mua. Hộp có công thức: "thiếu" = phải đóng.
    const m = p.loai === 'mon' ? nc.mon.get(p.id) || { can: 0, thieu: 0 } : null; const coCT = nc.coCT.has(p.id);
    const g = m ? m.can : giu.get(p.id) || 0;
    return { ...p, ton: t, giu: g, trong: t - g, thieu: m ? m.thieu : coCT ? nc.hop.get(p.id) || 0 : Math.max(0, g - t), coCT, daDem: dem.has(p.id) };
  });
  const con = mau.gom(rows.filter((h) => h.is_active || h.ton)); for (const h of rows) if (con.has(h.id)) h.soMau = con.get(h.id).length;
  return goc ? rows : rows.filter((h) => (h.soMau || (h.cha_id && !h.is_active) ? h.ton || h.giu || h.thieu : true)).map((h) => (h.soMau ? { ...h, name: mau.tenGoc(h) } : h));
}

const DAU_PHIEU = { nhap: 'PN', xuat: 'PX', kiem: 'PK' };

/** Soát phiếu trước khi ghi. cu: các lô đã nằm sẵn trong phiếu (điền giá sau) thì không hỏi lại hạn; khongHan: người nhận hàng đã xác nhận món không có hạn. → { error } hoặc { tienHang } */
async function soatPhieu({ loai, lines, nccId = null, giam = 0, tra = 0, cu = new Set(), khongHan = false }, q = db) {
  if (!lines.length) return { error: 'Phiếu chưa có hàng nào.' };
  if (new Set(lines.map((l) => lo.khoa(l.productId, l.han))).size !== lines.length) return { error: 'Có mẫu bị trùng dòng trong phiếu.' };
  for (const l of lines) {
    if (!Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100000 || (loai !== 'kiem' && l.qty === 0)) return { error: 'Có dòng số lượng không hợp lệ.' };
    if (l.giaNhap != null && (!Number.isInteger(l.giaNhap) || l.giaNhap < 0 || l.giaNhap > 100000000)) return { error: l.giamDong > 0 && l.giaNhap < 0 ? 'Có dòng giảm giá lớn hơn đơn giá.' : 'Có dòng giá nhập không hợp lệ.' };
  }
  const sp = new Map((await q('products').whereIn('id', lines.map((l) => l.productId)).select('id', 'name', 'loai', 'co_han')).map((p) => [p.id, p]));
  for (const l of lines) {
    const p = sp.get(l.productId); if (!p) return { error: 'Có mẫu không còn trong danh sách hàng.' };
    if (p.loai !== 'mon' && l.han) return { error: `${p.name} không ghi hạn sử dụng, chỉ ghi cho món lẻ.` };
    if (l.han && !lo.hopLe(l.han)) return { error: `Hạn sử dụng của ${p.name} không hợp lệ.` };
    if (loai === 'nhap' && p.loai === 'mon' && !cu.has(lo.khoa(l.productId, l.han))) {
      if (lo.HAN_NHAP && p.co_han && !lo.ngay(l.han) && !khongHan) return { error: `Ghi hạn sử dụng của ${p.name}.` };
      if (l.han && l.han < todayVN()) return { error: `${p.name} đã quá hạn, kiểm tra lại ngày.` };
    }
  }
  const tienHang = loai === 'nhap' ? lines.reduce((t, l) => t + l.qty * (l.giaNhap || 0), 0) : 0;
  if (loai === 'nhap') {
    if (tienHang > 2000000000) return { error: 'Tổng tiền hàng quá lớn, kiểm tra lại đơn giá.' };
    if (!Number.isInteger(giam) || giam < 0 || giam > tienHang) return { error: 'Giảm giá không được lớn hơn tiền hàng.' };
    if (!Number.isInteger(tra) || tra < 0 || tra > tienHang - giam) return { error: 'Tiền trả nhà cung cấp không được nhiều hơn số cần trả.' };
    if (!nccId && (tra || giam)) return { error: 'Chọn nhà cung cấp trước khi ghi giảm giá hoặc tiền trả.' };
    if (nccId && lines.some((l) => l.giaNhap == null)) return { error: 'Có hàng chưa ghi đơn giá nên chưa tính được nợ nhà cung cấp. Hàng tặng thì ghi 0.' };
  }
  return { tienHang };
}
/** Sau khi phiếu nhập có giá đã ghi xong: đơn đang chờ tính lại vốn theo giá mới, rồi báo chuông. */
async function baoNhap({ phieu, lines, nccId, tienHang, giam, tra, by }) {
  await require('./dong-hop').lamMoiVon([...new Set(lines.map((l) => l.productId))]);
  const n = nccId ? await db('nha_cung_cap').where({ id: nccId }).first('ten') : null; const can = tienHang - giam;
  await tb.ghi(n ? 'nhap' : 'nhap_le', { ten: `Nhập hàng${n ? `: ${n.ten}` : ''}`, chu: `${new Set(lines.map((l) => l.productId)).size} mặt hàng, số lượng ${tb.so(lines.reduce((t, l) => t + l.qty, 0))}`, href: `/nhap-hang/${phieu}`, by,
    tien: !can ? 'Chưa ghi giá' : `${tb.so(can)}, ${!n ? 'chưa chọn nhà cung cấp nên chưa trừ Sổ quỹ' : tra >= can ? 'đã trả đủ' : tra ? `đã trả ${tb.so(tra)}, còn nợ ${tb.so(can - tra)}` : 'chưa trả tiền'}` });
}

/** Lưu 1 phiếu nhiều dòng (tất cả hoặc không gì). Kiểm: qty = số đếm được trên kệ. lines: [{ productId, qty, giaNhap, giamDong, han }]; giaNhap: giá sau giảm của dòng, giamDong: số đã giảm; han: lô hạn sử dụng của món lẻ.
 *  Phiếu nhập: nccId, layHd (có lấy hóa đơn VAT), giam (giảm giá), tra (tiền trả ngay), cach (cash | bank).
 *  trx, ma: ghi chung giao dịch với phiếu kiểm (lib/kiem.js), hàng mới về (lib/hang-ve.js); nơi gọi tự dongBoDon trước và tự báo chuông. → { phieu, truoc: tồn trước khi ghi theo lô } */
async function ghiPhieu({ loai, lines, note, by, nccId = null, layHd = false, giam = 0, tra = 0, cach = 'bank', trx: san = null, ma = null, khongHan = false }) {
  if (!DAU_PHIEU[loai]) return { error: 'Loại phiếu không hợp lệ.' };
  const s = await soatPhieu({ loai, lines, nccId, giam, tra, khongHan }, san || db); if (s.error) return s; const { tienHang } = s;
  if (!san) await dongBoDon();
  const truocKhi = new Map();
  let phieu = ma;
  try {
    const ghi = async (trx) => {
      if (loai === 'nhap') {
        const n = nccId ? await trx('nha_cung_cap').where({ id: nccId }).first() : null;
        if (nccId && !n) throw Object.assign(new Error('Nhà cung cấp không còn trong danh sách.'), { nguoiDung: true });
        const [id] = await trx('phieu_nhap').insert({ phieu: maTam(), ncc_id: nccId, tien_hang: tienHang, giam, lay_hd: !!(nccId && layHd) }); phieu = maSo('PN', id); await trx('phieu_nhap').where({ id }).update({ phieu });
        if (tra) await trx('expenses').insert(require('./ncc').dongTra(n, { amount: tra, paidOn: todayVN(), method: cach, note: `Trả tiền phiếu ${phieu}` }, by));
      }
      // Khóa hết các mẫu trước khi đọc tồn (theo thứ tự mã để không chờ nhau vòng tròn), nếu không mẫu sau đọc phải số tồn cũ
      if (db.isMysql) await trx('products').whereIn('id', lines.map((l) => l.productId)).orderBy('id').forUpdate().select('id');
      const gia = loai === 'xuat' ? await lo.gia(lines.map((l) => l.productId), trx) : null;
      for (const l of [...lines].sort((x, y) => x.productId - y.productId)) {
        const p = await trx('products').where({ id: l.productId }).modify((q) => db.isMysql && q.forUpdate()).first('id', 'name', 'loai');
        if (!p) throw Object.assign(new Error('Có mẫu không còn trong danh sách hàng.'), { nguoiDung: true });
        const laMon = p.loai === 'mon'; const han = laMon ? l.han || null : null;
        const truoc = Number((await trx('kho_so').where({ product_id: p.id }).modify((q) => laMon && lo.theoLo(q, han)).sum({ n: 'delta' }).first()).n) || 0;
        if (loai === 'xuat' && l.qty > truoc) throw Object.assign(new Error(`${p.name}${han ? ` hạn ${ymd(han)}` : ''} chỉ còn ${truoc} trong kho, không xuất ${l.qty} được.`), { nguoiDung: true });
        truocKhi.set(lo.khoa(p.id, han), truoc);
        const delta = loai === 'nhap' ? l.qty : loai === 'xuat' ? -l.qty : l.qty - truoc;
        const [dongDau] = await trx('kho_so').insert({ product_id: p.id, loai, delta, phieu: phieu || maTam(), han_dung: han, gia_nhap: loai === 'nhap' ? l.giaNhap ?? null : loai === 'xuat' && laMon && gia.lo(p.id, han) != null ? Math.round(gia.lo(p.id, han)) : null, giam_dong: loai === 'nhap' && l.giamDong ? l.giamDong : null, note: String(note || '').trim().slice(0, 200) || null, created_by: by || null });
        if (loai !== 'xuat' && l.qty) await mau.bat(trx, [p.id]);
        if (!phieu) { phieu = maSo(DAU_PHIEU[loai], dongDau); await trx('kho_so').where({ id: dongDau }).update({ phieu }); }
      }
    };
    await (san ? ghi(san) : db.transaction(ghi));
  } catch (err) {
    if (err.nguoiDung) return { error: err.message };
    throw err;
  }
  if (loai === 'nhap' && !san) await baoNhap({ phieu, lines, nccId, tienHang, giam, tra, by });
  return { phieu, truoc: truocKhi };
}

/** Lần kiểm kho đầu tiên của lô này sau dòng `id` của sổ kho; phiếu kiểm đã hủy thì không tính. ca: lần đếm cả món ở trang Kiểm hàng, dù không thấy lô này. */
const kiemSau = async (trx, { product_id, han_dung, id, ca = false }) => {
  const huy = await trx('phieu_kiem').where({ trang_thai: 'huy' }).pluck('phieu');
  return trx('kho_so').where({ product_id, loai: 'kiem' }).where('id', '>', id).whereNotIn('phieu', huy).modify((q) => (ca ? q.where('note', 'like', 'Kiểm hàng ngày%') : lo.theoLo(q, han_dung))).orderBy('id').first('id', 'phieu', 'delta', 'note');
};
/** Hủy phần kho của 1 phiếu. Mẫu đã kiểm kho sau phiếu thì giữ nguyên, vì số đếm là số thật. */
async function daoPhieu(trx, phieu, by) {
  const rows = await trx('kho_so').where({ phieu }).groupBy('product_id', 'order_id', 'loai', 'han_dung').select('product_id', 'order_id', 'loai', 'han_dung').sum({ n: 'delta' }).max({ id: 'id' });
  const giu = [];
  for (const r of rows) {
    if (!Number(r.n)) continue;
    if (await kiemSau(trx, { product_id: r.product_id, han_dung: r.han_dung, id: r.id })) { giu.push(r.product_id); continue; }
    await trx('kho_so').insert({ product_id: r.product_id, order_id: r.order_id, loai: r.loai, delta: -Number(r.n), han_dung: r.han_dung, phieu, note: 'Hủy phiếu', created_by: by || null });
  }
  return giu;
}

/** Hủy phiếu nhập ghi nhầm: trừ lại kho và bỏ khỏi nợ nhà cung cấp. */
async function huyNhap(phieu, by) {
  const ids = await db('kho_so').where({ phieu }).distinct('product_id').pluck('product_id');
  try {
    return await db.transaction(async (trx) => {
      const pn = await trx('phieu_nhap').where({ phieu }).first('created_at'); const khoa = pn && await require('./khoa-so').chan(trx, require('./khoa-so').ngayVN(pn.created_at)); if (khoa) return { error: khoa };
      if (db.isMysql) await trx('products').whereIn('id', ids).orderBy('id').forUpdate().select('id');
      if (!(await trx('phieu_nhap').where({ phieu, da_huy: false }).update({ da_huy: true }))) return { error: 'Phiếu này không có hoặc đã hủy.' };
      const giu = await daoPhieu(trx, phieu, by); await trx('hoa_don_vat').where({ phieu }).update({ phieu: null });
      // Món đã đóng vào hộp thì không hủy phiếu mua nó được, nếu không lô sẽ âm và giá vốn sai
      const am = (await lo.tonLo(ids, trx)).find((l) => l.ton < 0);
      if (am) throw Object.assign(new Error(`${(await trx('products').where({ id: am.id }).first('name')).name} của phiếu này đã dùng ${-am.ton} cái, không hủy được.`), { nguoiDung: true });
      return { giu };
    });
  } catch (err) {
    if (err.nguoiDung) return { error: err.message };
    throw err;
  }
}

/** Phiếu nhập còn hàng chưa có giá: chưa hủy, chưa ghi nhà cung cấp nên chưa có đồng nào vào sổ. n: dòng phieu_nhap, dong: các dòng hàng. */
const laChoGia = (n, dong) => !!n && !n.da_huy && !n.ncc_id && dong.some((d) => d.gia_nhap == null);
/** Danh sách phiếu gần nhất (gom các dòng cùng mã phiếu). */
async function dsPhieu(loai, limit = 60, phieu = null) {
  const heads = await db('kho_so').where({ loai }).modify((q) => phieu && q.where({ phieu })).whereNotNull('phieu').groupBy('phieu').select('phieu').max({ id: 'id' }).orderBy('id', 'desc').limit(limit);
  if (!heads.length) return [];
  const rows = await db('kho_so as k').join('products as p', 'p.id', 'k.product_id').whereIn('k.phieu', heads.map((h) => h.phieu)).orderBy('k.id').select('k.*', 'p.name', 'p.sku');
  const nhap = loai === 'nhap' ? new Map((await db('phieu_nhap as p').leftJoin('nha_cung_cap as n', 'n.id', 'p.ncc_id').whereIn('p.phieu', heads.map((h) => h.phieu)).select('p.*', 'n.ten')).map((p) => [p.phieu, p])) : new Map();
  return heads.map((h) => {
    const dong = rows.filter((r) => r.phieu === h.phieu && (loai !== 'nhap' || r.delta > 0));
    return { ...dong[0], dong, nhap: nhap.get(h.phieu) || null, choGia: laChoGia(nhap.get(h.phieu), dong), tongSl: dong.reduce((t, r) => t + r.delta, 0), tien: dong.reduce((t, r) => t + (Number(r.gia_nhap) || 0) * r.delta, 0) };
  });
}

/** productId: một mã, hoặc danh sách mã khi xem chung các màu của một món. cuoi: tồn ngay sau giao dịch đó; doiTac: khách hoặc nhà cung cấp; gd: giá giao dịch. */
async function lichSu(productId, limit = 100) {
  const ids = [productId].flat();
  const rows = await db('kho_so as k').join('products as p', 'p.id', 'k.product_id').leftJoin('orders as o', 'o.id', 'k.order_id').leftJoin('phieu_nhap as n', 'n.phieu', 'k.phieu').leftJoin('nha_cung_cap as c', 'c.id', 'n.ncc_id').whereIn('k.product_id', ids)
    .orderBy('k.id', 'desc').select('k.*', 'o.code', 'o.customer_name', 'p.mau', 'c.ten as ncc_ten');
  const don = [...new Set(rows.map((r) => r.order_id).filter(Boolean))]; const ban = new Map(); // giá bán trên đơn: bình quân nếu một mẫu có nhiều dòng
  for (let i = 0; i < don.length; i += 400) for (const x of await db('order_items').whereIn('order_id', don.slice(i, i + 400)).whereIn('product_id', ids).select('order_id', 'product_id', 'qty', 'line_total')) { const k = `${x.order_id}|${x.product_id}`; const y = ban.get(k) || [0, 0]; ban.set(k, [y[0] + x.qty, y[1] + x.line_total]); }
  let cuoi = rows.reduce((t, r) => t + r.delta, 0); for (const r of rows) { r.cuoi = cuoi; cuoi -= r.delta; const b = ban.get(`${r.order_id}|${r.product_id}`); r.gd = r.loai === 'nhap' ? r.gia_nhap : b?.[0] ? Math.round(b[1] / b[0]) : null; r.doiTac = r.customer_name || r.ncc_ten || ''; }
  return rows.filter((r) => r.loai !== 'dau_ky' && r.note !== 'Trước khi dùng sổ kho').slice(0, limit);
}

/** Tiền vốn món lẻ xuất bỏ (hỏng, hết hạn, cho tặng) trong kỳ: trừ vào lợi nhuận, không tính vào giá vốn của đơn nào. */
async function monBo(from, to) {
  const { toDate } = require('./format'); const dau = new Date(`${from}T00:00:00+07:00`); const cuoi = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + 86400000);
  const rows = await db('kho_so').where({ loai: 'xuat' }).whereNotNull('gia_nhap').select('delta', 'gia_nhap', 'created_at');
  return rows.filter((r) => { const t = toDate(r.created_at); return t >= dau && t < cuoi; }).reduce((t, r) => t - r.delta * r.gia_nhap, 0);
}

module.exports = { monBo, LOAI, dongBoDon, bang, soatPhieu, ghiPhieu, baoNhap, kiemSau, daoPhieu, huyNhap, laChoGia, dsPhieu, lichSu };
