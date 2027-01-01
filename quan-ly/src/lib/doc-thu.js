/**
 * Đọc hộp thư Gmail nhận hóa đơn qua IMAP. Chỉ ĐỌC: mở hộp thư bằng EXAMINE, lấy thư bằng BODY.PEEK nên thư vẫn là chưa đọc, không xóa hay sửa gì.
 * Chỉ tu-sao-luu.js ghi thêm thư (APPEND) vào nhãn riêng của nó, khi chủ đã bật tự sao lưu.
 * Mật khẩu ứng dụng nằm ở settings mat_gmail: không hiện lên trang, không có trong file sao lưu.
 */
const crypto = require('crypto'); const net = require('net'); const tls = require('tls');
const db = require('../db'); const config = require('../config'); const settings = require('./settings');
const { docThu } = require('./doc-mime'); const { docFile } = require('./doc-hoa-don'); const hd = require('./hoa-don-vat');

const KHOA = 'mat_gmail'; const CHU_KY = 5 * 60000; const LUI = 60; const MOI_LAN = 100; const THU_LON = 25 * 1024 * 1024;
const LOI = {
  dn: 'Gmail không nhận địa chỉ hoặc mật khẩu ứng dụng. Tạo mật khẩu ứng dụng mới rồi dán lại trong Cài đặt.',
  mang: 'Chưa kết nối được Gmail, phần mềm sẽ tự thử lại.',
};
const loi = (ma, chu) => Object.assign(new Error(chu || LOI[ma]), { ma });

/** Kết nối IMAP tối thiểu: gửi từng lệnh, chờ trả lời. Trả về các dòng, phần dữ liệu thô nằm riêng trong Buffer. */
async function moImap() {
  const u = new URL(config.imapUrl); const host = u.hostname; const port = Number(u.port) || 993; const may = u.protocol === 'imap:';
  if (may && host !== '127.0.0.1') throw new Error('Kết nối không mã hóa chỉ dùng để thử trên máy này.');
  const s = may ? net.connect({ host, port }) : tls.connect({ host, port, servername: host });
  let kho = []; let dai = 0; let hong = null; let goi = null; const thuc = () => { if (goi) { const g = goi; goi = null; g(); } };
  s.setTimeout(30000, () => s.destroy(loi('mang'))); s.on('data', (b) => { kho.push(b); dai += b.length; thuc(); });
  s.on('error', () => { hong ||= loi('mang'); thuc(); }); s.on('close', () => { hong ||= loi('mang'); thuc(); });
  const cho = () => new Promise((z) => { goi = z; if (hong) thuc(); });
  const lay = async (n) => { while (dai < n) { if (hong) throw hong; await cho(); } const b = Buffer.concat(kho); kho = [b.subarray(n)]; dai = b.length - n; return b.subarray(0, n); };
  const dong = async () => { for (;;) { const b = kho.length === 1 ? kho[0] : Buffer.concat(kho); kho = [b]; const i = b.indexOf('\r\n'); if (i >= 0) return (await lay(i + 2)).subarray(0, i).toString('latin1'); if (b.length > 1e6) throw loi('mang'); if (hong) throw hong; await cho(); } };
  const phan = async () => { let chu = ''; const tho = []; for (;;) { const d = await dong(); chu += d; const m = /\{(\d+)\}$/.exec(d); if (!m) return { chu, tho }; if (Number(m[1]) > THU_LON) throw loi('mang'); tho.push(await lay(Number(m[1]))); } };
  let so = 0;
  /** kem: dữ liệu thô gửi kèm lệnh, chờ máy chủ báo sẵn sàng mới gửi. */
  const lenh = async (l, kem) => {
    const ma = `A${++so}`; s.write(`${ma} ${l}${kem ? ` {${kem.length}}` : ''}\r\n`); const ra = [];
    for (;;) { const p = await phan(); if (kem && p.chu.startsWith('+')) { s.write(kem); s.write('\r\n'); kem = null; continue; } if (p.chu.startsWith(`${ma} `)) { if (!/^\S+ OK/i.test(p.chu)) throw Object.assign(new Error('Gmail từ chối lệnh.'), { ma: 'no', tra: p.chu.slice(0, 300) }); return ra; } ra.push(p); if (ra.length > 20000) throw loi('mang'); }
  };
  try { if (!/^\* OK/i.test((await phan()).chu)) throw loi('mang'); } catch (e) { s.destroy(); throw e; }
  return { lenh, dong: async () => { try { await lenh('LOGOUT'); } catch { /* đằng nào cũng đóng */ } s.destroy(); } };
}
const boc = (x) => `"${String(x).replace(/[\r\n\0]/g, '').replace(/(["\\])/g, '\\$1')}"`;
async function vao(email, mk) {
  const k = await moImap();
  try { await k.lenh(`LOGIN ${boc(email)} ${boc(mk)}`); return k; } catch (e) { await k.dong(); throw e.ma === 'no' ? loi(/UNAVAILABLE|INUSE|LIMIT|too many/i.test(e.tra) ? 'mang' : 'dn') : e; }
}

