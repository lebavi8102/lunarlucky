/**
 * Ảnh thu nhỏ cho thẻ sản phẩm: ảnh gốc 1080–1600px (~250–700KB) nhưng trên điện thoại ô ảnh chỉ ~210px.
 * /media/:id?w=480 → JPEG rộng 480px (~40KB); ?w=1080 cho ảnh lớn trang chi tiết trên màn hình thường.
 * Dùng lại bộ WASM @jsquash của chuan-hoa-anh (Render không có sharp).
 * Lỗi bất kỳ → trả null, nơi gọi gửi ảnh gốc (không bao giờ làm hỏng ảnh trên web).
 */
const { init, decodePng } = require('./chuan-hoa-anh');
const db = require('../db');

const WIDTHS = [360, 480, 720, 1080];
const CHAT_LUONG = 88;     // 17/12/2026: 78 → 88, chủ shop thấy ảnh web mờ
const CHAT_LUONG_LON = 90; // bản 1080 hiện to trên trang chi tiết → nén nhẹ tay
// WebP: giữ nét chi tiết nhỏ (chữ trên nhãn chai, hoa văn hộp) thay vì làm mịn mặc định
const WEBP_NET = { method: 6, use_sharp_yuv: 1, filter_strength: 20 };

const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
const isPng = (b) => b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG';
const isWebp = (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';

// Bộ mã WebP (nhẹ hơn JPEG ~25–35%), nạp khi có người xin ảnh ?f=webp lần đầu
let webpReady = null;
function webpEncoder() {
  if (!webpReady) {
    webpReady = (async () => {
      // Gọi thẳng bộ mã (không qua encode.js để khỏi phụ thuộc gói dò SIMD)
      const [codec, { initEmscriptenModule }, { defaultOptions }] = await Promise.all([
        import('@jsquash/webp/codec/enc/webp_enc.js'), import('@jsquash/webp/utils.js'), import('@jsquash/webp/meta.js'),
      ]);
      const wasmModule = await WebAssembly.compile(require('fs').readFileSync(require.resolve('@jsquash/webp/codec/enc/webp_enc.wasm')));
      const m = await initEmscriptenModule(codec.default, wasmModule);
      return (img, opts) => {
        const out = m.encode(img.data, img.width, img.height, { ...defaultOptions, ...opts });
        if (!out) throw new Error('Không nén được WebP');
        return out;
      };
    })().catch((err) => { webpReady = null; throw err; });
  }
  return webpReady;
}

// Bộ nhớ đệm ảnh nhỏ (tối đa ~24MB), khóa "id:w:định dạng"
const cache = new Map();
let bytes = 0;
const MAX = 24 * 1024 * 1024;
const pending = new Map(); // cùng ảnh nhiều người xem một lúc → chỉ thu nhỏ 1 lần

/** Chiều rộng hợp lệ gần nhất (chặn người lạ bắt server thu nhỏ mọi kích thước) */
function pickWidth(w) {
  const n = Number(w);
  if (!Number.isFinite(n) || n <= 0) return null;
  return WIDTHS.find((x) => x >= n) || WIDTHS[WIDTHS.length - 1];
}

async function make(buf, w, webp) {
  if (!isJpeg(buf) && !isWebp(buf) && !isPng(buf)) return null;
  const { decJpeg, decWebp, encode, resize } = await init();
  let img = isJpeg(buf) ? await decJpeg(buf) : isWebp(buf) ? await decWebp(buf) : decodePng(buf);
  const shrink = Boolean(w) && img.width > w * 1.15; // ảnh đã nhỏ sẵn / chỉ to hơn chút (1086 so với 1080) → không thu nhỏ
  if (!shrink && (!webp || isWebp(buf))) return null; // không có gì để làm → dùng ảnh gốc
  // Nền trong suốt (PNG/WebP) → trắng, vì JPEG không có lớp trong suốt
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a < 255) {
      d[i - 3] = (d[i - 3] * a + 255 * (255 - a)) / 255;
      d[i - 2] = (d[i - 2] * a + 255 * (255 - a)) / 255;
      d[i - 1] = (d[i - 1] * a + 255 * (255 - a)) / 255;
      d[i] = 255;
    }
  }
  if (shrink) img = await resize(img, { width: w, height: Math.round((img.height * w) / img.width) });
  const quality = img.width >= 1080 ? CHAT_LUONG_LON : CHAT_LUONG;
  if (webp) {
    const out = Buffer.from((await webpEncoder())(img, { ...WEBP_NET, quality }));
    return !shrink && out.length >= buf.length ? null : out;
  }
  return Buffer.from(await encode(img, { quality }));
}

