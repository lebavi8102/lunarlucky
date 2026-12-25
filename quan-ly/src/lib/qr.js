/** Mã QR (kiểu byte, mức sửa lỗi M, bản 1 đến 15). Tự vẽ trên máy chủ để số tài khoản và số tiền của khách không đi qua trang nào khác. */
const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24]; // số byte sửa lỗi mỗi khối theo bản
const KHOI = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10]; // số khối theo bản
const MAX = EC.length;
const soO = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
const chua = (v) => Math.floor(soO(v) / 8) - EC[v - 1] * KHOI[v - 1];

const nhan = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
const soChia = (n) => { const r = Array(n - 1).fill(0).concat(1); let g = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = nhan(r[j], g); if (j + 1 < n) r[j] ^= r[j + 1]; } g = nhan(g, 2); } return r; };
const phanDu = (data, chia) => { const r = chia.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); chia.forEach((c, i) => { r[i] ^= nhan(c, f); }); } return r; };

/** Chữ → byte đã có phần sửa lỗi, trộn đúng thứ tự của bản v */
function maByte(bytes, v) {
  const bit = []; const them = (n, len) => { for (let i = len - 1; i >= 0; i--) bit.push((n >>> i) & 1); };
  them(4, 4); them(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => them(b, 8));
  const cap = chua(v) * 8; them(0, Math.min(4, cap - bit.length)); them(0, (8 - bit.length % 8) % 8);
  for (let p = 0xec; bit.length < cap; p ^= 0xec ^ 0x11) them(p, 8);
  const data = []; for (let i = 0; i < bit.length; i += 8) data.push(parseInt(bit.slice(i, i + 8).join(''), 2));
  const nk = KHOI[v - 1]; const ne = EC[v - 1]; const tong = Math.floor(soO(v) / 8); const ngan = nk - tong % nk; const dai = Math.floor(tong / nk); const chia = soChia(ne);
  const khoi = []; for (let i = 0, k = 0; i < nk; i++) { const d = data.slice(k, k + dai - ne + (i < ngan ? 0 : 1)); k += d.length; const e = phanDu(d, chia); if (i < ngan) d.push(0); khoi.push(d.concat(e)); }
  const ra = []; for (let i = 0; i < khoi[0].length; i++) khoi.forEach((b, j) => { if (i !== dai - ne || j >= ngan) ra.push(b[i]); });
  return ra;
}
const MAT = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];
/** Điểm trừ của một cách che: càng ít thì điện thoại càng dễ quét */
function diemTru(m) {
  const n = m.length; let d = 0; let den = 0;
  for (const cot of [false, true]) for (let a = 0; a < n; a++) {
    const s = Array.from({ length: n }, (_, b) => (cot ? m[b][a] : m[a][b])).join('');
    for (const [x] of s.matchAll(/0{5,}|1{5,}/g)) d += x.length - 2;
    for (let i = 0; i + 11 <= n; i++) { const x = s.slice(i, i + 11); if (x === '10111010000' || x === '00001011101') d += 40; }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { den += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) d += 3; }
  return d + Math.floor(Math.abs(den * 20 - n * n * 10) / (n * n)) * 10;
}

/** Trả về bảng ô: mảng dòng, mỗi ô 0 (trắng) hoặc 1 (đen), chưa có viền trắng */
function ma(chu) {
  const bytes = [...Buffer.from(chu, 'utf8')]; let v = 1; while (v <= MAX && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > chua(v) * 8) v++;
  if (v > MAX) throw new Error('Nội dung mã QR quá dài');
  const n = v * 4 + 17; const m = Array.from({ length: n }, () => Array(n).fill(0)); const co = Array.from({ length: n }, () => Array(n).fill(false));
  const dat = (x, y, d) => { m[y][x] = d ? 1 : 0; co[y][x] = true; };
  for (let i = 0; i < n; i++) { dat(6, i, i % 2 === 0); dat(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const r = Math.max(Math.abs(dx), Math.abs(dy)); const x = cx + dx; const y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) dat(x, y, r !== 2 && r !== 4); }
  const canh = []; if (v > 1) { const so = Math.floor(v / 7) + 2; const buoc = Math.floor((v * 8 + so * 3 + 5) / (so * 4 - 4)) * 2; canh.push(6); for (let p = n - 7; canh.length < so; p -= buoc) canh.splice(1, 0, p); }
  const cuoi = canh.length - 1;
  canh.forEach((x, i) => canh.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === cuoi) || (i === cuoi && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dat(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const dinhDang = (k) => {
    let r = k; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = (k << 10 | r) ^ 0x5412; const g = (i) => (b >>> i) & 1; // mức M có mã 00 nên chỉ còn số cách che
    for (let i = 0; i <= 5; i++) dat(8, i, g(i)); dat(8, 7, g(6)); dat(8, 8, g(7)); dat(7, 8, g(8)); for (let i = 9; i < 15; i++) dat(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) dat(n - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) dat(8, n - 15 + i, g(i)); dat(8, n - 8, 1);
  };
  dinhDang(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = v << 12 | r; for (let i = 0; i < 18; i++) { const c = (b >>> i) & 1; const a = n - 11 + i % 3; const k = Math.floor(i / 3); dat(a, k, c); dat(k, a, c); } }
  const ra = maByte(bytes, v); let i = 0;
  for (let phai = n - 1; phai >= 1; phai -= 2) { if (phai === 6) phai = 5; for (let doc = 0; doc < n; doc++) for (let j = 0; j < 2; j++) { const x = phai - j; const y = ((phai + 1) & 2) === 0 ? n - 1 - doc : doc; if (!co[y][x] && i < ra.length * 8) { m[y][x] = (ra[i >>> 3] >>> (7 - (i & 7))) & 1; i++; } } }
  const che = (k) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!co[y][x] && MAT[k](x, y) === 0) m[y][x] ^= 1; };
  let tot = 0; let it = Infinity; for (let k = 0; k < 8; k++) { che(k); dinhDang(k); const d = diemTru(m); if (d < it) { it = d; tot = k; } che(k); }
  che(tot); dinhDang(tot); return m;
}
/** Hình SVG có sẵn viền trắng 4 ô, to nhỏ tùy ý vẫn nét */
function svg(chu, co = 480) {
  const m = ma(chu); const n = m.length + 8; let d = '';
  m.forEach((h, y) => { for (let x = 0; x < h.length; x++) if (h[x]) { let r = 1; while (h[x + r]) r++; d += `M${x + 4} ${y + 4}h${r}v1h-${r}z`; x += r; } });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${co}" height="${co}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`;
}
module.exports = { ma, svg };
