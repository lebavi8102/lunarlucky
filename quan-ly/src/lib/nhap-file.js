/** Nhập từ file Excel: phiếu kiểm kho, phiếu nhập hàng, danh sách hàng hóa. Có lỗi ở bất kỳ dòng nào thì không ghi gì. */
const db = require('../db');
const { docXlsx } = require('./doc-xlsx');
const { laNgay } = require('./ky');
const { todayVN, slugify, ymd } = require('./format');
const hang = require('./hang');
const kho = require('./kho');
const kiem = require('./kiem');
const lo = require('./lo');

const nem = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
// Tên cột nhận được (đã bỏ dấu). Có cả tên cột trong phiếu kiểm gửi nhân viên và file xuất từ KiotViet
const COT = {
  ma: ['ma-hang', 'ma', 'ma-hang-hoa'], ten: ['ten-hang', 'ten-hang-hoa', 'ten-mon', 'ten'], nhom: ['nhom-hang', 'phan-loai', 'nhom', 'nhom-hang-3-cap'], dl: ['dinh-luong'], dvt: ['don-vi', 'dvt', 'don-vi-tinh'],
  sl: ['thuc-te', 'so-luong', 'so-luong-thuc-te', 'so-dem-duoc', 'so-luong-nhap'], ton: ['ton-kho', 'ton'], nsx: ['ngay-san-xuat', 'nsx'], han: ['han-su-dung', 'hsd', 'han-dung'], gia: ['don-gia', 'gia-nhap', 'gia-mua'],
  loai: ['loai-hang'], price: ['gia-ban', 'gia-ban-le'], gia_10: ['gia-tu-10'], gia_50: ['gia-tu-50'], gia_100: ['gia-tu-100'], cost_price: ['gia-von', 'gia-nhap-le'], cost_price_si: ['gia-nhap-si'], co_han: ['co-han-su-dung'], is_active: ['dang-kinh-doanh'],
};
const NGUOC = new Map(Object.entries(COT).flatMap(([k, ds]) => ds.map((t) => [t, k])));

/** Tìm dòng tiêu đề rồi đổi mỗi dòng thành { dong: số dòng trong Excel, ma, ten… }. can: cột bắt buộc. */
function docBang(buf, can, tenCan) {
  for (const t of docXlsx(buf)) {
    for (let i = 0; i < Math.min(20, t.rows.length); i++) {
      const cot = new Map(); t.rows[i].o.forEach((v, c) => { const k = NGUOC.get(slugify(v)); if (k && ![...cot.values()].includes(k)) cot.set(c, k); });
      const co = new Set(cot.values()); if (!(co.has('ma') || co.has('ten')) || !can.every((k) => co.has(k))) continue;
      const rows = t.rows.slice(i + 1).map((r) => { const x = { dong: r.so }; for (const [c, k] of cot) x[k] = r.o[c] ?? ''; x.ma = String(x.ma ?? '').trim(); x.ten = String(x.ten ?? '').trim(); return x; });
      return { rows, co };
    }
  }
  return nem(`Không thấy cột Mã hàng và ${tenCan} trong file. Tải file mẫu về để xem cách ghi.`);
}
/** Số nguyên: 1200, "1.200", "1,200". '' → null; sai → NaN. */
function soNguyen(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  const s = String(v).replace(/[₫đ\s]/g, ''); return /^\d+$/.test(s) ? Number(s) : /^\d{1,3}([.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, '')) : NaN;
}
const iso = (y, m, d) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return laNgay(s) && y >= 2015 && y < 2060 ? s : undefined; };
const cuoiThang = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Ngày trong ô Excel: ô ngày, 25/12/2026, 12/2026 (hết tháng), "12 tháng" hoặc "1 năm" từ ngày sản xuất. '' → null; sai → undefined. */
function docNgay(v, nsx) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 42005 && v < 58440 ? new Date((Math.floor(v) - 25569) * 86400000).toISOString().slice(0, 10) : undefined;
  const s = v.toLowerCase(); let m; const nam = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  if (/^(-+|không|khong|ko)( có| co)?( hạn| han)?$/.test(s)) return null;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})( |t|$)/.exec(s))) return iso(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s))) return iso(nam(m[3]), +m[2], +m[1]);
  if ((m = /^(\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s))) return +m[1] >= 1 && +m[1] <= 12 ? iso(nam(m[2]), +m[1], cuoiThang(nam(m[2]), +m[1])) : undefined;
  if ((m = /^(\d{1,3}) ?(tháng|thang|th|năm|nam)\b/.exec(s)) && nsx) {
    const [y, t, d] = nsx.split('-').map(Number); const k = y * 12 + t - 1 + Number(m[1]) * (/^n/.test(m[2]) ? 12 : 1); const y2 = Math.floor(k / 12); const t2 = (k % 12) + 1;
    return iso(y2, t2, Math.min(d, cuoiThang(y2, t2)));
  }
  return undefined;
}
const MA = (s) => String(s || '').trim().toUpperCase();
const khoaTen = (s) => slugify(s);
/** "Bánh Danisa" + "200g" → "Bánh Danisa 200g" */
const tenDu = (r) => (r.dl && !khoaTen(r.ten).includes(khoaTen(r.dl)) ? `${r.ten} ${r.dl}` : r.ten).slice(0, 200);
async function maMoi(q) { const n = (await q('products').where('sku', 'like', 'SP%').pluck('sku')).reduce((t, s) => Math.max(t, /^SP\d{1,9}$/.test(s) ? Number(s.slice(2)) : 0), 0); let i = n; return () => `SP${String(++i).padStart(6, '0')}`; }
const bay = async (f) => { try { return await f(); } catch (err) { if (err.nguoiDung) return { loi: [err.message] }; throw err; } };