/** @returns {Promise<Buffer|null>} JPEG (hoặc WebP khi webp=true) đã xử lý, hoặc null (dùng ảnh gốc) */
async function thumb(id, buf, width, webp = false) {
  const w = pickWidth(width);
  if (!w && !webp) return null;
  const key = `${id}:${w || 'goc'}:${webp ? 'webp' : 'jpg'}`;
  if (cache.has(key)) {
    const v = cache.get(key);
    cache.delete(key);
    cache.set(key, v);
    return v;
  }
  if (!pending.has(key)) {
    pending.set(key, layHoacLam(id, buf, w, webp)
      .catch((err) => { console.error('[thumb] không thu nhỏ được ảnh', id, err.message); return null; })
      .then((out) => {
        pending.delete(key);
        if (out) remember(key, out);
        return out;
      }));
  }
  return pending.get(key);
}

function remember(key, out) {
  cache.set(key, out);
  bytes += out.length;
  while (bytes > MAX && cache.size) {
    const [k, v] = cache.entries().next().value;
    cache.delete(k);
    bytes -= v.length;
  }
}

/** Ảnh nhỏ đã lưu trong database (làm 1 lần, dùng mãi qua các lần deploy); chưa có thì làm rồi lưu. */
async function layHoacLam(id, buf, w, webp) {
  const k = `${w || 'goc'}:${webp ? 'webp' : 'jpg'}`;
  const row = await db('media_thumbs').where({ media_id: id, k }).first('data').catch(() => null);
  if (row) { const d = Buffer.from(row.data); return d.length ? d : null; }
  const out = await make(buf, w, webp);
  await db('media_thumbs').insert({ media_id: id, k, data: out || Buffer.alloc(0) }).catch(() => {}); // trùng khóa (2 máy làm cùng lúc) → bỏ qua
  return out;
}

/**
 * Sau khi khởi động: làm sẵn ảnh WebP các cỡ web dùng cho mọi giỏ đang bán (ảnh đã có trong database thì bỏ qua),
 * mỗi ảnh nghỉ một chút để không làm chậm khách đang xem.
 */
async function warm({ nghi = 1500 } = {}) {
  const ids = new Set();
  for (const p of await db('products').where({ is_active: true }).select('image_id', 'gallery')) {
    if (p.image_id) ids.add(Number(p.image_id));
    try { for (const g of JSON.parse(p.gallery || '[]')) if (Number(g)) ids.add(Number(g)); } catch { /* bỏ qua */ }
  }
  const coSan = new Set((await db('media_thumbs').whereIn('media_id', [...ids]).select('media_id', 'k')).map((r) => `${r.media_id}:${r.k}`));
  let lam = 0;
  for (const id of ids) {
    const thieu = WIDTHS.filter((w) => !coSan.has(`${id}:${w}:webp`));
    if (!thieu.length) continue;
    const m = await db('media').where({ id }).first('mime', 'data');
    if (!m || !/^image\/(jpeg|webp|png)$/.test(m.mime)) continue;
    const buf = Buffer.from(m.data);
    for (const w of thieu) {
      await thumb(id, buf, w, true);
      lam++;
      await new Promise((r) => setTimeout(r, nghi));
    }
  }
  return { anh: ids.size, lam };
}

module.exports = { thumb, pickWidth, warm, WIDTHS };
