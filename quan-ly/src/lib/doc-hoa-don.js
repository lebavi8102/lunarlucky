/** Đọc hóa đơn điện tử Việt Nam (file XML theo chuẩn của Tổng cục Thuế), không cần thư viện ngoài. Chỉ đọc số liệu, KHÔNG kiểm tra chữ ký số. */
const { moZip, giai } = require('./doc-xlsx');
const { laNgay } = require('./ky');

const loi = (chu) => Object.assign(new Error(chu), { nguoiDung: true });
const LON = 10 * 1024 * 1024;

/** Phần bên trong thẻ <k> đầu tiên, tìm bằng indexOf nên file cố tình làm rối cũng không treo máy. */
function trong(s, k, tu = 0) {
  for (let i = s.indexOf(`<${k}`, tu); i >= 0; i = s.indexOf(`<${k}`, i + 1)) {
    if (!/[\s>/]/.test(s[i + k.length + 1] || '')) continue; // <Ten khác <TenKhac
    const m = s.indexOf('>', i); if (m < 0) return null; if (s[m - 1] === '/') return { v: '', het: m + 1 };
    const h = s.indexOf(`</${k}>`, m); return h < 0 ? null : { v: s.slice(m + 1, h), het: h + k.length + 3 };
  }
  return null;
}
const the = (s, k) => trong(s, k)?.v ?? '';
const chu = (s, k, dai = 300) => giai(the(s, k).replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, (_, x) => x.replace(/&/g, '&amp;'))).replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFC').slice(0, dai);
/** "9060000", "9060000.0", "9,060,000" → 9060000; trống → null; sai → NaN */
const so = (s) => { const x = String(s).replace(/\s/g, ''); if (!x) return null; const y = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(x) ? x.replace(/,/g, '') : x; return /^-?\d+(\.\d+)?$/.test(y) ? Number(y) : NaN; };
const mst = (s) => String(s || '').replace(/[^\d-]/g, '').slice(0, 20);
const khoa = (ban, kyHieu, soHd) => `${ban.replace(/\D/g, '')}|${kyHieu.toUpperCase()}|${String(soHd).replace(/^0+(?=\d)/, '')}`.slice(0, 80);

function docMot(s) {
  const c = the(s, 'TTChung'); const nd = the(s, 'NDHDon'); const ban = the(nd, 'NBan'); const mua = the(nd, 'NMua'); const t = the(nd, 'TToan');
  const mau = chu(c, 'KHMSHDon', 4); const kyHieu = `${mau}${chu(c, 'KHHDon', 12)}`; const soHd = chu(c, 'SHDon', 20); const ngay = chu(c, 'NLap', 30).slice(0, 10); const mstBan = mst(chu(ban, 'MST'));
  if (!kyHieu || !mstBan || !nd) throw loi('File XML này không phải hóa đơn điện tử.');
  if (!/^\d+$/.test(soHd) || !Number(soHd)) throw loi('Hóa đơn chưa có số, có thể là bản nháp. Nhờ bên bán gửi bản đã phát hành.');
  const nt = chu(c, 'DVTTe', 5).toUpperCase(); const tg = nt && nt !== 'VND' ? so(chu(c, 'TGia')) || NaN : 1;
  const tong = so(chu(t, 'TgTTTBSo')); const thue = so(chu(t, 'TgTThue')) ?? 0; const truoc = so(chu(t, 'TgTCThue')) ?? (tong == null ? null : tong - thue);
  const tien = [tong, thue, truoc].map((x) => (x == null ? NaN : Math.round(x * tg)));
  if (!laNgay(ngay) || tien.some((x) => !Number.isSafeInteger(x) || Math.abs(x) > 1e12)) throw loi('Hóa đơn thiếu ngày hoặc số tiền, chưa đọc được.');
  const suat = new Set(); const ds = the(t, 'THTTLTSuat'); for (let i = 0, r; suat.size < 6 && (r = trong(ds, 'TSuat', i)); i = r.het) { const v = giai(r.v).replace(/[<>]/g, '').trim().slice(0, 12); if (v) suat.add(v); }
  const lq = the(c, 'TTHDLQuan'); const lqSo = chu(lq, 'SHDCLQuan', 20); const lqLoai = lqSo ? { 1: 'thay', 2: 'dc' }[chu(lq, 'TCHDon', 2)] || null : null;
  return {
    khoa: khoa(mstBan, kyHieu, soHd), ky_hieu: kyHieu, so: soHd, ngay, ten_ban: chu(ban, 'Ten') || mstBan, mst_ban: mstBan, ten_mua: chu(mua, 'Ten') || null, mst_mua: mst(chu(mua, 'MST')) || null,
    tong: tien[0], thue: tien[1], truoc_thue: tien[2], thue_suat: [...suat].join(', ').slice(0, 60) || null,
    lq_loai: lqLoai, lq_khoa: lqLoai ? khoa(mstBan, `${chu(lq, 'KHMSHDCLQuan', 4)}${chu(lq, 'KHHDCLQuan', 12)}`, lqSo) : null,
  };
}