/** File → các dòng cho phiếu kiểm hoặc phiếu nhập. Mã chưa có: trả về `moi` để hỏi; them = true thì thêm vào Món lẻ.
 *  → { loi, nhac, moi, boQua, dong: [{ id, han, nsx, sl, gia }] } */
const phieu = (buf, { loai, them = false }) => bay(async () => {
  const { rows } = docBang(buf, ['sl'], 'Số lượng'); const nay = todayVN();
  const sp = await db('products').select('id', 'sku', 'name', 'loai', 'co_han'); const theoMa = new Map(sp.filter((p) => p.sku).map((p) => [MA(p.sku), p])); const theoTen = new Map(sp.map((p) => [khoaTen(p.name), p]));
  const loi = []; const nhac = []; const moi = new Map(); const dong = new Map(); let boQua = 0;
  for (const r of rows) {
    const o = `Dòng ${r.dong}`; const sl = soNguyen(r.sl);
    if (sl === null) { if (r.ma || r.ten) boQua++; continue; }
    if (!r.ma && !r.ten) { loi.push(`${o}: có số lượng nhưng chưa ghi mã hoặc tên hàng.`); continue; }
    const goi = `${o}, ${r.ten || r.ma}`;
    if (!(sl >= 0 && sl <= 100000)) { loi.push(`${goi}: số lượng "${r.sl}" không đúng, chỉ ghi số.`); continue; }
    if (loai === 'nhap' && !sl) { boQua++; continue; }
    const nsx = docNgay(r.nsx); if (nsx === undefined || nsx > nay) { loi.push(`${goi}: ngày sản xuất "${r.nsx}" không đúng.`); continue; }
    const han = docNgay(r.han, nsx); if (han === undefined) { loi.push(`${goi}: hạn sử dụng "${r.han}" không đúng${/^\d+ ?(th|n)/i.test(r.han) && !nsx ? ', cần ghi thêm ngày sản xuất' : ''}.`); continue; }
    if (han && nsx && han <= nsx) { loi.push(`${goi}: hạn sử dụng trước ngày sản xuất.`); continue; }
    const gia = loai === 'nhap' ? soNguyen(r.gia) : null; if (gia !== null && !(gia >= 0 && gia <= 100000000)) { loi.push(`${goi}: đơn giá "${r.gia}" không đúng.`); continue; }
    const dayDu = r.ten ? tenDu(r) : ''; const p = r.ma ? theoMa.get(MA(r.ma)) : theoTen.get(khoaTen(dayDu)) || theoTen.get(khoaTen(r.ten)); let khoa;
    if (p) {
      if (p.loai !== 'mon' && han) { loi.push(`${goi}: hộp quà không ghi hạn sử dụng, chỉ ghi cho món lẻ.`); continue; }
      if (r.ma && r.ten && ![khoaTen(r.ten), khoaTen(dayDu)].includes(khoaTen(p.name))) nhac.push(`${o}: mã ${p.sku} trong phần mềm là "${p.name}", trong file ghi "${r.ten}".`);
      if (loai === 'kiem' && p.co_han && sl && !han) nhac.push(`${goi}: chưa ghi hạn sử dụng.`);
      khoa = p.id;
    } else {
      if (!r.ten) { loi.push(`${o}: mã ${r.ma} chưa có trong danh sách hàng, ghi thêm tên hàng.`); continue; }
      khoa = r.ma ? `m:${MA(r.ma)}` : `t:${khoaTen(dayDu)}`; const x = moi.get(khoa) || { ma: r.ma.slice(0, 60), ten: dayDu, nhom: String(r.nhom || ''), dvt: String(r.dvt || ''), co_han: false }; if (r.ma && theoTen.has(khoaTen(dayDu)) && !moi.has(khoa)) nhac.push(`${goi}: mã ${r.ma} chưa có, nhưng đã có hàng trùng tên mang mã ${theoTen.get(khoaTen(dayDu)).sku || '(trống)'}.`); x.co_han = x.co_han || !!han; moi.set(khoa, x);
    }
    if (han && han < nay) { if (loai === 'nhap') { loi.push(`${goi}: đã quá hạn ${ymd(han)}.`); continue; } if (sl) nhac.push(`${goi}: đã hết hạn ${ymd(han)}.`); }
    const k = `${khoa}|${han || ''}`; const cu = dong.get(k);
    if (cu) { cu.sl += sl; cu.gia = cu.gia ?? gia; nhac.push(`${goi}: trùng dòng ${cu.dong}${han ? ' cùng hạn sử dụng' : ''}, đã cộng lại thành ${cu.sl}.`); if (loai === 'nhap' && gia !== null && cu.gia !== gia) loi.push(`${goi}: cùng hàng${han ? ', cùng hạn' : ''} với dòng ${cu.dong} nhưng khác đơn giá.`); } else dong.set(k, { khoa, han, nsx, sl, gia, dong: r.dong });
  }
  if (dong.size > kiem.TOI_DA) loi.push('File có quá nhiều dòng, mỗi lần nhập tối đa 2.000 dòng.');
  if (!loi.length && !dong.size) loi.push('File chưa ghi số lượng ở dòng nào.');
  if (loi.length || (moi.size && !them)) return { loi, nhac, boQua, moi: [...moi.values()], dong: [] };
  if (moi.size) await db.transaction(async (trx) => {
    const maFile = [...moi.values()].map((x) => x.ma).filter(Boolean); // mã ghi sẵn trong file: mã tự đặt phải né
    for (const [k, x] of moi) {
      const r = await hang.luu(null, { name: x.ten, sku: x.ma, tranh: maFile, loai: 'mon', don_vi: x.dvt, nhom: x.nhom, co_han: x.co_han }, trx); if (r.error) nem(`${x.ten}: ${r.error}`);
      for (const l of dong.values()) if (l.khoa === k) l.khoa = r.id;
    }
  });
  let ds = [...dong.values()].map(({ khoa, dong: _, ...l }) => ({ id: khoa, ...l }));
  if (loai === 'kiem') {
    const lots = await lo.tonLo(); const ra = [];
    for (const id of new Set(ds.map((l) => l.id))) {
      const cua = ds.filter((l) => l.id === id); const cuaKho = lots.filter((l) => l.id === id);
      // Ghi 0 mà không ghi hạn: món đó hết sạch, mọi lô về 0. Lô trong kho mà file không nhắc tới: đưa vào phiếu, để chưa đếm
      const het = cua.length === 1 && !cua[0].sl && !cua[0].han && cuaKho.length;
      if (!het) ra.push(...cua); for (const l of cuaKho) if (!cua.some((c) => !het && c.han === l.han)) ra.push({ id, han: l.han, nsx: null, sl: het ? 0 : null, gia: null });
    }
    ds = ra;
  }
  return { loi, nhac, boQua, moi: [], them: moi.size, dong: ds };
});

