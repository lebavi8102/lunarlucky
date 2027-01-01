/**
 * Lịch sử thao tác: ai làm gì, lúc nào, trên thứ gì, số cũ số mới. Chỉ chủ xem được, không ai sửa hay xóa được dòng nào.
 *   Việc thường: theoDoi() đứng trước mọi đường ghi, chụp dòng sổ trước và sau rồi ghi chỗ khác nhau. Trang mới thêm sau này cũng tự được ghi.
 *   Xóa: hàm xóa gọi xoa() trong cùng giao dịch, giữ bản chép để lấy lại trong GIU ngày.
 */
const { AsyncLocalStorage } = require('async_hooks');
const db = require('../db');
const { money, ymd, todayVN, toDate } = require('./format');
const { ORDER_STATUS, PAYMENT_STATUS } = require('./orders');
const { VAI } = require('./quyen');

const GIU = 90;
const NHOM = { don: 'Đơn và khách', tien: 'Tiền', kho: 'Hàng và kho', dat: 'Cài đặt', vao: 'Đăng nhập' };
const dangLam = new AsyncLocalStorage();
const cat = (s, n) => String(s ?? '').trim().slice(0, n) || null;
const QUY = { cash: 'Tiền mặt', bank: 'Ngân hàng', rieng: 'Tiền riêng' };
const co = (v) => (Number(v) ? 'Có' : 'Không');

