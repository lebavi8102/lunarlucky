/**
 * Lấy các khoản thu chi bot kế toán Telegram đã ghi (sổ của bot nằm trên web lunarlucky.vn). 
 * Người chi, nhóm chọn ở đây thì gửi lại cho bot để hai bên khớp nhau (không gửi gì khác, không đổi số tiền). Bot nhận xong thì khoản đó lại theo bot, ai sửa sau thì theo người đó.
 * Mỗi lần lấy cả danh sách nên khoản sửa hoặc xóa bên bot thì ở đây đổi theo. Mã nối do bot cấp (/noiphanmem), nằm ở settings mat_bot_chi.
 */
const db = require('../db'); const config = require('../config'); const settings = require('./settings'); const { laNgay } = require('./ky'); const nc = require('./nguoi-chi'); const tb = require('./thong-bao'); const khoaSo = require('./khoa-so'); const { money, ymd } = require('./format');

const nhatKy = () => require('./nhat-ky'); const KHOA = 'mat_bot_chi'; const CHU_KY = 5 * 60000;
const LOI = {
  ma: 'Mã nối không còn đúng. Gõ /noiphanmem trong nhóm TÀI CHÍNH để lấy mã mới rồi dán lại trong Cài đặt.',
  mang: 'Chưa kết nối được với bot, phần mềm sẽ tự thử lại.',
};
const loi = (ma) => Object.assign(new Error(LOI[ma]), { ma });
const NHOM = { 'Phí ngân hàng / SePay': 'Phí ngân hàng' }; // nhóm bot gọi khác tên ở đây
const LOAI = ['chi_phi', 'nhap_hang', 'nop_thue', 'rut_tien', 'thu_khac', 'gop_von', 'hoan_ung'];

async function goi(ma, chon) {
  let r; try { r = await fetch(`${config.webUrl}/cong-chi-phi`, { ...(chon ? { method: 'POST', body: JSON.stringify({ chon }) } : {}), headers: { 'x-quan-ly-key': ma, ...(chon ? { 'content-type': 'application/json' } : {}) }, signal: AbortSignal.timeout(30000), redirect: 'error' }); } catch { throw loi('mang'); }
  if (r.status === 404 || r.status === 403) throw loi('ma'); if (!r.ok) throw loi('mang');
  const d = await r.json().catch(() => null); if (!Array.isArray(d?.chi)) throw loi('mang'); return d.chi;
}
/** 1 khoản của bot → dòng sổ quỹ. null: khoản không đọc được. */
function doi(x, ten = []) {
  if (!Number.isInteger(x?.id) || x.id <= 0 || !laNgay(x.ngay) || !LOAI.includes(x.loai) || !Number.isInteger(x.tien) || x.tien <= 0 || x.tien > 2000000000) return null;
  const s = (v, n) => String(v || '').trim().slice(0, n); const ncc = s(x.ncc, 120); const nguoi = s(x.nguoi, 60);
  const chi = ['chi_phi', 'nop_thue', 'nhap_hang'].includes(x.loai); const rieng = chi && x.tai_khoan === 'TK cá nhân'; // người nhà bỏ tiền riêng, công ty nợ lại
  return {
    web_id: x.id, spent_on: x.ngay, loai: x.loai, category: NHOM[x.nhom] || s(x.nhom, 60) || 'Khác', amount: x.tien, nguoi: (x.loai === 'hoan_ung' ? nguoi : ncc || (chi ? '' : nguoi)) || null, // khoản chi: tên bên bot là người chi, không phải người nhận
    nguoi_ung: rieng || x.loai === 'hoan_ung' ? nc.chuan(nguoi, ten) || 'Chưa rõ tên' : null,
    ro_nguoi: x.ro === true || (rieng && !!nguoi) || !chi, // web bản cũ không gửi ro
    // Chi bằng tiền riêng: vẫn là chi phí của shop nhưng quỹ của shop không vơi đi
    method: x.tai_khoan === 'Tiền mặt' ? 'cash' : rieng ? 'rieng' : 'bank',
    note: s([s(x.noi_dung, 200), x.so_hd && `Hóa đơn ${s(x.so_hd, 30)}`, nguoi && !rieng && (chi || (ncc && x.loai !== 'hoan_ung')) && `${nguoi} chi`].filter(Boolean).join(' · '), 300) || null, created_by: s(`${s(x.ghi_boi, 80) || 'Bot'} (Telegram)`, 120),
  };
}

