/**
 * Bản sao toàn bộ số liệu để chuyển sang máy khác hoặc cất đi (SQLite ↔ MySQL). Không kèm khóa bí mật, phiên đăng nhập và máy nhận thông báo (may_nhan).
 * File là gzip của nhiều dòng JSON: dòng đầu nói file gì, mỗi dòng sau là một dòng sổ, dòng cuối ghi số dòng để biết file có bị cụt không. Ghi và đọc từng dòng nên nhiều ảnh mấy cũng không tốn bộ nhớ.
 * Ảnh có thể để ở file riêng (tự sao lưu mỗi đêm chỉ gửi ảnh mới). Bản sao kiểu cũ là một khối JSON, vẫn nạp được.
 */
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto'); const zlib = require('zlib');
const { pipeline, Readable } = require('stream');
const ghiXong = require('stream/promises').pipeline;
const db = require('../db');

const LOAI = 'lunar-quan-ly'; const LOAI_ANH = 'lunar-quan-ly-anh'; const DAI = 150 * 1024 * 1024; // một dòng dài nhất: cả bản sao kiểu cũ nằm trên một dòng
// Thứ tự ghi vào: bảng cha trước, bảng con sau
const BANG = ['users', 'settings', 'media', 'nha_cung_cap', 'khach_hang', 'products', 'orders', 'order_items', 'phieu_nhap', 'phieu_nhap_tam', 'hoa_don_vat', 'thu_vat', 'phieu_dong', 'phieu_kiem', 'kho_so', 'thu_tien', 'tra_hang', 'tra_hang_dong', 'expenses', 'cong_thuc', 'cong_thuc_don', 'bao_gia', 'giao_dot', 'giao_dot_dong', 'thong_bao', 'da_nhac', 'nhat_ky'];
const SO_SACH = ['orders', 'kho_so', 'thu_tien', 'expenses', 'phieu_kiem', 'bao_gia', 'nha_cung_cap', 'khach_hang', 'cong_thuc', 'hoa_don_vat', 'thu_vat', 'phieu_nhap_tam'];
const THEM_SAU = ['phieu_nhap_tam', 'nhat_ky']; // bảng có sau, bản sao làm từ trước chưa có thì coi như trống
const NAP_DUOC = ['20261225_012_mau_hang.js', '20261225_013_ma_mau.js', '20261225_014_chia_mau.js', '20261227_015_nhap_tam.js', '20261229_016_vat_ban_ra.js', '20270101_017_nhat_ky.js']; // nâng cấp nhỏ: bản sao làm từ trước đó vẫn nạp được, nạp xong thì chia màu lại
const phienBan = async (q = db) => (await q('knex_migrations').orderBy('id').pluck('name')).join();
const laLuc = (kieu) => /timestamp|datetime/i.test(kieu);
// SQLite lưu giờ khi thì số, khi thì chữ giờ quốc tế; bản sao luôn ghi bằng số mili giây
const raMs = (v) => (v == null ? null : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : /^\d+$/.test(v) ? Number(v) : Date.parse(`${String(v).replace(' ', 'T')}Z`));
const raDong = (r, cot) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Buffer.isBuffer(v) ? { b64: v.toString('base64') } : laLuc(cot[k].type) ? raMs(v) : typeof v === 'boolean' ? Number(v) : v]));
const vaoDong = (t, r, cot) => Object.fromEntries(Object.entries(r).map(([k, v]) => { if (!cot[k]) throw new Error(`Cột lạ ${t}.${k}`); return [k, v && v.b64 != null ? Buffer.from(v.b64, 'base64') : v != null && laLuc(cot[k].type) ? new Date(v) : v]; }));
/** Lỗi nói thẳng cho người dùng, không phải lỗi máy. */
const hong = (chu, them) => Object.assign(new Error(chu), { nguoiDung: true, ...them });
const KHONG_PHAI = 'File này không phải bản sao số liệu.'; const CUT = 'File bị thiếu một phần, có thể tải chưa xong. Chưa nạp gì.';

