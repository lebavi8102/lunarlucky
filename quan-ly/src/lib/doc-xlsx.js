/** Đọc file Excel (.xlsx), không cần thư viện ngoài. docXlsx(buf) → [{ name, rows: [{ so, o: [giá trị theo cột A, B…] }] }], bỏ trang ẩn. */
const zlib = require('zlib');

const loi = (chu) => Object.assign(new Error(chu), { nguoiDung: true });
const TOI_DA = 30 * 1024 * 1024; // tổng dung lượng sau khi giải nén

/** Mục lục file zip → hàm lấy từng phần theo tên. */
function moZip(buf) {
  let e = buf.length - 22; const day = Math.max(0, e - 65535);
  while (e >= day && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < day || e < 0) throw loi('File không phải Excel hoặc bị hỏng.');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const muc = new Map(); let da = 0;
  if (n > 2000) throw loi('File Excel quá phức tạp.');
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw loi('File Excel bị hỏng.');
    const dai = buf.readUInt16LE(p + 28); const ten = buf.toString('utf8', p + 46, p + 46 + dai);
    muc.set(ten.replace(/\\/g, '/'), { kieu: buf.readUInt16LE(p + 10), nen: buf.readUInt32LE(p + 20), o: buf.readUInt32LE(p + 42) });
    p += 46 + dai + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  const goc = (ten) => {
    const m = muc.get(ten); if (!m) return null;
    if (buf.readUInt32LE(m.o) !== 0x04034b50) throw loi('File Excel bị hỏng.');
    const dau = m.o + 30 + buf.readUInt16LE(m.o + 26) + buf.readUInt16LE(m.o + 28); const x = buf.subarray(dau, dau + m.nen);
    let ra; try { ra = m.kieu === 0 ? x : zlib.inflateRawSync(x, { maxOutputLength: TOI_DA - da + 1 }); } catch (err) { throw loi(err.code === 'ERR_BUFFER_TOO_LARGE' ? 'File Excel quá lớn.' : 'File Excel bị hỏng.'); }
    da += ra.length; if (da > TOI_DA) throw loi('File Excel quá lớn.');
    return ra;
  };
  return Object.assign((ten) => { const ra = goc(ten); return ra ? ra.toString('utf8').replace(/(<\/?)[A-Za-z][\w.-]{0,30}:/g, '$1') : ''; }, { goc, ten: [...muc.keys()] }); // bỏ tiền tố <x:row>
}
const TEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const giai = (s) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (g, x, d, t) => { if (t) return TEN[t.toLowerCase()]; const n = x ? parseInt(x, 16) : Number(d); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; }).replace(/_x000D_/g, ' ');
const thuoc = (s, k) => { const m = new RegExp(`(?:^|\\s)(?:\\w{1,20}:)?${k}="([^"]*)"`).exec(s || ''); return m ? giai(m[1]) : ''; };
const chu = (s) => [...s.replace(/<rPh[\s\S]{0,5000}?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]{0,200})?>([^<]*)<\/t>/g)].map((m) => giai(m[1])).join('');
const cot = (r) => { let n = 0; for (const c of r) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };

function docTrang(xml, chung) {
  const rows = []; let r = null; let so = 0; let c = 0;
  for (const m of xml.matchAll(/<(row|c)(\s[^>]{0,1000})?>/g)) {
    const a = m[2] || '';
    if (m[1] === 'row') { so = Number(thuoc(a, 'r')) || so + 1; r = { so, o: [] }; c = 0; continue; }
    if (!r) continue;
    const ref = thuoc(a, 'r'); if (ref) c = cot(ref); const i = c++; if (i < 0 || i > 200 || a.endsWith('/')) continue;
    const dau = m.index + m[0].length; const het = xml.indexOf('</c>', dau); if (het < 0) break;
    const than = xml.slice(dau, het); const t = thuoc(a, 't'); const v = /<v(?:\s[^>]{0,200})?>([^<]*)<\/v>/.exec(than)?.[1] ?? '';
    const x = t === 's' ? chung[Number(v)] ?? '' : t === 'inlineStr' ? chu(than) : t === 'str' ? giai(v) : t === 'e' ? '' : v === '' ? '' : Number(v);
    const y = typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim() : x;
    if (y === '' || Number.isNaN(y)) continue;
    if (!r.o.length) { rows.push(r); if (rows.length > 5000) throw loi('File có quá nhiều dòng, mỗi lần nhập tối đa 2.000 dòng.'); }
    r.o[i] = y;
  }
  return rows;
}

function docXlsx(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw loi('Chưa chọn file.');
  if (buf.length > 3 && buf.readUInt32LE(0) === 0xe011cfd0) throw loi('File đang có mật khẩu hoặc là dạng .xls cũ. Mở bằng Excel, chọn Lưu thành, dạng .xlsx rồi nhập lại.');
  if (buf.length < 4 || buf.readUInt16LE(0) !== 0x4b50) throw loi('Chỉ nhận file Excel .xlsx.');
  try {
    const lay = moZip(buf); const wb = lay('xl/workbook.xml'); if (!wb) throw loi('File không phải Excel.');
    const lien = new Map([...lay('xl/_rels/workbook.xml.rels').matchAll(/<Relationship(\s[^>]{0,1000})>/g)].map((m) => [thuoc(m[1], 'Id'), thuoc(m[1], 'Target')]));
    const chung = lay('xl/sharedStrings.xml').split('<si').slice(1).map(chu);
    const ra = [];
    for (const m of wb.matchAll(/<sheet(\s[^>]{0,1000})>/g)) {
      if (/hidden/i.test(thuoc(m[1], 'state')) || ra.length >= 20) continue;
      const d = lien.get(thuoc(m[1], 'id')) || ''; ra.push({ name: thuoc(m[1], 'name'), rows: docTrang(lay(d.startsWith('/') ? d.slice(1) : `xl/${d}`), chung) });
    }
    return ra;
  } catch (err) { if (err.nguoiDung) throw err; if (err instanceof RangeError) throw loi('File Excel bị hỏng.'); throw err; }
}
module.exports = { docXlsx, moZip, giai };