const CHON = ['loai', 'category', 'method', 'nguoi_ung', 'ro_nguoi']; const khop = (a, b) => CHON.every((k) => chu(a[k]) === chu(b[k]));
/** Dòng đã chọn người chi ở đây → lời báo cho bot. */
const baoBot = (x) => ({ id: x.web_id, loai: x.loai, nhom: Object.keys(NHOM).find((k) => NHOM[k] === x.category) || x.category, tai_khoan: { cash: 'Tiền mặt', rieng: 'TK cá nhân' }[x.method] || 'TK công ty', nguoi: x.method === 'rieng' ? x.nguoi_ung : '' });
const chu = (v) => String((typeof v === 'boolean' ? Number(v) : v) ?? ''); // SQLite, MySQL trả đúng/sai là 1/0
const TIEN = ['spent_on', 'loai', 'category', 'amount', 'method', 'nguoi_ung']; // mục làm đổi số của tháng
/** Khoản ghi lùi vào tháng đã khóa sổ: tính vào ngày đầu còn mở, ngày thật ghi ở ghi chú. Mở khóa thì lần lấy sau tự về đúng ngày. */
function neKhoa(d, cu, den) {
  if (!den || d.spent_on > den) return; const dau = `Ngày ${ymd(d.spent_on)}`; if (cu && cu.spent_on <= den && !String(cu.note || '').startsWith(dau)) return; // khoản vốn nằm trong tháng đã khóa
  d.spent_on = cu ? cu.spent_on : khoaSo.ngayMo(den); d.note = [dau, d.note].filter(Boolean).join(' · ').slice(0, 300);
}
let dang = null;
/** Lấy sổ của bot. tay: người dùng tự bấm. Đang lấy thì chờ chung lần đó. → { moi, sua, xoa } hoặc { error } */
function lay({ tay = false } = {}) { if (!dang) dang = lam(tay).finally(() => { dang = null; }); return dang; }
async function lam(tay) {
  const ma = await settings.mat(KHOA); if (!ma) return { error: 'Chưa nối bot Telegram.' };
  try {
    let ds = await goi(ma); const ten = await nc.ds();
    const cuaBot = new Map(ds.map((x) => [x?.id, x]));
    const gui = (await db('expenses').whereNotNull('web_id').where({ sua_tay: true })).filter((x) => { const d = cuaBot.has(x.web_id) && doi(cuaBot.get(x.web_id), ten); return d && !khop(x, d); });
    if (gui.length) try { ds = await goi(ma, gui.slice(0, 200).map(baoBot)); } catch (e) { console.error('[bot chi] chưa gửi được người chi cho bot:', e.message); } // lần sau gửi lại, ở đây vẫn giữ điều đã chọn
    const r = { moi: 0, sua: 0, xoa: 0 }; let hong = 0; let giu = 0; let khoa = 0; const khoan = []; const ghi = [];
    await db.transaction(async (trx) => {
      const den = await khoaSo.den(trx);
      const co = new Map((await trx('expenses').whereNotNull('web_id')).map((x) => [x.web_id, x])); const con = new Set();
      for (const x of ds) {
        if (Number.isInteger(x?.id)) con.add(x.id); const d = doi(x, ten); if (!d) { hong++; continue; }
        const cu = co.get(d.web_id); if (cu?.sua_tay) { if (khop(cu, d)) d.sua_tay = false; else for (const k of CHON) delete d[k]; } // đã chọn ở đây thì giữ tới khi bot nhận
        neKhoa(d, cu, den); if (cu && den && cu.spent_on <= den) { if (TIEN.some((k) => k in d && chu(cu[k]) !== chu(d[k]))) khoa++; for (const k of TIEN) delete d[k]; }
        if (!cu) { await trx('expenses').insert(d); khoan.push(d); r.moi++; } else if (Object.keys(d).some((k) => chu(cu[k]) !== chu(d[k]))) { await trx('expenses').where({ id: cu.id }).update(d); r.sua++; const doiGi = nhatKy().khac(cu, { ...cu, ...d }, 'expenses'); if (doiGi.length) ghi.push({ ten: `${cu.category} ${money(cu.amount)}`, viec: 'Sửa khoản thu chi', href: `/so-quy/${cu.id}`, doi: doiGi }); }
      }
      const het = [...co.values()].filter((x) => !con.has(x.web_id)); const mat = het.filter((x) => !(den && x.spent_on <= den)); khoa += het.length - mat.length;
      // Mất quá nửa sổ cùng lúc thường là web gặp sự cố, không phải người xóa → chờ người dùng bấm mới xóa theo
      if (!tay && mat.length > 2 && mat.length * 2 > co.size) giu = mat.length;
      else if (mat.length) { r.xoa = await trx('expenses').whereIn('id', mat.map((x) => x.id)).del(); for (const x of mat) ghi.push({ ten: `${x.category} ${money(x.amount)}`, viec: `Xóa khoản ngày ${ymd(x.spent_on)}${x.note ? ` (${x.note})` : ''}` }); }
    });
    if (khoan.length > 20) ghi.unshift({ viec: `Ghi ${khoan.length} khoản thu chi` }); else for (const x of khoan) ghi.push({ ten: `${x.category} ${money(x.amount)}`, viec: `Ghi khoản ngày ${ymd(x.spent_on)}${x.note ? ` (${x.note})` : ''}` });
    for (const g of ghi.slice(0, 100)) nhatKy().tu({ nguoi: 'Bot Telegram', nhom: 'tien', ...g });
    if (khoan.length) await tb.ghi('quy', { ten: khoan.length === 1 ? `Bot Telegram ghi: ${khoan[0].category}` : `Bot Telegram ghi ${khoan.length} khoản mới`, chu: khoan.length === 1 ? [tb.so(khoan[0].amount), khoan[0].note].filter(Boolean).join(' · ') : '', href: '/so-quy', by: 'Bot' });
    const nhac = [giu && `Sổ của bot vừa mất ${giu} khoản, ở đây vẫn giữ. Nếu đúng là đã xóa bên đó thì bấm Lấy ngay.`, khoa && `Bot đã sửa hoặc xóa ${khoa} khoản của tháng đã khóa sổ, ở đây giữ nguyên số đã chốt. Mở khóa tháng đó thì số mới sẽ vào.`, hong && `Có ${hong} khoản của bot không đọc được.`].filter(Boolean).join(' ');
    await settings.save({ bot_lan_cuoi: Date.now(), bot_loi: nhac, bot_dung: 0 }); return r;
  } catch (e) {
    if (!e.ma) console.error('[bot chi]', e.code || e.name, e.message);
    await settings.save({ bot_loi: LOI[e.ma] || LOI.mang, ...(e.ma === 'ma' ? { bot_dung: 1 } : {}) }); return { error: LOI[e.ma] || LOI.mang };
  }
}

