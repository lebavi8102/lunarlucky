/** Kiểm hàng bằng điện thoại: mỗi món một lần lưu, vào kho luôn. Mỗi lần chỉ ghi phần vừa sửa, nên người đếm và người chụp ảnh, ghi giá cùng làm không đè nhau.
 *  Số đếm trong ngày gom vào một phiếu kiểm kho, xem lại và hủy ở mục Phiếu kiểm kho. */
const db = require('../db');
const kho = require('./kho');
const lo = require('./lo');
const hang = require('./hang');
const dh = require('./dong-hop');
const { loaiAnh } = require('./anh');
const { laNgay } = require('./ky');
const { slugify, todayVN, ymd } = require('./format');

const nem = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const bay = async (f) => { try { return await f(); } catch (err) { if (err.nguoiDung) return { error: err.message }; throw err; } };
const khoaDong = (q) => q.modify((x) => db.isMysql && x.forUpdate());
const ghiChuNgay = () => `Kiểm hàng ngày ${ymd(todayVN())}`;
const laGia = (g) => Number.isInteger(g) && g >= 0 && g <= 100000000;

/** Hàng để kiểm: đang bán hoặc còn trong kho. Món chưa đếm thì không kèm số tồn, để người đếm không chép theo sổ; hàng vào bằng phiếu nhập thì có (ton).
 *  demNay: hôm nay đã đếm rồi, ghi hàng mới về phải coi chừng ghi hai lần.
 *  chiDem: người chỉ đếm và chụp ảnh thì không có giá; ảnh hộp quà đang dùng để bán (khoaAnh) thì không đổi được. */
async function danhSach(coVon, chiDem = false) {
  await kho.dongBoDon();
  const [ds, lots, ton, dem, huy, gia, nhap, ct, phieuNay] = await Promise.all([
    db('products').orderBy('name').select('id', 'sku', 'name', 'loai', 'don_vi', 'nhom', 'image_id', 'price', 'cost_price', 'is_active', 'co_han'), lo.tonLo(), db('kho_so').groupBy('product_id').select('product_id').sum({ n: 'delta' }),
    db('kho_so').where({ loai: 'kiem' }).distinct('product_id', 'phieu'), db('phieu_kiem').where({ trang_thai: 'huy' }).pluck('phieu'),
    coVon ? lo.gia() : null, db('kho_so').where({ loai: 'nhap' }).groupBy('product_id').select('product_id').max({ g: 'gia_nhap' }), coVon ? dh.congThuc() : new Map(),
    db('phieu_kiem').where({ note: ghiChuNgay(), trang_thai: 'xong' }).pluck('phieu'),
  ]);
  const con = new Map(ton.map((r) => [r.product_id, Number(r.n)])); const daHuy = new Set(huy); const roi = new Set(dem.filter((r) => !daHuy.has(r.phieu)).map((r) => r.product_id)); const theoPhieu = new Set(nhap.filter((r) => r.g != null).map((r) => r.product_id)); const daNhap = new Set(nhap.map((r) => r.product_id)); const nay = new Set(dem.filter((r) => phieuNay.includes(r.phieu)).map((r) => r.product_id));
  const g0 = (p) => (!coVon ? null : p.loai === 'mon' ? gia.moi(p.id) : ct.has(p.id) ? dh.tamTinh(ct.get(p.id), gia) : p.cost_price_si ?? p.cost_price); // giá để nhân ra tiền hàng
  return ds.filter((p) => p.is_active || con.get(p.id)).map((p) => {
    const mon = p.loai === 'mon'; const cuaMon = lots.filter((l) => l.id === p.id); const g = !coVon ? null : mon ? gia.moi(p.id) : p.cost_price;
    const so = !roi.has(p.id) ? null : mon ? (cuaMon.length ? cuaMon.map((l) => ({ ...lo.tach(l.han), sl: l.ton })) : [{ han: null, sl: 0 }]) : [{ han: null, sl: con.get(p.id) || 0 }];
    const tien = !g0(p) || !so ? null : Math.round(mon ? cuaMon.reduce((t, l) => t + l.ton * (gia.lo(p.id, l.han) || 0), 0) : (con.get(p.id) || 0) * g0(p));
    return { id: p.id, ma: p.sku || '', ten: p.name, mon, dvt: p.don_vi || (mon ? '' : 'hộp'), nhom: p.nhom || '', anh: p.image_id, ...(chiDem ? { khoaAnh: !mon && !!p.image_id } : { gia: p.price || null }), dem: so, han: cuaMon.filter((l) => l.han).map((l) => lo.tach(l.han)), coHan: mon && !!p.co_han, ...(!so && daNhap.has(p.id) ? { ton: con.get(p.id) || 0 } : {}), ...(nay.has(p.id) ? { demNay: true } : {}), ...(coVon ? { giaNhap: g == null ? null : Math.round(g), khoaVon: mon ? theoPhieu.has(p.id) : ct.has(p.id), tien } : {}) };
  });
}