/** Lần lượt từng dòng sổ. Ảnh đọc từng cái một. */
async function* tungDong(q, t) {
  const cot = await q(t).columnInfo();
  if (t === 'media') { for (const id of await q(t).orderBy('id').pluck('id')) { const r = await q(t).where({ id }).first(); if (r) yield raDong(r, cot); } return; }
  for (const r of await q(t).orderBy(cot.id ? 'id' : t === 'settings' ? 'key' : Object.keys(cot)[0])) if (t !== 'settings' || !r.key.startsWith('mat_')) yield raDong(r, cot);
}
/** Mã và độ dài từng ảnh: đủ để biết ảnh ở nơi nạp có đúng là ảnh của bản sao này không. */
const dsAnh = async (q) => (await q('media').select('id', q.raw('length(data) as dai')).orderBy('id')).map((r) => [Number(r.id), Number(r.dai)]);
async function duLieu(q = db) { const bang = {}; for (const t of BANG) { bang[t] = []; for await (const r of tungDong(q, t)) bang[t].push(r); } return { loai: LOAI, ban: await phienBan(q), luc: Date.now(), bang }; }

async function* chuBanSao(q, anh) {
  const dem = {}; yield `${JSON.stringify({ loai: LOAI, kieu: 2, ban: await phienBan(q), luc: Date.now(), ...(anh ? {} : { anh: await dsAnh(q) }) })}\n`;
  for (const t of BANG) { dem[t] = 0; if (t === 'media' && !anh) continue; for await (const r of tungDong(q, t)) { dem[t]++; yield `${JSON.stringify([t, r])}\n`; } }
  yield `${JSON.stringify({ het: dem })}\n`;
}
async function* chuAnh(q, ids) {
  const cot = await q('media').columnInfo(); let n = 0; yield `${JSON.stringify({ loai: LOAI_ANH, kieu: 2, luc: Date.now() })}\n`;
  for (const id of ids) { const r = await q('media').where({ id }).first(); if (r) { n++; yield `${JSON.stringify(['media', raDong(r, cot)])}\n`; } }
  yield `${JSON.stringify({ het: { media: n } })}\n`;
}
const tam = () => path.join(os.tmpdir(), `ql-${crypto.randomBytes(8).toString('hex')}.qlsao`);
const boFile = (f) => fs.promises.rm(f, { force: true }).catch(() => {});
/** Ghi bản sao ra file tạm rồi trả đường dẫn; ai gọi thì xóa. anh: false = không kèm ảnh, chỉ ghi danh sách ảnh. */
async function raFile({ anh = true } = {}) {
  const f = tam(); try { await db.transaction((trx) => ghiXong(Readable.from(chuBanSao(trx, anh)), zlib.createGzip(), fs.createWriteStream(f))); return f; } catch (e) { await boFile(f); throw e; }
}
async function raFileAnh(ids) { const f = tam(); try { await ghiXong(Readable.from(chuAnh(db, ids)), zlib.createGzip({ level: 1 }), fs.createWriteStream(f)); return f; } catch (e) { await boFile(f); throw e; } }
async function tao() { const f = await raFile(); try { return await fs.promises.readFile(f); } finally { await boFile(f); } }

/** Đọc file ra từng dòng chữ. */
async function* dongChu(file) {
  const gz = zlib.createGunzip(); pipeline(Buffer.isBuffer(file) ? Readable.from([file]) : fs.createReadStream(file), gz, () => {});
  let kho = []; let dai = 0;
  try {
    for await (let b of gz) {
      for (let i = b.indexOf(10); i >= 0; i = b.indexOf(10)) { kho.push(b.subarray(0, i)); yield Buffer.concat(kho).toString(); kho = []; dai = 0; b = b.subarray(i + 1); }
      if (b.length) { kho.push(b); dai += b.length; } if (dai > DAI) throw hong(KHONG_PHAI);
    }
  } catch (e) { throw e.nguoiDung ? e : hong(e.code === 'Z_BUF_ERROR' ? CUT : KHONG_PHAI); } finally { gz.destroy(); }
  if (kho.length) yield Buffer.concat(kho).toString();
}
const doc = (chu) => { try { return JSON.parse(chu); } catch { throw hong(KHONG_PHAI); } };
/** → { dau, dong }: dau = dòng đầu, dong = lần lượt [bảng, dòng sổ]. File cụt hoặc lạ thì báo lỗi giữa chừng, người gọi phải nằm trong transaction. */
async function mo(file) {
  const ds = dongChu(file); const d = doc((await ds.next()).value ?? '');
  if (d?.loai === LOAI && d.bang) { // bản sao kiểu cũ
    for (const t of THEM_SAU) if (d.bang[t] === undefined) d.bang[t] = []; if (!BANG.every((t) => Array.isArray(d.bang[t]))) throw hong(KHONG_PHAI);
    return { dau: d, dong: (async function* () { for (const t of BANG) for (const r of d.bang[t]) yield [t, r]; }()) };
  }
  if (![LOAI, LOAI_ANH].includes(d?.loai) || d.kieu !== 2) throw hong(KHONG_PHAI); const duoc = d.loai === LOAI ? BANG : ['media'];
  return { dau: d, dong: (async function* () {
    const dem = Object.fromEntries(duoc.map((t) => [t, 0]));
    for await (const chu of ds) {
      const x = doc(chu); if (x?.het) { if (duoc.some((t) => x.het[t] === undefined ? !THEM_SAU.includes(t) : x.het[t] !== dem[t])) throw hong(CUT); return; }
      if (!Array.isArray(x) || !duoc.includes(x[0]) || !x[1]) throw hong(KHONG_PHAI); dem[x[0]]++; yield x;
    }
    throw hong(CUT);
  }()) };
}

