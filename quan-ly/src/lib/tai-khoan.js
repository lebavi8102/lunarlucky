/** Tài khoản đăng nhập. Ai làm được gì: xem quyen.js. */
const bcrypt = require('bcryptjs');
const db = require('../db');

const { VAI, PHU } = require('./quyen');

const chuan = (s) => String(s || '').normalize('NFC').trim().toLowerCase();
function loi({ ten, dangNhap, matKhau }) {
  if (ten !== undefined && !String(ten).trim()) return 'Ghi tên người dùng.';
  if (dangNhap !== undefined && !/^[a-z0-9._@-]{3,60}$/.test(chuan(dangNhap))) return 'Tên đăng nhập từ 3 ký tự, chỉ gồm chữ không dấu, số, dấu chấm, gạch.';
  if (String(matKhau || '').length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (Buffer.byteLength(String(matKhau)) > 72) return 'Mật khẩu dài quá.';
  return null;
}
async function tao({ ten, dangNhap, matKhau, vai = 'nha', xemVon = false }) {
  const e = loi({ ten: ten || '', dangNhap: dangNhap || '', matKhau });
  if (e) return { error: e };
  if (!VAI[vai]) return { error: 'Chọn vai trò.' };
  const row = { vai, xem_von: vai === 'chu' || (vai !== 'nvkho' && !!xemVon), ten: String(ten).normalize('NFC').trim().slice(0, 80), dang_nhap: chuan(dangNhap), password_hash: await bcrypt.hash(matKhau, 11) };
  if (await db('users').where({ dang_nhap: row.dang_nhap }).first('id')) return { error: `Đã có tên đăng nhập ${row.dang_nhap}.` };
  const [id] = await db('users').insert(row);
  return { user: await db('users').where({ id }).first() };
}
const HASH_GIA = bcrypt.hashSync('khong-ai-dung', 11);
async function kiemTra(dangNhap, matKhau) {
  const u = await db('users').where({ dang_nhap: chuan(dangNhap) }).first();
  // Tên sai vẫn so mật khẩu để không lộ tên nào có thật
  const dung = await bcrypt.compare(String(matKhau || ''), u ? u.password_hash : HASH_GIA);
  return u && dung ? u : null;
}
async function doiMatKhau(u, cu, moi) {
  if (!(await kiemTra(u.dang_nhap, cu))) return { error: 'Mật khẩu hiện tại chưa đúng.' };
  const e = loi({ matKhau: moi });
  if (e) return { error: e };
  const phien = u.phien + 1;
  await db('users').where({ id: u.id }).update({ password_hash: await bcrypt.hash(moi, 11), phien });
  return { phien };
}
/** Đổi quyền người khác. Tài khoản chủ giữ nguyên, để luôn còn người vào được Cài đặt. */
async function doiQuyen(id, vai, xemVon) {
  const u = await db('users').where({ id }).first();
  if (!u) return { error: 'Không tìm thấy tài khoản.' };
  if (u.vai === 'chu') return { error: 'Không đổi quyền tài khoản chủ được.' };
  if (!PHU.includes(vai)) return { error: 'Chọn vai trò.' };
  await db('users').where({ id }).update({ vai, xem_von: vai !== 'nvkho' && !!xemVon });
  return { ten: u.ten };
}
const coTen = (dangNhap) => db('users').where({ dang_nhap: chuan(dangNhap) }).first('ten');
module.exports = { coTen, doiQuyen, tao, kiemTra, doiMatKhau };