/** Các mục đáng xem khi sửa: cột → [tên trên màn hình, cách viết]. */
const KHACH = { ten: ['Tên'], phone: ['Điện thoại'], address: ['Địa chỉ'], province: ['Khu vực'], mst: ['Mã số thuế'], note: ['Ghi chú'] };
const BANG = {
  orders: { nhom: 'don', ten: (o) => `${o.customer_name} (${o.code})`, href: (o) => `/don-hang/${o.id}`, cot: { customer_name: ['Tên khách'], phone: ['Điện thoại'], address: ['Địa chỉ'], delivery_date: ['Ngày giao', ymd], note: ['Ghi chú'], total: ['Tổng tiền', money], status: ['Trạng thái', (v) => ORDER_STATUS[v] || v], payment_status: ['Thanh toán', (v) => PAYMENT_STATUS[v] || v], xuat_vat: ['Xuất VAT', co] } },
  products: { nhom: 'kho', ten: (p) => p.name, href: (p) => `/hang-hoa/${p.id}`, cot: { name: ['Tên'], sku: ['Mã'], nhom: ['Nhóm hàng'], don_vi: ['Đơn vị'], price: ['Giá bán', money], gia_10: ['Giá từ 10', money], gia_50: ['Giá từ 50', money], gia_100: ['Giá từ 100', money], cost_price: ['Giá nhập', money], cost_price_si: ['Giá nhập sỉ', money], ton: ['Tồn kho', Number], is_active: ['Đang bán', co], image_id: ['Ảnh', null] } },
  expenses: { nhom: 'tien', ten: (x) => `${x.category} ${money(x.amount)}`, href: (x) => `/so-quy/${x.id}`, cot: { amount: ['Số tiền', money], spent_on: ['Ngày', ymd], category: ['Loại'], method: ['Trả bằng', (v) => QUY[v] || v], nguoi_ung: ['Người chi'], nguoi: ['Người nhận'], note: ['Ghi chú'] } },
  khach_hang: { nhom: 'don', ten: (k) => k.ten, href: (k) => `/khach-hang/${encodeURIComponent(k.khoa)}`, cot: KHACH },
  nha_cung_cap: { nhom: 'tien', ten: (n) => n.ten, href: (n) => `/nha-cung-cap/${n.id}`, cot: { ...KHACH, no_dau: ['Nợ đầu', money] } },
  users: { nhom: 'dat', ten: (u) => u.ten, href: () => '/cai-dat/nguoi-dung', cot: { vai: ['Vai trò', (v) => VAI[v] || v], xem_von: ['Xem giá nhập, lãi', co] } },
  settings: { nhom: 'dat', ten: () => null, href: () => null, cot: { shop_name: ['Tên cửa hàng'], shop_phone: ['Điện thoại'], don_si_tu: ['Đơn sỉ từ'], han_toi_thieu: ['Hạn tối thiểu'], sap_het: ['Mức sắp hết'], vat_tu_2027: ['VAT bán ra', (v) => `${v}%`], quy_tu_ngay: ['Sổ quỹ từ ngày', ymd], quy_dau_tien_mat: ['Tiền mặt ban đầu', money], quy_dau_ngan_hang: ['Ngân hàng ban đầu', money], ck_so: ['Số tài khoản nhận tiền'], ck_ten: ['Tên tài khoản nhận tiền'] } },
};
/** Đường dẫn nói về dòng sổ nào. */
const DAU = [[/^\/(?:don-hang|hoa-don)\/(\d+)/, 'orders'], [/^\/ban-hang\?(?:.*&)?xong=(\d+)/, 'orders'], [/^\/(?:hang-hoa|gia-nhap|kiem-hang\/mon)\/(\d+)/, 'products'], [/^\/so-quy\/(\d+)/, 'expenses'], [/^\/nha-cung-cap\/(\d+)/, 'nha_cung_cap'], [/^\/cai-dat\/nguoi\/(\d+)/, 'users'], [/^\/khach-hang\/([^/?]+)/, 'khach_hang'], [/^\/(?:cai-dat(?:\/ck)?|so-quy\/so-du)$/, 'settings']];
async function docDong(duong) {
  for (const [r, bang] of DAU) {
    const m = r.exec(duong); if (!m) continue;
    if (bang === 'settings') return { bang, row: { ...(await require('./settings').all()) } };
    const row = await db(bang).where(bang === 'khach_hang' ? { khoa: decodeURIComponent(m[1]) } : { id: Number(m[1]) }).first(); if (!row) return null;
    if (bang === 'products') row.ton = Number((await db('kho_so').whereIn('product_id', db('products').where({ id: row.id }).orWhere({ cha_id: row.id }).select('id')).sum({ n: 'delta' }).first()).n) || 0;
    return { bang, row };
  }
  return null;
}
const chuO = (v, f) => (v == null || v === '' ? '' : String(f ? f(v) : v));
/** Chỗ khác nhau giữa hai lần đọc: [[mục, trước, sau]] */
function khac(a, b, bang) {
  const ra = []; for (const [k, [ten, f]] of Object.entries(BANG[bang].cot)) {
    if (String(a[k] ?? '') === String(b[k] ?? '')) continue; if (f === null) { ra.push([ten, '', a[k] ? 'đổi ảnh' : 'thêm ảnh']); continue; }
    const x = chuO(a[k], f); const y = chuO(b[k], f); if (x !== y) ra.push([ten, x.slice(0, 120), y.slice(0, 120)]);
  } return ra;
}

/** Ghi một dòng. q là trx thì ghi hỏng là hỏng cả việc đang làm (dùng lúc xóa). */
async function ghi({ nguoi, nhom, ten, viec, href, doi, loai, cu }, q = db) {
  const [id] = await q('nhat_ky').insert({ ngay: todayVN(), nguoi: cat(nguoi, 80), nhom, ten: cat(ten, 200), viec: cat(viec, 400) || 'Thay đổi', href: href && href.length <= 120 ? href : null, doi: doi?.length ? JSON.stringify(doi) : null, loai: loai || null, cu: cu ? JSON.stringify(cu) : null, created_at: new Date() });
  if (id % 200 === 0) sau(don); return id;
}
let hang = Promise.resolve();
const sau = (f) => { hang = hang.then(f).catch((e) => console.error('[lịch sử]', e.message)); return hang; };
const tu = (d) => sau(() => ghi(d)); // ghi phía sau, không bắt người dùng chờ

/** Ghi việc xóa trong cùng giao dịch với lệnh xóa. cu: { bảng: [dòng] } để dựng lại. */
async function xoa(trx, { loai, ten, viec, href, cu, nhom, by }) { const o = dangLam.getStore(); if (o) o.roi = true; return ghi({ nguoi: by || o?.nguoi, nhom: nhom || BANG[loai].nhom, ten, viec, href, loai, cu }, trx); }

