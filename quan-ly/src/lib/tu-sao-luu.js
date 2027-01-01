/**
 * Tự sao lưu mỗi đêm: gửi bản sao vào chính hộp Gmail đang nối, trong nhãn HOP. Chủ bật ở Cài đặt thì mới chạy.
 * File số liệu gửi đủ mỗi đêm (không kèm ảnh nên nhẹ), ảnh chỉ gửi ảnh chưa gửi. Không xóa thư nào; nạp lại thì cần file số liệu mới nhất và mọi file ảnh.
 */
const fs = require('fs'); const crypto = require('crypto');
const db = require('../db'); const settings = require('./settings'); const banSao = require('./ban-sao'); const thuVat = require('./doc-thu'); const tb = require('./thong-bao');
const { todayVN } = require('./format'); const { ngayVN } = require('./ncc');

const HOP = 'Sao luu phan mem Lunar'; const CHU_KY = 15 * 60000; const NGHI = 3600000; const GOI = 12 * 1024 * 1024; // mỗi thư tối đa 12 MB ảnh, Gmail nhận tới 25 MB
const TU_GIO = 1; const TRE = 2 * 86400000;
const b64 = (s) => Buffer.from(s).toString('base64'); const gio = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });

function thu({ email, ten, chu, tenFile, file }) {
  const ranh = `ql-${crypto.randomBytes(12).toString('hex')}`; const dong = (b) => b.toString('base64').replace(/.{76}/g, '$&\r\n');
  return Buffer.concat([Buffer.from(`From: <${email}>\r\nTo: <${email}>\r\nSubject: =?UTF-8?B?${b64(ten)}?=\r\nDate: ${new Date().toUTCString().replace('GMT', '+0000')}\r\nMessage-ID: <${ranh}@lunar.quanly>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${ranh}"\r\n\r\n--${ranh}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${dong(Buffer.from(chu))}\r\n--${ranh}\r\nContent-Type: application/octet-stream; name="${tenFile}"\r\nContent-Disposition: attachment; filename="${tenFile}"\r\nContent-Transfer-Encoding: base64\r\n\r\n`), Buffer.from(dong(file), 'latin1'), Buffer.from(`\r\n--${ranh}--\r\n`)]);
}
const cachNap = 'Khi cần nạp lại: tải file số liệu mới nhất và tất cả file ảnh trong nhãn này, mở phần mềm mới chưa có số liệu, vào Cài đặt, bấm Nạp bản sao rồi chọn hết các file đó.';