function soatDem(ds, mon) {
  if (!Array.isArray(ds) || !ds.length || ds.length > 30) nem('Ghi số lượng đếm được.');
  const ra = ds.map((l) => ({ han: mon ? lo.ghep(l?.han, l?.mau) : null, ngay: mon ? l?.han || null : null, sl: l?.sl })); const coMau = ra.some((l) => lo.tach(l.han).mau);
  if (ra.some((l) => !Number.isInteger(l.sl) || l.sl < 0 || l.sl > 100000)) nem('Số lượng chỉ ghi số, từ 0 trở lên.');
  if (ra.some((l) => l.ngay && (!laNgay(l.ngay) || l.ngay < '2015-01-01' || l.ngay > '2060-01-01'))) nem('Hạn sử dụng không đúng.');
  if (ra.length > 1 && ra.some((l) => l.ngay || !l.han) && ra.some((l) => !l.ngay)) nem(coMau && ra.some((l) => !l.han) ? 'Ghi màu hoặc hạn cho từng dòng.' : 'Có nhiều hạn thì ghi hạn cho từng dòng.');
  if (new Set(ra.map((l) => `${l.ngay || ''}|${slugify(lo.tach(l.han).mau)}`)).size !== ra.length) nem(coMau ? 'Hai dòng cùng màu, cùng hạn, gộp lại thành một.' : 'Hai dòng cùng một hạn sử dụng, gộp lại thành một.');
  return ra;
}
function soat(b, mon, coVon) {
  const x = {}; if ('ds' in b) x.ds = soatDem(b.ds, mon);
  if ('ten' in b) { x.ten = String(b.ten ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 200); if (!slugify(x.ten)) nem('Ghi tên hàng.'); }
  if ('gia' in b) { if (b.gia !== null && !laGia(b.gia)) nem('Giá lẻ chỉ ghi số.'); if (!mon && !b.gia) nem('Ghi giá lẻ.'); x.gia = b.gia || 0; }
  if ('giaNhap' in b && coVon) { if (b.giaNhap !== null && !laGia(b.giaNhap)) nem('Giá nhập chỉ ghi số.'); x.giaNhap = b.giaNhap || null; }
  if (b.anh) { const data = Buffer.from(String(b.anh).replace(/^data:[^,]*,/, ''), 'base64'); const mime = loaiAnh(data); if (!mime || data.length > 1024 * 1024) nem('Ảnh không đọc được, chụp lại ảnh khác.'); x.anh = { mime, data }; }
  return x;
}

/** Phiếu kiểm của hôm nay, chưa có thì tạo. */
async function phieuNgay(by) {
  const note = ghiChuNgay(); const co = await db('phieu_kiem').where({ note, trang_thai: 'xong' }).orderBy('id').first('phieu'); if (co) return { phieu: co.phieu, note };
  const [id] = await db('phieu_kiem').insert({ phieu: `tam-${Date.now()}-${Math.random()}`.slice(0, 40), ds: '[]', note, created_by: by || null, trang_thai: 'xong', xong_by: by || null, xong_luc: new Date() });
  const phieu = `KK${String(id).padStart(6, '0')}`; await db('phieu_kiem').where({ id }).update({ phieu }); return { phieu, note };
}
/** Khóa phiếu trước, khóa món sau, rồi mới đọc tồn: cùng thứ tự với lúc hủy phiếu. */
const khoaPhieu = async (trx, k) => { const p = await khoaDong(trx('phieu_kiem').where({ phieu: k.phieu })).first('ds', 'trang_thai'); if (p?.trang_thai !== 'xong') nem('Phiếu kiểm hôm nay vừa bị hủy. Bấm Lưu lại.'); return JSON.parse(p.ds); };