const laChu = (b) => (b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.toString('utf8'));
/** Dòng hàng trên một hóa đơn đã lưu: [{ ten, dvt, gia }], gia là giá một đơn vị sau chiết khấu, đã gồm thuế. Bỏ hàng khuyến mại, dòng ghi chú, hóa đơn ngoại tệ. */
function dongHang(xml, khoaHd) {
  const s = laChu(xml).replace(/(<\/?)[A-Za-z][\w.-]{0,30}:/g, '$1'); const ra = [];
  for (let i = 0, r; (r = trong(s, 'DLHDon', i)); i = r.het) {
    let h; try { h = docMot(r.v); } catch { continue; } if (h.khoa !== khoaHd) continue; const nt = chu(the(r.v, 'TTChung'), 'DVTTe', 5).toUpperCase(); if (nt && nt !== 'VND') break;
    const ds = the(the(r.v, 'NDHDon'), 'DSHHDVu');
    for (let j = 0, d; ra.length < 300 && (d = trong(ds, 'HHDVu', j)); j = d.het) {
      const loai = chu(d.v, 'TChat', 2); const ten = chu(d.v, 'THHDVu', 200); if ((loai && loai !== '1') || !ten) continue; const sl = so(chu(d.v, 'SLuong')); const tien = so(chu(d.v, 'ThTien')); const suat = Number(/^\s*(\d+(?:\.\d+)?)\s*%/.exec(chu(d.v, 'TSuat', 12))?.[1]) || 0;
      const g = Math.round((sl > 0 && tien > 0 ? tien / sl : so(chu(d.v, 'DGia'))) * (1 + suat / 100)); if (g > 0 && g <= 1e8) ra.push({ ten, dvt: chu(d.v, 'DVTinh', 30), gia: g });
    } break;
  }
  return ra;
}

/** 1 file .xml → các hóa đơn trong đó. */
function docXml(buf) {
  if (buf.length > LON) throw loi('File hóa đơn quá lớn.');
  const s = laChu(buf).replace(/(<\/?)[A-Za-z][\w.-]{0,30}:/g, '$1'); const ra = [];
  if (!s.trimStart().replace(/^\uFEFF/, '').startsWith('<')) throw loi('File này không phải XML.');
  for (let i = 0, r; ra.length < 50 && (r = trong(s, 'DLHDon', i)); i = r.het) ra.push({ ...docMot(r.v), xml: buf });
  if (!ra.length) throw loi('File XML này không phải hóa đơn điện tử.');
  return ra;
}
/** File người dùng chọn hoặc file kèm trong thư: .xml, hoặc .zip chứa .xml. */
function docFile(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw loi('Chưa chọn file.');
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') throw loi('Đây là file PDF, chỉ để xem. Cần file XML của hóa đơn, thường gửi kèm cùng thư.');
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) return docXml(buf);
  let zip; try { zip = moZip(buf); } catch { throw loi('File nén bị hỏng.'); }
  const ra = []; let sai = null;
  for (const t of zip.ten.filter((x) => /\.xml$/i.test(x) && !/(^|\/)(__MACOSX|\.)/.test(x)).slice(0, 50)) { try { ra.push(...docXml(zip.goc(t))); } catch (e) { sai = e.nguoiDung ? e : loi('File nén bị hỏng.'); } }
  if (!ra.length) throw sai && !/Excel/.test(sai.message) ? sai : loi('Trong file nén không có hóa đơn XML.');
  return ra;
}
module.exports = { docFile, dongHang, khoa };