/** Vào hộp thư đang nối bằng mật khẩu đã lưu, cho việc tự sao lưu. null = chưa nối. */
async function vaoHop() { const email = (await settings.all()).vat_gmail; const mk = await settings.mat(KHOA); return email && mk ? vao(email, mk) : null; }

const khongDau = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
/** Các số có trong thư (bỏ dấu chấm, phẩy, số 0 đầu) để biết thư nói về hóa đơn nào. */
const cacSo = (s) => [...new Set((s.match(/\d[\d.,-]*/g) || []).map((x) => x.replace(/\D/g, '').replace(/^0+(?=\d{1,8}$)/, '')).filter((x) => x.length && x.length < 16))].slice(0, 150);
/** Nơi hay nhắc chữ hóa đơn mà không gửi hóa đơn mua hàng: quảng cáo Meta, thông báo của cơ quan thuế. */
const KHONG_GUI = /@([\w-]+\.)*(facebook\.com|facebookmail\.com|meta\.com|instagram\.com|gdt\.gov\.vn)$/i;
/** Thư báo có hóa đơn: tiêu đề nói về hóa đơn, hoặc trong thư có số hóa đơn hay mã tra cứu. Thư chào hàng chỉ nhắc chữ hóa đơn thì bỏ. */
const nhacHd = (tieuDe, chu) => /hoa\s?don|e-?invoice|hddt/.test(khongDau(tieuDe)) || /ma (so )?(tra cuu|nhan hoa don|bi mat)[^\n]{0,40}[:\s]\s*[a-z0-9_-]*\d|(hoa don[^\n\d]{0,40} so|so (hoa don|hd)|invoice no)\W{0,5}\d/.test(khongDau(chu.slice(0, 5000)));
/** 1 lá thư → lưu hóa đơn kèm theo; không có file mà nói về hóa đơn thì ghi thành việc cần làm. Trả về số hóa đơn mới. */
async function xuLy(tho, khoaThu, rac) {
  const t = docThu(tho); const ds = [];
  for (const f of t.file) { if (!/\.(xml|zip)$/i.test(f.ten) && !/(xml|zip)/.test(f.kieu)) continue; try { ds.push(...docFile(f.buf)); } catch (e) { if (!e.nguoiDung) throw e; /* file kèm không phải hóa đơn */ } }
  if (ds.length) return (await hd.them(ds, { nguon: 'gmail' })).moi;
  const chu = `${t.tieuDe} ${t.chu}`; const coPdf = t.file.some((f) => /\.pdf$/i.test(f.ten) || /pdf/.test(f.kieu));
  if (rac || KHONG_GUI.test(String(t.tuMail || '').trim()) || !(t.link || coPdf) || !nhacHd(t.tieuDe || '', t.chu)) return 0;
  const khoa = crypto.createHash('sha256').update(t.maThu || khoaThu).digest('hex'); if (await db('thu_vat').where({ khoa }).first('id')) return 0;
  const so = cacSo(chu); const co = new Set(so); if (await daCo(co)) return 0;
  const ncc = await db('nha_cung_cap').select('id', 'ten', 'mst'); const n = ncc.find((x) => x.mst && co.has(x.mst.replace(/\D/g, '').replace(/^0+(?=\d{1,8}$)/, ''))) || ncc.find((x) => hd.cungTen(x.ten, t.tuTen));
  await db('thu_vat').insert({ khoa, ma_thu: t.maThu || null, tu_ten: t.tuTen || null, tu_mail: t.tuMail || null, tieu_de: t.tieuDe || null, luc: t.luc, ncc_id: n?.id || null, so_trong_thu: JSON.stringify(so) });
  return 0;
}
const chuaDoc = (k) => db('thu_vat').insert({ khoa: crypto.createHash('sha256').update(k).digest('hex'), so_trong_thu: '[]' }).onConflict('khoa').ignore();
/** Hóa đơn thư này nói tới đã có file rồi thì thôi. */
const daCo = async (co) => (await db('hoa_don_vat').select('so', 'mst_ban', 'tong')).some((h) => co.has(h.so.replace(/^0+/, '')) && (co.has(h.mst_ban.replace(/\D/g, '')) || co.has(String(h.tong))));