// Không ghi: hỏi số liệu, chuông, lệnh chỉ lấy dữ liệu về
const BO = /^\/(hoi|thong-bao(\/.*)?|so-quy\/lay-bot|hoa-don-vat\/doc-thu|cai-dat\/(lay-don|sao-luu-ngay|nap-ban-sao)|[\w-]+\/doc-file)$/;
const NHOM_DUONG = [[/^\/(ban-hang|tao-set|bao-gia|don-hang|khach-hang|tra-hang)/, 'don'], [/^\/(so-quy|nha-cung-cap|hoa-don-vat|thu-tien)/, 'tien'], [/^\/cai-dat/, 'dat']];
/** Việc không có câu báo sẵn (trang trả lời ngầm). */
const VIEC = [[/^\/kiem-hang\/mon$/, 'Thêm món mới'], [/^\/kiem-hang\/mon\/\d+\/mau$/, 'Thêm màu'], [/^\/kiem-hang\/mon\/\d+\/xoa-mau$/, 'Xóa màu'], [/^\/kiem-hang\/mon\/\d+$/, (b) => [b.ds !== undefined && 'Đếm số lượng', b.anh && 'Chụp ảnh'].filter(Boolean).join(', ') || 'Sửa món'], [/^\/gia-nhap\/\d+$/, 'Điền giá nhập'], [/^\/hang-moi-ve$/, 'Ghi hàng mới về'], [/^\/nhap-hang$/, 'Lưu phiếu nhập'], [/^\/hang-hoa\/nhom$/, 'Sửa nhóm hàng'], [/^\/hang-hoa$/, 'Thêm hàng'], [/^\/hang-hoa\/\d+$/, 'Sửa hàng'], [/^\/nha-cung-cap(\/\d+)?$/, 'Lưu nhà cung cấp'], [/^\/khach-hang$/, 'Thêm khách'], [/^\/ban-hang$/, 'Lên đơn'], [/^\/tao-set$/, 'Tạo set quà']];

function theoDoi(req, res, next) {
  if (req.method === 'GET' && req.query.xuat) { const duong = req.path; const kieu = req.user.ten; res.on('finish', () => { if (res.statusCode === 200) tu({ nguoi: kieu, nhom: (NHOM_DUONG.find(([r]) => r.test(duong)) || [0, 'kho'])[1], viec: `Tải file Excel: ${TRANG[duong] || duong.slice(1)}`, href: TRANG[duong] ? duong : null }); }); return next(); }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || BO.test(req.path)) return next();
  const o = { nguoi: req.user.ten, roi: false, hong: false }; const duong = req.path; const than = { ds: req.body?.ds, anh: !!req.body?.anh };
  return docDong(duong).catch(() => null).then((truoc) => {
    const { json, render } = res;
    res.json = function guiJson(b) { if (b && (b.error || (Array.isArray(b.loi) ? b.loi.length : b.loi) || b.ghi === false)) o.hong = true; return json.call(this, b); };
    res.render = function ve(...a) { o.hong = true; return render.apply(this, a); }; // ghi xong luôn chuyển trang; vẽ lại trang là có lỗi
    res.on('finish', () => {
      const bao = req.session?.flash; if (o.roi || o.hong || res.statusCode >= 400 || bao?.type === 'error') return; const chep = bao?.message; const toi = String(res.get('location') || '');
      if (/nhap-file$/.test(duong) && !chep) return; // mới đọc thử file
      sau(async () => {
        const sauDo = truoc ? await docDong(duong) : await docDong(toi); const doi = truoc && sauDo ? khac(truoc.row, sauDo.row, truoc.bang) : []; const d = sauDo || truoc; const B = d && BANG[d.bang];
        const v = VIEC.find(([r]) => r.test(duong)); const san = v && (typeof v[1] === 'function' ? v[1](than) : v[1]); if (!chep && !san && !doi.length) return;
        await ghi({ nguoi: o.nguoi, nhom: (NHOM_DUONG.find(([r]) => r.test(duong)) || [0, 'kho'])[1], ten: B ? B.ten(d.row) : null, viec: chep || san || 'Sửa', href: B ? B.href(d.row) : (/^\/(nhap-hang|dong-hop|kiem-kho|xuat-khac|bao-gia|tra-hang)\/[\w-]+$/.exec(toi.split('?')[0]) || /^\/(nhap-hang|dong-hop|kiem-kho|bao-gia|tra-hang)\/[\w-]+/.exec(duong) || [null])[0], doi });
      });
    });
    return dangLam.run(o, next);
  }).catch(next);
}
const TRANG = { '/hang-hoa': 'Hàng hóa', '/khach-hang': 'Khách hàng', '/don-hang': 'Đơn hàng', '/so-quy': 'Sổ quỹ', '/nha-cung-cap': 'Nhà cung cấp', '/bao-cao': 'Lãi lỗ', '/nhap-hang': 'Nhập hàng', '/hoa-don-vat': 'Hóa đơn VAT', '/kiem-hang': 'Kiểm hàng', '/kiem-kho': 'Kiểm kho', '/tra-hang': 'Trả hàng' };