/** Chưa có đơn, kho, thu chi nào thì mới được nạp, để không bao giờ đè lên sổ sách đang dùng. */
async function conTrong(q = db) { for (const t of SO_SACH) if (await q(t).first('id')) return false; return true; }
const DANG_DUNG = 'Ở đây đã có số liệu nên không nạp đè lên.';

async function napAnh(dong) {
  const cot = await db('media').columnInfo(); let n = 0;
  return db.transaction(async (trx) => { if (!(await conTrong(trx))) throw hong(DANG_DUNG); for await (const [, r] of dong) { await trx('media').insert(vaoDong('media', r, cot)).onConflict('id').merge(); n++; } return { anh: n }; });
}
async function napSo(dau, dong, thieuAnh) {
  const ban = (await phienBan()).split(','); const cu = String(dau.ban || '').split(','); if (cu.some((x) => !ban.includes(x)) || ban.some((x) => !cu.includes(x) && !NAP_DUOC.includes(x))) throw hong('Bản sao và phần mềm khác phiên bản. Cập nhật hai bên cho giống nhau rồi làm lại.');
  const cot = {}; for (const t of BANG) cot[t] = await db(t).columnInfo(); const rieng = Array.isArray(dau.anh);
  return db.transaction(async (trx) => {
    if (!(await conTrong(trx))) throw hong(DANG_DUNG); let coAnh = null;
    if (rieng) { // ảnh để ở file riêng, phải nạp trước
      const day = new Map(await dsAnh(trx)); coAnh = new Set(dau.anh.filter(([id, dai]) => day.get(id) === dai).map(([id]) => id)); const thieu = dau.anh.length - coAnh.size;
      if (thieu && !thieuAnh) throw hong(`Còn thiếu ${thieu} ảnh. Chọn thêm các file có tên bắt đầu bằng anh-lunar rồi nạp lại.`, { thieu });
    }
    for (const t of [...BANG].reverse()) await (t === 'media' && rieng ? trx(t).whereIn('id', [...(await trx(t).pluck('id'))].filter((id) => !coAnh.has(id))) : t === 'settings' ? trx(t).whereIn('key', (await trx(t).pluck('key')).filter((k) => !k.startsWith('mat_'))) : trx(t)).del();
    const dem = {}; let bang = null; let cho = []; const ghi = async () => { if (cho.length) await trx(bang).insert(cho); cho = []; };
    for await (const [t, r] of dong) {
      if (t !== bang || cho.length >= (t === 'media' ? 1 : 50)) { await ghi(); bang = t; } // ảnh nặng, ghi từng cái
      const x = vaoDong(t, r, cot[t]); if (rieng && t === 'products' && x.image_id && !coAnh.has(x.image_id)) x.image_id = null; cho.push(x); dem[t] = (dem[t] || 0) + 1;
    }
    await ghi(); if (!(await trx('users').where({ vai: 'chu' }).first('id'))) throw hong('Bản sao không có tài khoản chủ.');
    await require('./mau').tachLo(trx);
    await trx('may_nhan').del(); await trx('sessions').del(); // mọi người đăng nhập lại bằng tài khoản trong bản sao
    return { don: dem.orders || 0, hang: dem.products || 0 };
  });
}
/** file: đường dẫn hoặc Buffer. File số liệu → { don, hang }, file ảnh → { anh }, không nạp được → { error, thieu? } và giữ nguyên như cũ. */
async function nap(file, { thieuAnh = false } = {}) {
  try { const { dau, dong } = await mo(file); return await (dau.loai === LOAI_ANH ? napAnh(dong) : napSo(dau, dong, thieuAnh)); } catch (e) { if (e.nguoiDung) return { error: e.message, thieu: e.thieu || 0 }; throw e; }
}
module.exports = { BANG, duLieu, tao, raFile, raFileAnh, tam, boFile, conTrong, nap };
