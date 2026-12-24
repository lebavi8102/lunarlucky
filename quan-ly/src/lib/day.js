/** Gửi thông báo đẩy lên điện thoại (Web Push: RFC 8291 mã hóa nội dung, RFC 8292 ký người gửi). Apple, Google chỉ chuyển gói đã mã hóa, không đọc được nội dung. */
const crypto = require('crypto');
const db = require('../db');
const settings = require('./settings');

const KHOA = 'mat_day'; const b64 = (b) => Buffer.from(b).toString('base64url'); const doc = (s) => Buffer.from(String(s), 'base64url');
const NOI = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/; // chỉ gửi tới máy chủ thông báo của hãng
const goiLa = `https://${String(process.env.QUAN_LY_HOST || 'lunarlucky.vn').trim().toLowerCase()}`;

/** Khóa ký của phần mềm: tạo một lần, để trong cài đặt bí mật. Hai người bấm cùng lúc thì dùng khóa ghi trước. */
let nho = null;
async function khoa() {
  let chu = await settings.mat(KHOA);
  if (!chu) { const k = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' }); await db('settings').insert({ key: KHOA, value: JSON.stringify(k) }).onConflict('key').ignore(); chu = await settings.mat(KHOA); }
  if (nho?.chu !== chu) { const jwk = JSON.parse(chu); nho = { chu, rieng: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), chung: b64(Buffer.concat([Buffer.from([4]), doc(jwk.x), doc(jwk.y)])) }; }
  return nho;
}
function ky(aud, k) {
  const than = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: goiLa }))}`;
  return `${than}.${b64(crypto.sign('sha256', Buffer.from(than), { key: k.rieng, dsaEncoding: 'ieee-p1363' }))}`;
}
/** Khóa sai thì ném lỗi. co: chỉ dùng khi thử với số mẫu trong RFC. */
function maHoa(chu, p256dh, auth, co = {}) {
  const may = doc(p256dh); const e = crypto.createECDH('prime256v1'); if (co.rieng) e.setPrivateKey(doc(co.rieng)); else e.generateKeys();
  const ta = e.getPublicKey(); const muoi = co.muoi ? doc(co.muoi) : crypto.randomBytes(16); const hk = (ikm, salt, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));
  const goc = hk(e.computeSecret(may), doc(auth), Buffer.concat([Buffer.from('WebPush: info\0'), may, ta]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hk(goc, muoi, 'Content-Encoding: aes128gcm\0', 16), hk(goc, muoi, 'Content-Encoding: nonce\0', 12));
  const dau = Buffer.alloc(5); dau.writeUInt32BE(4096); dau[4] = 65;
  return Buffer.concat([muoi, dau, ta, c.update(Buffer.concat([Buffer.from(chu), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
/** Địa chỉ nhận do trình duyệt đưa. Hợp lệ thì trả { noi, p256dh, auth }. */
function soat(d) {
  try {
    const u = new URL(d.endpoint); const x = { noi: u.href, p256dh: String(d.keys.p256dh), auth: String(d.keys.auth) };
    if (u.protocol !== 'https:' || u.port || u.username || !NOI.test(u.hostname) || x.noi.length > 2000 || doc(x.p256dh).length !== 65 || doc(x.auth).length !== 16) return null;
    maHoa('', x.p256dh, x.auth); return x;
  } catch { return null; }
}
const mang = { goi: (u, o) => fetch(u, o) }; // bài thử thay chỗ này để không gọi ra ngoài
/** → 'ok' | 'mat' (máy đã tắt nhận) | 'loi' */
async function gui(m, tin) {
  try {
    const k = await khoa(); const u = new URL(m.noi);
    const r = await mang.goi(m.noi, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: maHoa(JSON.stringify(tin), m.p256dh, m.auth),
      headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${ky(u.origin, k)}, k=${k.chung}` } });
    if (r.ok) return 'ok'; if (r.status === 404 || r.status === 410) return 'mat';
    console.error('[thông báo]', u.hostname, r.status, (await r.text().catch(() => '')).slice(0, 200)); return 'loi';
  } catch (e) { console.error('[thông báo]', e.name, e.message); return 'loi'; }
}
module.exports = { khoa, maHoa, soat, gui, mang };