const loiND = (chu) => Object.assign(new Error(chu), { nguoiDung: true });
const thoLuc = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, /_(at|luc)$/.test(k) && v != null ? toDate(v) : v]));
/** Dựng lại từng loại đã xóa. Trả về đường dẫn để mở. */
const DUNG = {
  async expenses(trx, { expenses: [x] }) {
    const loi = await require('./khoa-so').chan(trx, x.spent_on); if (loi) throw loiND(loi);
    if (x.web_id && await trx('expenses').where({ web_id: x.web_id }).first('id')) throw loiND('Khoản này bot đã gửi lại rồi.'); if (x.ncc_id && !(await trx('nha_cung_cap').where({ id: x.ncc_id }).first('id'))) throw loiND('Nhà cung cấp của phiếu này không còn.');
    await trx('expenses').insert(thoLuc(x)); return `/so-quy/${x.id}`;
  },
  async khach_hang(trx, { khach_hang: [k] }) { const t = await trx('khach_hang').where({ khoa: k.khoa }).first('ten'); if (t) throw loiND(`Số ${k.phone} đang là của khách ${t.ten}.`); await trx('khach_hang').insert(thoLuc(k)); return `/khach-hang/${encodeURIComponent(k.khoa)}`; },
  async nha_cung_cap(trx, { nha_cung_cap: [n] }) { const { slugify } = require('./format'); if ((await trx('nha_cung_cap').pluck('ten')).some((t) => slugify(t) === slugify(n.ten))) throw loiND(`Đã có nhà cung cấp tên ${n.ten}.`); await trx('nha_cung_cap').insert(thoLuc(n)); return `/nha-cung-cap/${n.id}`; },
  async thu_tien(trx, { thu_tien: [t] }, by) { const r = await require('./thu-tien').ghiThu(trx, t.order_id, { amount: Number(t.amount), day: t.paid_on, method: t.method, note: t.note }, by); if (r.error) throw loiND(r.error); return `/don-hang/${t.order_id}`; },
  async products(trx, { products, cong_thuc: ct = [] }) {
    const ma = products.map((p) => p.sku).filter(Boolean); const trung = ma.length && await trx('products').whereIn('sku', ma).first('sku', 'name'); if (trung) throw loiND(`Mã ${trung.sku} đang là của ${trung.name}.`);
    const anh = new Set(await trx('media').whereIn('id', products.map((p) => p.image_id).filter(Boolean)).pluck('id')); const cha = new Set([...products.map((p) => p.id), ...await trx('products').whereIn('id', products.map((p) => p.cha_id).filter(Boolean)).pluck('id')]);
    for (const p of [...products].sort((a, b) => (a.cha_id ? 1 : 0) - (b.cha_id ? 1 : 0))) { if (p.cha_id && !cha.has(p.cha_id)) throw loiND('Tên chung của màu này không còn.'); await trx('products').insert({ ...thoLuc(p), image_id: anh.has(p.image_id) ? p.image_id : null }); }
    const mon = new Set(await trx('products').whereIn('id', ct.map((c) => c.mon_id)).pluck('id')); for (const c of ct) if (mon.has(c.mon_id)) await trx('cong_thuc').insert(thoLuc(c)); return `/hang-hoa/${products[0].id}`;
  },
};
/** Lấy lại thứ đã xóa. → { ten, href } hoặc { error } */
async function layLai(id, by) {
  const o = dangLam.getStore(); if (o) o.roi = true;
  try {
    return await db.transaction(async (trx) => {
      const r = await trx('nhat_ky').where({ id }).modify((q) => db.isMysql && q.forUpdate()).first(); if (!r || !r.loai) throw loiND('Không tìm thấy dòng này.'); if (r.lai_luc) throw loiND('Đã lấy lại rồi.'); if (!r.cu) throw loiND(`Đã quá ${GIU} ngày nên không lấy lại được.`);
      await trx('nhat_ky').where({ id }).update({ lai_luc: new Date(), lai_boi: cat(by, 80) }); const href = await DUNG[r.loai](trx, JSON.parse(r.cu), by);
      await ghi({ nguoi: by, nhom: r.nhom, ten: r.ten, viec: 'Lấy lại sau khi xóa', href }, trx); return { ten: r.ten, href };
    });
  } catch (e) { if (e.nguoiDung) return { error: e.message }; if (/unique|duplicate|constraint/i.test(e.message)) return { error: 'Chưa lấy lại được vì có thứ khác đang dùng chỗ này.' }; throw e; }
}
/** Xóa quá GIU ngày: bỏ bản chép và ảnh đi kèm, dòng lịch sử vẫn còn. */
async function don() {
  for (const r of await db('nhat_ky').whereNotNull('cu').where('ngay', '<', todayVN(-GIU)).limit(500).select('id', 'loai', 'cu', 'lai_luc')) {
    const anh = r.loai === 'products' && !r.lai_luc ? JSON.parse(r.cu).products.map((p) => p.image_id).filter(Boolean) : []; const con = anh.length ? await db('products').whereIn('image_id', anh).pluck('image_id') : []; const bo = anh.filter((a) => !con.includes(a));
    if (bo.length) await db('media').whereIn('id', bo).del(); await db('nhat_ky').where({ id: r.id }).update({ cu: null });
  }
}