const NGAY = () => { const d = new Date(Date.now() - LUI * 86400000); return `${d.getUTCDate()}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}-${d.getUTCFullYear()}`; };
let dang = null;
/** Đọc thư mới. Đang đọc thì chờ chung lần đó. → { moi } hoặc { error } */
function doc() { if (!dang) dang = lam().finally(() => { dang = null; }); return dang; }
async function lam() {
  const email = (await settings.all()).vat_gmail; const mk = await settings.mat(KHOA); if (!email || !mk) return { error: 'Chưa nối Gmail nhận hóa đơn.' };
  let k = null; let moi = 0;
  try {
    k = await vao(email, mk); let moc = {}; try { moc = JSON.parse((await settings.all()).vat_moc) || {}; } catch { /* lần đầu */ }
    // Đọc cả hộp Thư rác: hóa đơn hay bị đẩy vào đó. Trong rác chỉ nhận file hóa đơn, không tạo việc từ thư có link.
    const rac = (await k.lenh('LIST "" "*"')).map((x) => /^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i.exec(x.chu)).find((m) => m && /\\Junk/i.test(m[1]))?.[2].replace(/^"([\s\S]*)"$/, '$1').replace(/\\(.)/g, '$1');
    for (const [hop, ten] of [['INBOX', 'INBOX'], ...(rac ? [['rac', rac]] : [])]) {
      const mo = (await k.lenh(`EXAMINE ${boc(ten)}`)).map((x) => x.chu).join('\n'); const ma = (/UIDVALIDITY (\d+)/i.exec(mo) || [])[1] || '0';
      const cu = moc[hop]?.ma === ma ? moc[hop].uid : 0;
      const uid = (await k.lenh(cu ? `UID SEARCH UID ${cu + 1}:*` : `UID SEARCH SINCE ${NGAY()}`)).flatMap((x) => (/^\* SEARCH/i.test(x.chu) ? x.chu.match(/\d+/g) || [] : [])).map(Number).filter((n) => n > cu).sort((a, b) => a - b).slice(0, MOI_LAN);
      for (const n of uid) {
        const lon = Number((/RFC822\.SIZE (\d+)/i.exec((await k.lenh(`UID FETCH ${n} (UID RFC822.SIZE)`)).map((x) => x.chu).join(' ')) || [])[1]) || 0;
        const tho = lon && lon < THU_LON ? (await k.lenh(`UID FETCH ${n} (UID BODY.PEEK[])`)).flatMap((x) => x.tho)[0] : null; const khoa = `${email}|${hop}|${ma}|${n}`;
        if (tho) try { moi += await xuLy(tho, khoa, hop === 'rac'); } catch (e) { console.error('[gmail] thư', n, e.code || e.name); await chuaDoc(khoa); /* thư lỗi không chặn các thư sau */ }
        else if (lon) await chuaDoc(khoa);
        moc[hop] = { ma, uid: n }; await settings.save({ vat_moc: JSON.stringify(moc) });
      }
      if (!moc[hop] || moc[hop].ma !== ma) { moc[hop] = { ma, uid: 0 }; await settings.save({ vat_moc: JSON.stringify(moc) }); }
    }
    await settings.save({ vat_lan_cuoi: Date.now(), vat_loi: '', vat_dung: 0 }); return { moi };
  } catch (e) {
    const ma = e.ma === 'dn' ? 'dn' : 'mang'; if (!e.ma) console.error('[gmail]', e.code || e.name, e.message);
    await settings.save({ vat_loi: LOI[ma], ...(ma === 'dn' ? { vat_dung: 1 } : {}) }); return { error: LOI[ma] };
  } finally { if (k) await k.dong(); }
}

/** Lưu địa chỉ + mật khẩu ứng dụng sau khi đăng nhập thử được. */
async function noi(email, mk) {
  const e = String(email || '').trim().toLowerCase(); const m = String(mk || '').replace(/\s/g, '');
  if (!/^[^\s@"\\]+@[^\s@"\\]+\.[^\s@"\\]+$/.test(e) || e.length > 200) return { error: 'Địa chỉ Gmail không đúng.' };
  if (!/^[a-zA-Z]{16}$/.test(m)) return { error: 'Mật khẩu ứng dụng gồm 16 chữ cái, không phải mật khẩu Gmail thường.' };
  try { await (await vao(e, m)).dong(); } catch (x) { return { error: x.ma === 'dn' ? 'Gmail không nhận địa chỉ hoặc mật khẩu ứng dụng này. Kiểm tra lại rồi dán lần nữa.' : 'Chưa kết nối được Gmail, thử lại sau ít phút.' }; }
  if (dang) await dang; const cu = (await settings.all()).vat_gmail; await settings.luuMat(KHOA, m); await settings.save({ vat_gmail: e, vat_loi: '', vat_dung: 0, ...(cu === e ? {} : { vat_moc: '', vat_lan_cuoi: 0 }) });
  return doc();
}
async function ngat() { await settings.luuMat(KHOA, null); await settings.save({ vat_loi: '', vat_dung: 0 }); }
const daNoi = async () => !!(await settings.mat(KHOA));

function batDau() {
  const chay = async () => { try { if ((await settings.all()).vat_dung !== '1' && await daNoi()) await doc(); } catch (e) { console.error('[gmail]', e.message); } };
  setTimeout(chay, 8000).unref(); setInterval(chay, CHU_KY).unref();
}
module.exports = { doc, noi, ngat, daNoi, vaoHop, batDau, xuLy };