/** Các ảnh chưa gửi, chia thành từng thư vừa cỡ. */
async function goiAnh(sau) {
  const goi = []; let nang = 0;
  for (const r of await db('media').where('id', '>', sau).select('id', db.raw('length(data) as dai')).orderBy('id')) { const dai = Number(r.dai); if (!goi.length || nang + dai > GOI) { goi.push([]); nang = 0; } goi.at(-1).push(Number(r.id)); nang += dai; }
  return goi;
}
let dang = null;
/** Sao lưu ngay. Đang làm thì chờ chung lần đó. → { anh } hoặc { error } */
function lam() { if (!dang) dang = chay().finally(() => { dang = null; }); return dang; }
async function chay() {
  let k = null; const bo = [];
  try {
    const s = await settings.all(); const email = s.vat_gmail; k = await thuVat.vaoHop(); if (!k) throw Object.assign(new Error('Chưa nối Gmail. Nối Gmail nhận hóa đơn trước.'), { ma: 'chua' });
    let moc = {}; try { moc = JSON.parse(s.sl_moc) || {}; } catch { /* lần đầu */ } if (moc.email !== email) moc = { email, anh: 0 };
    if (!(await k.lenh(`LIST "" "${HOP}"`)).some((x) => /^\* LIST /i.test(x.chu))) { await k.lenh(`CREATE "${HOP}"`); moc.anh = 0; } // nhãn bị xóa thì gửi lại đủ ảnh
    const nay = todayVN(); const gui = async (ten, chu, tenFile, f) => k.lenh(`APPEND "${HOP}" (\\Seen)`, thu({ email, ten, chu, tenFile, file: await fs.promises.readFile(f) }));
    const so = await banSao.raFile({ anh: false }); bo.push(so); let n = 0; const goi = await goiAnh(moc.anh); // chụp số liệu trước, ảnh gửi sau nên không thiếu ảnh nào của bản này
    for (const ids of goi) {
      const f = await banSao.raFileAnh(ids); bo.push(f); await gui(`Ảnh hàng hóa ${nay.split('-').reverse().join('/')}, ${ids.length} ảnh`, cachNap, `anh-lunar-${nay}-${ids[0]}-${ids.at(-1)}.qlsao`, f); await banSao.boFile(f);
      n += ids.length; moc.anh = ids.at(-1); await settings.save({ sl_moc: JSON.stringify(moc) });
    }
    await gui(`Số liệu phần mềm ${nay.split('-').reverse().join('/')}`, `File này có đơn, kho, công nợ, thu chi và tài khoản. Đừng chuyển cho người ngoài.\n\n${cachNap}`, `so-lieu-lunar-${nay}.qlsao`, so);
    await settings.save({ sl_lan_cuoi: Date.now(), sl_loi: '', sl_moc: JSON.stringify(moc) }); return { anh: n };
  } catch (e) {
    const chu = e.ma === 'no' ? 'Gmail không nhận bản sao. Hộp thư có thể đã đầy.' : e.ma ? e.message : 'Chưa sao lưu được, phần mềm sẽ tự thử lại.'; if (!e.ma || e.ma === 'no') console.error('[tự sao lưu]', e.code || e.name, e.tra || e.message);
    await settings.save({ sl_loi: chu }); return { error: chu };
  } finally { if (k) await k.dong(); for (const f of bo) await banSao.boFile(f); }
}
async function bat(co) { await settings.save(co ? { sl_bat: 1, sl_tu: Date.now(), sl_loi: '' } : { sl_bat: 0, sl_loi: '' }); }

/** Đến lượt chưa: đang bật, hôm nay chưa làm, đã quá 1 giờ sáng. Máy chủ tắt lúc đó thì bật lại là làm bù. */
async function denLuot(luc = new Date()) { const s = await settings.all(); return s.sl_bat === '1' && Number(gio.format(luc)) % 24 >= TU_GIO && (!Number(s.sl_lan_cuoi) || ngayVN(new Date(Number(s.sl_lan_cuoi))) < ngayVN(luc)); }
/** Hai ngày không sao lưu được thì báo ở chuông, mỗi ngày một lần. */
async function nhac(luc = new Date()) {
  const s = await settings.all(); if (s.sl_bat !== '1' || luc - Math.max(Number(s.sl_lan_cuoi), Number(s.sl_tu)) < TRE) return false; const khoa = `saoluu:${ngayVN(luc)}`;
  if (await db('da_nhac').where({ khoa }).first('khoa')) return false; await db('da_nhac').where('khoa', 'like', 'saoluu:%').del(); await db('da_nhac').insert({ khoa, created_at: new Date() });
  await tb.ghi('may', { ten: 'Chưa sao lưu được số liệu', chu: s.sl_loi || 'Mở Cài đặt, phần Sao lưu để xem.', href: '/cai-dat/sao-luu' }); return true;
}
function batDau() {
  let cho = 0; const di = async () => { try { if (Date.now() < cho || !(await denLuot())) return; if ((await lam()).error) { cho = Date.now() + NGHI; await nhac(); } } catch (e) { cho = Date.now() + NGHI; console.error('[tự sao lưu]', e.message); } };
  setTimeout(di, 60000).unref(); setInterval(di, CHU_KY).unref();
}
module.exports = { HOP, lam, bat, denLuot, nhac, batDau };
