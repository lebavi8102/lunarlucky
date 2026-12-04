/**
 * Nhận ra mẫu giỏ từ ảnh khách gửi bằng cách SO ẢNH với kho ảnh của shop (ảnh sản phẩm đang bán + ảnh báo giá sỉ),
 * không để AI đoán (04/12/2026: AI nhìn thẻ "Tết Vạn Phúc" trên giỏ Viên Mãn rồi báo nhầm giá Vạn Phúc).
 * Ảnh khách thường là ảnh của shop bị cắt/thu nhỏ → tìm vị trí + cỡ khớp nhất trong từng ảnh gốc (so phần chi tiết,
 * bỏ phông nền). Chỉ trả kết quả khi CHẮC: điểm cao VÀ bỏ xa mẫu đứng thứ hai. Ảnh chụp khác → không chắc → bot không đoán.
 * Dùng bộ giải ảnh WASM (@jsquash) như lib/jpeg.js — máy chủ Render không có sharp.
 */
const fs = require('fs');
const path = require('path');
const db = require('../db');

const SURE = 0.75; // điểm tối thiểu (ảnh shop bị cắt 25–30% vẫn đạt ≥ 0.9 khi thử 04/12/2026)
const GAP = 0.15; // phải hơn mẫu khác tên ít nhất chừng này (thử: cách nhau ≥ 0.18)
const FR = [1, 0.9, 0.8, 0.7, 0.6, 0.5]; // ảnh khách chiếm bao nhiêu bề ngang ảnh gốc
const wasm = (p) => WebAssembly.compile(fs.readFileSync(require.resolve(p)));

let codecs = null;
function init() {
  if (!codecs) {
    codecs = (async () => {
      const [jd, wd] = await Promise.all([import('@jsquash/jpeg/decode.js'), import('@jsquash/webp/decode.js')]);
      await jd.init(await wasm('@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm'));
      await wd.init(await wasm('@jsquash/webp/codec/dec/webp_dec.wasm'));
      return { jpeg: jd.default, webp: wd.default };
    })().catch((err) => { codecs = null; throw err; });
  }
  return codecs;
}

const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
const isWebp = (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';

/** Giải ảnh → { width, height, data(RGBA) } hoặc null (PNG/khác: không hỗ trợ → bot không đoán). */
async function decode(buf) {
  const c = await init();
  if (isJpeg(buf)) return c.jpeg(buf);
  if (isWebp(buf)) return c.webp(buf);
  return null;
}

/**
 * Ảnh xám thu nhỏ về bề ngang tw, đã LỌC CHI TIẾT (trừ trung bình vùng 5×5): bỏ phông nền/ánh sáng chung
 * (ảnh nào của shop cũng cùng phông nên so cả ảnh thì mẫu nào cũng "giống"), giữ nét của món trong giỏ.
 */
function gray(img, tw) {
  const { width: W, height: H, data: d } = img; const th = Math.max(1, Math.round((H * tw) / W));
  const g = new Float32Array(tw * th);
  for (let y = 0; y < th; y++) {
    const ya = Math.floor((y * H) / th); const yb = Math.max(ya + 1, Math.floor(((y + 1) * H) / th));
    for (let x = 0; x < tw; x++) {
      const xa = Math.floor((x * W) / tw); const xb = Math.max(xa + 1, Math.floor(((x + 1) * W) / tw));
      let s = 0; let n = 0; const sx = Math.max(1, (xb - xa) >> 2); const sy = Math.max(1, (yb - ya) >> 2);
      for (let yy = ya; yy < yb; yy += sy) {
        for (let xx = xa; xx < xb; xx += sx) {
          const i = (yy * W + xx) * 4; const a = d[i + 3] / 255;
          s += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a); n++;
        }
      }
      g[y * tw + x] = s / n;
    }
  }
  const p = new Float32Array(g.length); const r = 2;
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      let s = 0; let n = 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(th - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(tw - 1, x + r); xx++) { s += g[yy * tw + xx]; n++; }
      p[y * tw + x] = g[y * tw + x] - s / n;
    }
  }
  return { w: tw, h: th, p };
}

/** Độ giống (tương quan chuẩn hóa) của ảnh khách q đặt tại (ox, oy) trên ảnh gốc R. */
function ncc(R, q, ox, oy) {
  let sr = 0; let sq = 0; let srr = 0; let sqq = 0; let srq = 0; const n = q.w * q.h;
  for (let y = 0; y < q.h; y++) {
    const ro = (y + oy) * R.w + ox; const qo = y * q.w;
    for (let x = 0; x < q.w; x++) { const a = R.p[ro + x]; const b = q.p[qo + x]; sr += a; sq += b; srr += a * a; sqq += b * b; srq += a * b; }
  }
  const cov = srq - (sr * sq) / n; const vr = srr - (sr * sr) / n; const vq = sqq - (sq * sq) / n;
  return vr > 1e-6 && vq > 1e-6 ? cov / Math.sqrt(vr * vq) : -1;
}

