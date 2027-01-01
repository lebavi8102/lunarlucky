/** Các máy đang đăng nhập: tên máy đoán theo trình duyệt, lần dùng gần nhất. Chủ bấm Đăng xuất là máy đó phải gõ lại mật khẩu. */
const crypto = require('crypto');
const db = require('../db');

const ma = (sid) => crypto.createHash('sha256').update(String(sid)).digest('hex').slice(0, 24); // ra trang chỉ dùng mã này, không bao giờ in mã phiên
function ten(ua) {
  const s = String(ua || ''); const may = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? (/Android[^;)]*;\s*([^;)]{2,30}?)(?:\s+Build|[;)])/.exec(s)?.[1].replace(/^K$/, '') || 'Điện thoại Android') : /Windows/.test(s) ? 'Máy tính Windows' : /Macintosh|Mac OS X/.test(s) ? 'Máy Mac' : /Linux|CrOS/.test(s) ? 'Máy tính Linux' : 'Máy lạ';
  const web = /Zalo/i.test(s) ? 'Zalo' : /FBAN|FBAV/.test(s) ? 'Facebook' : /coc_coc/i.test(s) ? 'Cốc Cốc' : /Edg/.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : '';
  return [may, web].filter(Boolean).join(', ').slice(0, 80);
}
const NGHI = 10 * 60000; const thay = new Map();
/** Ghi máy này vừa dùng, nhiều nhất 10 phút một lần, không bắt trang chờ. */
function cham(req) {
  const t = Date.now(); const sid = req.sessionID; if (t - (thay.get(sid) || 0) < NGHI) return; if (thay.size > 5000) thay.clear(); thay.set(sid, t);
  db('sessions').where({ sid }).update({ user_id: req.user.id, may_ten: ten(req.get('user-agent')), thay_luc: t }).catch((e) => { thay.delete(sid); console.error('[máy]', e.code || e.message); });
}
/** [{ ma, nguoi, vai, may, luc, day }] máy này đứng đầu, rồi máy vừa dùng. Phiên đã mất hiệu lực (đổi mật khẩu) thì bỏ. */
async function danhSach(sid) {
  const rows = await db('sessions as s').join('users as u', 'u.id', 's.user_id').where('s.expired', '>', Date.now()).select('s.sid', 's.sess', 's.may_ten', 's.thay_luc', 'u.ten', 'u.vai', 'u.phien');
  return rows.filter((r) => { try { return JSON.parse(r.sess).phien === r.phien; } catch { return false; } }).map((r) => ({ ma: ma(r.sid), nguoi: r.ten, vai: r.vai, may: r.may_ten || 'Máy lạ', luc: Number(r.thay_luc), day: r.sid === sid })).sort((a, b) => b.day - a.day || b.luc - a.luc);
}
async function dangXuat(m, sid) {
  const r = (await db('sessions as s').join('users as u', 'u.id', 's.user_id').select('s.sid', 's.sess', 's.may_ten', 'u.ten')).find((x) => ma(x.sid) === m); if (!r) return { error: 'Máy này đã đăng xuất rồi.' }; if (r.sid === sid) return { error: 'Đây là máy đang dùng. Bấm Đăng xuất ở góc trên.' };
  let khoa = null; try { khoa = JSON.parse(r.sess).may; } catch { /* phiên hỏng thì xóa luôn */ } await require('./thong-bao').boMay(khoa); await db('sessions').where({ sid: r.sid }).del(); thay.delete(r.sid); return { nguoi: r.ten, may: r.may_ten };
}
module.exports = { ten, cham, danhSach, dangXuat };
