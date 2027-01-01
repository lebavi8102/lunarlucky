/**
 * Lấy đơn và mẫu từ web lunarlucky.vn. Chỉ ĐỌC, không bao giờ ghi ngược lên web; web hỏng thì phần mềm vẫn chạy.
 * Đơn web tự cập nhật theo web cho tới khi có người sửa đơn đó ở đây (theo_web = false).
 */
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const settings = require('./settings');
const tb = require('./thong-bao');
const { todayVN } = require('./format');
const { ORDER_STATUS, PAYMENT_STATUS, themLog } = require('./orders');
const { loaiAnh } = require('./anh');

const DA_DI = ['shipping', 'completed'];
const CHU_KY = 2 * 60000;
const DAY_DU = 6 * 3600000; // 6 giờ soát lại toàn bộ 1 lần, phòng khi lần nhận nào đó bị sót

async function goi(duong) {
  const r = await fetch(config.webUrl + duong, { headers: { 'x-quan-ly-key': config.webKey }, signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (r.status === 404 || r.status === 403) throw new Error('Web chưa mở cổng cho phần mềm hoặc sai khóa nối.');
  if (!r.ok) throw new Error(`Web báo lỗi ${r.status}.`);
  return r;
}

/** Thêm các mẫu chưa có. Mẫu đã có thì giữ nguyên giá, tên ở đây. Trả về số mẫu mới. */
async function themMau(ds) {
  let moi = 0;
  for (const h of ds) {
    if (await db('products').where({ web_id: h.id }).first('id')) continue;
    // Mẫu đã tạo tay ở đây trùng mã hàng → chỉ nối lại
    if (h.sku && await db('products').where({ sku: h.sku }).whereNull('web_id').update({ web_id: h.id })) continue;
    await db('products').insert({ web_id: h.id, sku: h.sku || null, name: h.name, price: h.price || 0, gia_10: h.gia_10, gia_50: h.gia_50, gia_100: h.gia_100, cost_price: h.cost_price, cost_price_si: h.cost_price_si, is_active: !!h.is_active })
      .then(() => { moi++; }, (e) => { if (!/unique|duplicate/i.test(e.message)) throw e; });
  }
  return moi;
}

/** Nút "Chép mẫu từ web": thêm mẫu còn thiếu + ảnh còn thiếu. */
async function chepMau() {
  const { hang } = await (await goi('/cong-quan-ly/hang')).json();
  const moi = await themMau(hang);
  const thieu = await db('products').whereNotNull('web_id').whereNull('image_id').select('id', 'web_id');
  const anhWeb = new Map(hang.map((h) => [h.id, h.image_id])); let anh = 0; let loi = 0;
  for (const p of thieu) {
    const ma = Number(anhWeb.get(p.web_id)); if (!ma) continue;
    try {
      const data = Buffer.from(await (await goi(`/media/${ma}?w=480`)).arrayBuffer()); const mime = loaiAnh(data);
      if (!mime || data.length > 4 * 1024 * 1024) { loi++; continue; }
      const [id] = await db('media').insert({ mime, data });
      await db('products').where({ id: p.id }).update({ image_id: id }); anh++;
    } catch (_) { loi++; }
  }
  return { moi, anh, loi, tong: hang.length };
}

const { toDate } = require('./format');
const ngayGio = (v) => (v ? new Date(v) : null);
/** Giá trị một ô để so đơn đang có với đơn web gửi: ngày giờ so theo giây, đúng/sai là 1/0. */
const oSo = (k, v) => (v == null || v === '' ? '' : /_at$/.test(k) ? String(Math.floor(Number(toDate(v)) / 1000)) : String(typeof v === 'boolean' ? Number(v) : v));
/** 1 đơn từ web → thêm mới / cập nhật / bỏ qua. */
async function nhanMot(w, tuNgay) {
  const web = { web_status: w.status, web_payment: w.payment_status };
  const ky = crypto.createHash('sha1').update(JSON.stringify(w)).digest('hex');
  return db.transaction(async (trx) => {
    const co = await trx('orders').where({ web_id: w.id }).modify((q) => db.isMysql && q.forUpdate()).first();
    if (co && co.web_ky === ky) return '';
    if (co && !co.theo_web) { await trx('orders').where({ id: co.id }).update({ ...web, web_ky: ky }); return ''; }
    const cu = String(w.created_at) < new Date(`${tuNgay}T00:00:00+07:00`).toISOString();
    // Đơn chưa có ở đây: bỏ đơn đang chờ tiền, đã hủy, đã hoàn tiền, và đơn đã giao xong từ trước ngày bắt đầu
    if (!co && (w.cho_tien || w.status === 'cancelled' || w.payment_status === 'refunded' || (cu && w.status === 'completed'))) return '';
    const sp = new Map((await trx('products').whereIn('web_id', w.items.map((i) => i.product_id).filter(Boolean)).select('id', 'web_id')).map((p) => [p.web_id, p.id]));
    const dh = require('./dong-hop'); const ct = await dh.congThuc([...sp.values()], trx);
    const tinhVon = async (id) => { for (const p of new Set(items.map((i) => i.product_id))) if (ct.has(p)) await dh.capNhatVon(trx, id, p); }; // hộp có công thức: giá vốn tính ở đây, không lấy của web
    const items = w.items.map((i) => ({ product_id: sp.get(i.product_id) || null, name: i.name, price: i.price, qty: i.qty, line_total: i.line_total, unit_cost: i.unit_cost }));
    const don = {
      ...web, web_ky: ky, theo_web: true, updated_at: new Date(),
      ...Object.fromEntries(['source', 'customer_name', 'phone', 'address', 'province', 'nguoi_nhan', 'loi_chuc', 'delivery_date', 'delivery_slot', 'note', 'payment_method', 'payment_status', 'status', 'subtotal', 'discount', 'adjustment', 'adjustment_note', 'shipping_fee', 'vat_fee', 'vat_fee_percent', 'total', 'deposit_amount'].map((k) => [k, w[k] ?? null])),
      deposit_paid_at: ngayGio(w.deposit_paid_at), paid_at: ngayGio(w.paid_at), completed_at: ngayGio(w.completed_at),
    };
    // Đã khóa sổ: ngày giao xong, ngày nhận tiền về muộn thì tính vào ngày đầu còn mở; đơn nằm trong tháng đã khóa chỉ nhận thêm tiền khách trả và thông tin khách
    const ks = require('./khoa-so'); const den = await ks.den(trx); let dong = false;
    if (den) {
      const mo = new Date(`${ks.ngayMo(den)}T12:00:00+07:00`);
      for (const k of ['completed_at', 'paid_at', 'deposit_paid_at']) if (don[k] && ks.ngayVN(don[k]) <= den) don[k] = co?.[k] || mo;
      if (don.status === 'completed' && co?.status !== 'completed' && ks.ngayXong({ created_at: w.created_at, ...don }) <= den) don.completed_at = mo;
      dong = !!co && !!(await ks.chanDon(trx, co));
      if (dong) for (const k of ['status', 'subtotal', 'discount', 'adjustment', 'adjustment_note', 'shipping_fee', 'vat_fee', 'vat_fee_percent', 'total', 'completed_at', 'delivery_date', ...(w.payment_status === 'refunded' ? ['payment_status', 'deposit_amount', 'paid_at', 'deposit_paid_at'] : [])]) delete don[k];
      if (dong) { delete don.web_ky; if (!Object.keys(don).some((k) => k !== 'updated_at' && oSo(k, co[k]) !== oSo(k, don[k]))) return ''; } // không nhớ là đã nhận, để mở khóa rồi thì lần soát đủ sau lấy lại
    }
    if (co) {
      const doi = [co.status !== w.status && ORDER_STATUS[w.status], co.payment_status !== w.payment_status && PAYMENT_STATUS[w.payment_status]].filter(Boolean).join(', ');
      await trx('orders').where({ id: co.id }).update({ ...don, handled_log: themLog(co, doi || 'Cập nhật thông tin', 'web') });
      const dang = await trx('order_items').where({ order_id: co.id }).orderBy('id');
      const gon = (ds) => JSON.stringify(ds.map((i) => [i.product_id, i.name, i.price, i.qty, i.line_total, ct.has(i.product_id) ? null : i.unit_cost]));
      if (!dong && gon(dang) !== gon(items)) { await trx('order_items').where({ order_id: co.id }).del(); await trx('order_items').insert(items.map((i) => ({ ...i, order_id: co.id }))); await tinhVon(co.id); }
      return 'sua';
    }
    const [id] = await trx('orders').insert({ ...don, web_id: w.id, code: w.code, created_by: 'web', created_at: ngayGio(w.created_at), handled_log: themLog({}, 'Nhận đơn', 'web') });
    await trx('order_items').insert(items.map((i) => ({ ...i, order_id: id }))); await tinhVon(id);
    // Đơn cũ đã xuất hàng trước ngày bắt đầu: bù lại để không trừ vào kho hiện tại
    if (cu && DA_DI.includes(w.status)) {
      const gom = new Map(); for (const i of items) if (i.product_id) gom.set(i.product_id, (gom.get(i.product_id) || 0) + i.qty);
      for (const [product_id, delta] of gom) await trx('kho_so').insert({ product_id, order_id: id, loai: 'dau_ky', delta, note: 'Trước khi dùng sổ kho' });
    }
    return 'moi';
  });
}

let dang = null;
/** Nhận đơn mới + thay đổi từ lần trước. dayDu: soát lại hết từ ngày bắt đầu. Đang chạy thì chờ chung lần đó. */
function nhanDon({ dayDu = false } = {}) {
  if (!dang) dang = lam(dayDu).finally(() => { dang = null; });
  return dang;
}
async function lam(dayDu) {
  const s = await settings.all(); const tu = s.web_tu_ngay || todayVN();
  const het = dayDu || !Number(s.web_moc) || Date.now() - Number(s.web_day_du) > DAY_DU;
  try {
    const { luc, don, hang } = await (await goi(`/cong-quan-ly/don?tu=${tu}${het ? '' : `&sau=${Number(s.web_moc)}`}`)).json();
    await themMau(hang);
    const r = { moi: 0, sua: 0, loi: [] };
    for (const w of don) {
      try { const k = await nhanMot(w, tu); if (k) r[k]++; if (k === 'moi' && Date.now() - ngayGio(w.created_at) < 2 * 86400000) await tb.ghi('don', { ten: `Đơn mới từ web: ${w.customer_name}`, chu: `${tb.so(w.items.reduce((t, i) => t + i.qty, 0))} hộp, ${tb.so(w.total)}`, href: `/don-hang/${(await db('orders').where({ web_id: w.id }).first('id')).id}` }); } catch (e) { console.error('[web] đơn', w.code, e.code || e.name); /* không ghi nguyên câu lỗi vì có thông tin khách */ r.loi.push(w.code); }
    }
    // Có đơn lỗi thì giữ mốc cũ để lần sau lấy lại; mốc lùi 5 phút phòng đồng hồ lệch
    await settings.save({ web_lan_cuoi: Date.now(), web_loi: r.loi.length ? `Chưa nhận được đơn ${r.loi.slice(0, 5).join(', ')}.` : '', ...(r.loi.length ? {} : { web_moc: luc - 300000, ...(het ? { web_day_du: Date.now() } : {}) }) });
    return r;
  } catch (e) {
    const loi = /fetch failed|aborted|timeout|redirect/i.test(e.message) ? 'Không kết nối được với web.' : e.message;
    await settings.save({ web_loi: loi });
    return { error: loi };
  }
}

function batDau() {
  if (!config.webKey) return;
  const chay = async () => { try { if ((await settings.all()).web_bat === '1') await nhanDon(); } catch (e) { console.error('[web]', e.message); } };
  setTimeout(chay, 5000).unref(); setInterval(chay, CHU_KY).unref();
}

module.exports = { nhanDon, chepMau, batDau, daNoi: () => !!config.webKey };