/** Đếm một món là đếm hết món đó: hạn có trong sổ mà không thấy trên kệ thì về 0. */
async function ghiDem(trx, p, ds, k, dsPhieu, by) {
  const mon = p.loai === 'mon'; const lots = mon ? await lo.tonLo([p.id], trx) : [];
  const dem = lots.length && ds.every((l) => !l.sl) ? [] : ds; const lines = [...dem, ...lots.filter((x) => !dem.some((l) => l.han === x.han)).map((x) => ({ han: x.han, sl: 0 }))];
  const r = await kho.ghiPhieu({ loai: 'kiem', lines: lines.map((l) => ({ productId: p.id, qty: l.sl, han: l.han })), note: k.note, by, trx, ma: k.phieu }); if (r.error) nem(r.error);
  // Sửa số nhiều lần trong ngày: phiếu chỉ giữ số cuối, so với tồn trước lần đếm đầu
  const da = await trx('kho_so').where({ phieu: k.phieu, product_id: p.id }).groupBy('han_dung').select('han_dung').sum({ n: 'delta' }); const gia = await lo.gia([p.id], trx); const cu = dsPhieu.filter((l) => l.id !== p.id);
  for (const d of da) { const han = d.han_dung || null; const sl = lines.find((l) => l.han === han)?.sl || 0; const ton = sl - Number(d.n); const g = mon ? gia.lo(p.id, han) : p.cost_price_si ?? p.cost_price; if (sl || ton || da.length === 1) cu.push({ id: p.id, han, nsx: null, sl, ton, gia: g == null ? null : Math.round(g), by: by || null }); }
  await trx('phieu_kiem').where({ phieu: k.phieu }).update({ ds: JSON.stringify(cu), xong_by: by || null, xong_luc: new Date() });
  if (mon) await trx('products').where({ id: p.id }).update({ co_han: ds.some((l) => lo.ngay(l.han)) });
}

const trungTen = async (trx, ten, id = 0) => { const khoa = slugify(ten); return (await trx('products').select('id', 'name')).find((p) => p.id !== id && slugify(p.name) === khoa); };
/** b: chỉ gồm phần vừa sửa { ds: [{ han, sl }], ten, gia, giaNhap, anh }. Đổi tên thì mã hàng giữ nguyên. */
const luuMon = (id, b, by, coVon, chiDem = false) => bay(async () => {
  const p0 = await db('products').where({ id: Number(id) || 0 }).first(); if (!p0) nem('Không tìm thấy món này.'); const x = soat(chiDem ? { ...('ds' in b && { ds: b.ds }), anh: b.anh } : b, p0.loai === 'mon', coVon);
  let k = null; if (x.ds) { await kho.dongBoDon(); k = await phieuNgay(by); }
  await db.transaction(async (trx) => {
    const dsPhieu = k && await khoaPhieu(trx, k); const p = await khoaDong(trx('products').where({ id: p0.id })).first(); if (!p) nem('Không tìm thấy món này.'); const sua = {}; if (chiDem && x.anh && p.image_id && p.loai !== 'mon') nem('Hộp này đã có ảnh rồi. Cần đổi thì nhờ chủ cửa hàng.');
    if (x.ten && x.ten !== p.name) { const co = slugify(x.ten) !== slugify(p.name) && await trungTen(trx, x.ten, p.id); if (co) nem(`Đã có "${co.name}" trong danh sách. Ghi tên khác.`); sua.name = x.ten; }
    if ('gia' in x) sua.price = x.gia; if ('giaNhap' in x) sua.cost_price = x.giaNhap; if (x.anh) [sua.image_id] = await trx('media').insert(x.anh);
    if (Object.keys(sua).length) await trx('products').where({ id: p.id }).update(sua); if (x.anh && p.image_id) await trx('media').where({ id: p.image_id }).del();
    if (k) await ghiDem(trx, p, x.ds, k, dsPhieu, by);
  });
  return { id: p0.id };
});

/** Món chưa có tên trong phần mềm: thêm và ghi luôn một lần, mã tự đặt. chiDem: không ghi giá, để người có quyền điền sau. */
const themMon = (b, by, coVon, chiDem = false) => bay(async () => {
  if (!slugify(b.ten)) nem('Ghi tên món.'); const x = soat(chiDem ? { ...('ds' in b && { ds: b.ds }), anh: b.anh } : b, true, coVon && !chiDem); let k = null; if (x.ds) { await kho.dongBoDon(); k = await phieuNgay(by); }
  return db.transaction(async (trx) => {
    const dsPhieu = k && await khoaPhieu(trx, k); const co = await trungTen(trx, b.ten); if (co) nem(`Đã có "${co.name}" trong danh sách. Tìm tên đó rồi ghi vào.`);
    const r = await hang.luu(null, { name: b.ten, loai: 'mon', don_vi: b.dvt, nhom: b.nhom, price: x.gia, cost_price: x.giaNhap }, trx); if (r.error) nem(r.error);
    if (x.anh) { const [a] = await trx('media').insert(x.anh); await trx('products').where({ id: r.id }).update({ image_id: a }); }
    if (k) await ghiDem(trx, await trx('products').where({ id: r.id }).first(), x.ds, k, dsPhieu, by);
    return { id: r.id };
  });
});

module.exports = { danhSach, luuMon, themMon };