const MOI_TRANG = 50;
async function danhSach({ nhom = '', nguoi = '', q = '', tu: tuNgay = '', den = '', xoa: chiXoa = false, trang = 1 } = {}) {
  const loc = db('nhat_ky').modify((s) => { if (NHOM[nhom]) s.where({ nhom }); if (nguoi) s.where({ nguoi }); if (tuNgay) s.where('ngay', '>=', tuNgay); if (den) s.where('ngay', '<=', den); if (chiXoa) s.whereNotNull('loai'); if (q) { const k = `%${q}%`; s.where((w) => w.where('ten', 'like', k).orWhere('viec', 'like', k)); } });
  const [{ n }] = await loc.clone().count({ n: '*' }); const rows = await loc.clone().orderBy('id', 'desc').limit(MOI_TRANG).offset((trang - 1) * MOI_TRANG).select('id', 'ngay', 'nguoi', 'nhom', 'ten', 'viec', 'href', 'doi', 'loai', 'lai_boi', 'lai_luc', 'created_at', db.raw('case when cu is null then 0 else 1 end as con'));
  return { n: Number(n), trangCuoi: Math.max(1, Math.ceil(Number(n) / MOI_TRANG)), rows: rows.map((r) => ({ ...r, doi: r.doi ? JSON.parse(r.doi) : [], con: !!Number(r.con) && !r.lai_luc })) };
}
const nguoiCo = () => db('nhat_ky').whereNotNull('nguoi').distinct('nguoi').orderBy('nguoi').pluck('nguoi');
module.exports = { GIU, NHOM, khac, ghi, tu, xoa, theoDoi, layLai, don, danhSach, nguoiCo, xong: () => hang };
