/** Bản sao toàn bộ số liệu để chuyển sang máy khác (máy này → trên mạng, SQLite ↔ MySQL). Không kèm khóa bí mật, phiên đăng nhập và máy nhận thông báo (may_nhan). */
const zlib = require('zlib');
const db = require('../db');

const LOAI = 'lunar-quan-ly';
// Thứ tự ghi vào: bảng cha trước, bảng con sau
const BANG = ['users', 'settings', 'media', 'nha_cung_cap', 'khach_hang', 'products', 'orders', 'order_items', 'phieu_nhap', 'hoa_don_vat', 'thu_vat', 'phieu_dong', 'phieu_kiem', 'kho_so', 'thu_tien', 'tra_hang', 'tra_hang_dong', 'expenses', 'cong_thuc', 'cong_thuc_don', 'bao_gia', 'giao_dot', 'giao_dot_dong', 'thong_bao', 'da_nhac'];
const SO_SACH = ['orders', 'kho_so', 'thu_tien', 'expenses', 'phieu_kiem', 'bao_gia', 'nha_cung_cap', 'khach_hang', 'cong_thuc', 'hoa_don_vat', 'thu_vat'];
const CHI_NOI_COT = ['20261225_012_mau_hang.js']; // nâng cấp không thêm bảng hay cột: bản sao làm từ trước đó vẫn nạp được
const phienBan = async (q = db) => (await q('knex_migrations').orderBy('id').pluck('name')).join();
const laLuc = (kieu) => /timestamp|datetime/i.test(kieu);
// SQLite lưu giờ khi thì số, khi thì chữ giờ quốc tế; bản sao luôn ghi bằng số mili giây
const raMs = (v) => (v == null ? null : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : /^\d+$/.test(v) ? Number(v) : Date.parse(`${String(v).replace(' ', 'T')}Z`));

async function duLieu(q = db) {
  const bang = {};
  for (const t of BANG) {
    const cot = await q(t).columnInfo(); const rows = await q(t).orderBy(cot.id ? 'id' : t === 'settings' ? 'key' : Object.keys(cot)[0]);
    bang[t] = rows.filter((r) => t !== 'settings' || !r.key.startsWith('mat_')).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Buffer.isBuffer(v) ? { b64: v.toString('base64') } : laLuc(cot[k].type) ? raMs(v) : typeof v === 'boolean' ? Number(v) : v])));
  }
  return { loai: LOAI, ban: await phienBan(q), luc: Date.now(), bang };
}
const tao = async () => zlib.gzipSync(JSON.stringify(await db.transaction((trx) => duLieu(trx))));

/** Chưa có đơn, kho, thu chi nào thì mới được nạp, để không bao giờ đè lên sổ sách đang dùng. */
async function conTrong(q = db) { for (const t of SO_SACH) if (await q(t).first('id')) return false; return true; }

async function nap(file) {
  let d; try { d = JSON.parse(zlib.gunzipSync(file, { maxOutputLength: 80 * 1024 * 1024 })); } catch { return { error: 'File này không phải bản sao số liệu.' }; }
  if (d?.loai !== LOAI || !BANG.every((t) => Array.isArray(d.bang?.[t]))) return { error: 'File này không phải bản sao số liệu.' };
  const ban = await phienBan(); if (d.ban !== ban && d.ban !== ban.split(',').filter((x) => !CHI_NOI_COT.includes(x)).join()) return { error: 'Bản sao và phần mềm khác phiên bản. Cập nhật hai bên cho giống nhau rồi làm lại.' };
  if (!d.bang.users.some((u) => u.vai === 'chu')) return { error: 'Bản sao không có tài khoản chủ.' };
  const cot = {}; for (const t of BANG) cot[t] = await db(t).columnInfo();
  return db.transaction(async (trx) => {
    if (!(await conTrong(trx))) return { error: 'Ở đây đã có số liệu nên không nạp đè lên.' };
    for (const t of [...BANG].reverse()) await (t === 'settings' ? trx(t).whereIn('key', (await trx(t).pluck('key')).filter((k) => !k.startsWith('mat_'))) : trx(t)).del();
    for (const t of BANG) {
      const rows = d.bang[t].map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => { if (!cot[t][k]) throw new Error(`Cột lạ ${t}.${k}`); return [k, v && v.b64 != null ? Buffer.from(v.b64, 'base64') : v != null && laLuc(cot[t][k].type) ? new Date(v) : v]; })));
      if (t === 'media') for (const r of rows) await trx(t).insert(r); // ảnh nặng, ghi từng cái
      else for (let i = 0; i < rows.length; i += 50) await trx(t).insert(rows.slice(i, i + 50));
    }
    await trx('may_nhan').del(); await trx('sessions').del(); // mọi người đăng nhập lại bằng tài khoản trong bản sao
    return { don: d.bang.orders.length, hang: d.bang.products.length };
  });
}
module.exports = { BANG, duLieu, tao, conTrong, nap };