/** Vừa chọn người chi → báo bot ngay, không bắt người dùng chờ. */
async function baoNgay() { try { if (await daNoi() && (await settings.all()).bot_dung !== '1') { if (dang) await dang; await lay(); } } catch (e) { console.error('[bot chi]', e.message); } }

/** Lưu mã nối sau khi lấy thử được. */
async function noi(v) {
  const ma = String(v || '').trim(); if (!/^chi-[0-9a-f]{32}$/.test(ma)) return { error: 'Mã nối bắt đầu bằng "chi-". Chép đúng cả dòng mã bot gửi.' };
  try { await goi(ma); } catch (e) { return { error: e.ma === 'ma' ? 'Mã này không đúng hoặc đã có mã mới hơn. Gõ lại /noiphanmem để lấy mã.' : 'Chưa kết nối được với bot, thử lại sau ít phút.' }; }
  if (dang) await dang; await settings.luuMat(KHOA, ma); await settings.save({ bot_dung: 0, bot_loi: '' }); return lay();
}
async function ngat() { await settings.luuMat(KHOA, null); await settings.save({ bot_loi: '', bot_dung: 0 }); }
const daNoi = async () => !!(await settings.mat(KHOA));

function batDau() {
  const chay = async () => { try { if ((await settings.all()).bot_dung !== '1' && await daNoi()) await lay(); } catch (e) { console.error('[bot chi]', e.message); } };
  setTimeout(chay, 11000).unref(); setInterval(chay, CHU_KY).unref();
}
module.exports = { baoNgay, lay, noi, ngat, daNoi, batDau };