const coKhong = (v) => (['1', 'co', 'x', 'true'].includes(slugify(v)) ? true : ['0', 'khong', 'false'].includes(slugify(v)) ? false : undefined);
/** Danh sách hàng hóa. Ô trống giữ số cũ. thu: chạy thử rồi bỏ, chỉ để báo trước sẽ thêm, sửa bao nhiêu. */
const hangHoa = (buf, { loaiMac = 'hop', doiTen = false, capNhatTon = false, capNhatVon = false, coVon = false, thu = true, by }) => bay(async () => {
  const { rows, co } = docBang(buf, ['ma', 'ten'], 'Tên hàng'); await kho.dongBoDon(); const kq = { loi: [], nhac: [], them: 0, sua: 0, giu: 0, ton: 0 }; const XONG = Symbol('thử');
  const dung = rows.filter((r) => r.ma || r.ten); if (!dung.length) nem('File chưa có hàng nào.'); if (dung.length > 2000) nem('File có quá nhiều dòng, mỗi lần nhập tối đa 2.000 dòng.');
  const hien = new Map((await kho.bang({ nghi: true })).map((h) => [h.id, h])); const lots = capNhatTon ? await lo.tonLo() : [];
  try {
    await db.transaction(async (trx) => {
      const sp = await trx('products'); const theoMa = new Map(sp.filter((p) => p.sku).map((p) => [MA(p.sku), p])); const theoTen = new Map(sp.map((p) => [khoaTen(p.name), p])); const sinh = await maMoi(trx); const da = new Map(); const dem = []; const maFile = dung.map((r) => r.ma).filter(Boolean);
      for (const r of dung) {
        const goi = `Dòng ${r.dong}, ${r.ten || r.ma}`; const sai = (c) => kq.loi.push(`${goi}: ${c}`); if (kq.loi.length > 100) break;
        const cu = r.ma ? theoMa.get(MA(r.ma)) : theoTen.get(khoaTen(r.ten)); const k = cu ? cu.id : r.ma ? MA(r.ma) : `t:${khoaTen(r.ten)}`;
        if (da.has(k)) { sai(`trùng hàng với dòng ${da.get(k)}.`); continue; } da.set(k, r.dong);
        const lh = slugify(r.loai); const loai = /^mon/.test(lh) ? 'mon' : /^hop/.test(lh) ? 'hop' : !lh || lh.startsWith('hang-hoa') ? cu?.loai || loaiMac : null;
        if (!loai) { sai('cột Loại hàng chỉ ghi Hộp quà hoặc Món lẻ.'); continue; } if (cu && cu.loai !== loai) { sai(`đang là ${cu.loai === 'mon' ? 'Món lẻ' : 'Hộp quà'}, không đổi loại được.`); continue; }
        if (!cu && !r.ten) { sai('chưa ghi tên hàng.'); continue; }
        if (cu && r.ten && r.ten !== cu.name && !doiTen) { sai(`mã ${cu.sku} đang là "${cu.name}", khác tên trong file.`); continue; }
        const b = cu ? { ...cu, co_han: !!cu.co_han, is_active: !!cu.is_active } : { loai, is_active: true, co_han: false, sku: r.ma || (loai === 'mon' ? '' : sinh()), tranh: maFile };
        if (r.ten) b.name = r.ten; if (co.has('nhom') && r.nhom !== '') b.nhom = String(r.nhom); if (r.dvt !== undefined && r.dvt !== '') b.don_vi = String(r.dvt);
        let hong = false;
        for (const c of ['price', 'gia_10', 'gia_50', 'gia_100', ...(coVon && (capNhatVon || !cu) ? ['cost_price', 'cost_price_si'] : [])]) { const v = soNguyen(r[c]); if (v === null || (loai === 'mon' && !['price', 'cost_price'].includes(c))) continue; if (!(v >= 0)) { sai(`${hang.GIA[c]} "${r[c]}" không đúng, chỉ ghi số.`); hong = true; } else b[c] = v; }
        for (const c of ['co_han', 'is_active']) if (r[c] !== undefined && r[c] !== '') { const v = coKhong(r[c]); if (v === undefined) { sai(`${c === 'co_han' ? 'Có hạn sử dụng' : 'Đang kinh doanh'} chỉ ghi Có hoặc Không.`); hong = true; } else if (c !== 'co_han' || loai === 'mon') b[c] = v; }
        if (hong) continue;
        const doi = !cu || ['name', 'nhom', 'don_vi', 'co_han', 'is_active', ...Object.keys(hang.GIA)].some((c) => String(Number(b[c]) || b[c] || '') !== String(Number(cu[c]) || cu[c] || ''));
        let id = cu?.id; if (doi) { const x = await hang.luu(id || null, b, trx); if (x.error) { sai(x.error); continue; } id = x.id; kq[cu ? 'sua' : 'them']++; } else kq.giu++;
        const ton = capNhatTon ? soNguyen(r.ton) : null; if (ton === null) continue; if (!(ton >= 0 && ton <= 100000)) { sai(`tồn kho "${r.ton}" không đúng.`); continue; }
        const h = hien.get(id); if (h?.daDem && h.ton === ton) continue; if (!h?.daDem && !ton && !cu) continue;
        if (b.co_han || lots.some((l) => l.id === id && l.han)) { sai('món có hạn sử dụng, cập nhật tồn ở trang Kiểm kho để ghi theo từng hạn.'); continue; }
        dem.push({ id, han: null, sl: ton });
      }
      if (dem.length && !kq.loi.length) { const r = await kiem.luu({ lines: dem, note: 'Tạo tự động khi nhập hàng hóa từ file Excel', by, xong: true, trx }); kq.ton = dem.length; kq.phieu = r.phieu; }
      if (thu || kq.loi.length) throw XONG;
    });
  } catch (err) { if (err !== XONG) throw err; }
  return kq;
});

module.exports = { phieu, hangHoa, docNgay, soNguyen };