/** Ảnh khách có thể là một phần ảnh gốc: thử các cỡ và mọi vị trí, lấy điểm cao nhất. */
function score(R, qImg) {
  let best = -1;
  for (const f of FR) {
    const Q = gray(qImg, Math.round(R.w * f));
    if (Q.h > R.h || Q.h < 4) continue;
    for (let oy = 0; oy <= R.h - Q.h; oy++) for (let ox = 0; ox <= R.w - Q.w; ox++) best = Math.max(best, ncc(R, Q, ox, oy));
  }
  return best;
}

const refOf = (img) => ({ g24: gray(img, 24), g48: gray(img, 48) });

// ── Kho ảnh của shop (nạp khi cần, làm mới sau 30 phút) ──
let index = null; let indexAt = 0; let building = null;
async function buildIndex() {
  const refs = [];
  const prods = await db('products').where({ is_active: true }).select('id', 'name', 'image_id', 'gallery');
  for (const p of prods) {
    let ids = [p.image_id];
    try { ids = ids.concat(JSON.parse(p.gallery || '[]')); } catch (_) { /* bỏ qua */ }
    for (const id of ids.filter(Boolean).slice(0, 4)) {
      const m = await db('media').where({ id }).first('data');
      if (!m) continue;
      try {
        const img = await decode(Buffer.from(m.data));
        if (img) refs.push({ ten: p.name, productId: p.id, imageId: id, url: `/media/${id}.jpg`, ...refOf(img) });
      } catch (_) { /* ảnh hỏng thì bỏ */ }
    }
  }
  // Ảnh báo giá sỉ (có tên + mã mẫu theo bảng giá catalogue)
  const pk = require('./anh-gia-si');
  for (const k of Object.keys(pk.PHAN_KHUC)) {
    for (const x of pk.list(k)) {
      try {
        const img = await decode(fs.readFileSync(path.join(__dirname, '../../public', x.file)));
        if (img) refs.push({ ten: x.ten, ma: x.ma || '', url: x.file, ...refOf(img) });
      } catch (_) { /* bỏ */ }
    }
  }
  return refs;
}
async function getIndex() {
  if (index && Date.now() - indexAt < 30 * 60000) return index;
  if (!building) {
    building = buildIndex().then((r) => { index = r; indexAt = Date.now(); return r; }).finally(() => { building = null; });
  }
  return index || building;
}

const key = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/^(gio|hop|set)\s+/, '').trim();

/**
 * Ảnh khách (Buffer) → { ten, ma, productId, url, diem } khi CHẮC là mẫu của shop, ngược lại null.
 * Không bao giờ ném lỗi (lỗi = không nhận ra → bot không đoán).
 */
async function match(buf, refs) {
  try {
    const img = await decode(buf);
    if (!img || img.width < 64 || img.height < 64) return null;
    const list = refs || await getIndex();
    if (!list.length) return null;
    // thô (24px) cho cả kho → 10 ảnh giống nhất so mịn (48px)
    const rough = list.map((r) => [r, score(r.g24, img)]).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const best = new Map(); const top = new Map();
    for (const [r] of rough) {
      const sc = score(r.g48, img); const k = key(r.ten);
      if (!best.has(k) || sc > best.get(k)) { best.set(k, sc); top.set(k, r); }
    }
    const ranked = [...best.entries()].sort((a, b) => b[1] - a[1]);
    const [k1, s1] = ranked[0]; const s2 = ranked[1] ? ranked[1][1] : -1;
    const r = top.get(k1);
    const out = { ten: r.ten, ma: r.ma || '', productId: r.productId || null, url: r.url, diem: Number(s1.toFixed(3)), nhi: Number(s2.toFixed(3)) };
    return s1 >= SURE && s1 - s2 >= GAP ? out : { ...out, chac: false };
  } catch (err) {
    console.error('[nhận mẫu] lỗi so ảnh:', err.message);
    return null;
  }
}

/** Kết quả chắc chắn (hoặc null). */
async function nhanMau(buf) {
  const r = await match(buf);
  return r && r.chac !== false ? r : null;
}

module.exports = { nhanMau, match, buildIndex, refOf, gray, decode, getIndex, SURE, GAP };
