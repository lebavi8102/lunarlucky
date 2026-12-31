/**
 * Theo dõi hóa đơn VAT mua hàng (24/12/2026). Đơn giá nhập ĐÃ GỒM VAT nên so tổng tiền hóa đơn với (tiền hàng − giảm giá) của phiếu nhập.
 * Một phiếu có thể có nhiều hóa đơn (cộng lại); một hóa đơn chỉ thuộc một phiếu.
 */
const db = require('../db');
const tb = require('./thong-bao');
const { todayVN, slugify, ymd } = require('./format');
const { ngayVN } = require('./ncc');
const { CONG_TY } = require('./cong-ty');
const { docFile } = require('./doc-hoa-don');

const LECH = 1000; // bên bán làm tròn đơn giá trước thuế nên lệch tới 1.000đ vẫn là khớp
const CHO_NGAY = 3; // chờ quá số ngày này thì nhắc
const TT = { roi: 'Đã đủ hóa đơn', cho: 'Chờ hóa đơn', sai: 'Sai số tiền', khong: 'Không lấy' };
const v = (n) => new Intl.NumberFormat('en-US').format(n);
const chuSo = (s) => String(s || '').replace(/\D/g, '');
const cach = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000); // số ngày a sau b
const COT = ['id', 'khoa', 'ky_hieu', 'so', 'ngay', 'ten_ban', 'mst_ban', 'ten_mua', 'mst_mua', 'truoc_thue', 'thue', 'tong', 'thue_suat', 'lq_loai', 'lq_khoa', 'phieu', 'trang_thai', 'khong_phai', 'nguon'];

/** Hóa đơn không dùng được dù đúng tiền: ghi sai mã số thuế công ty mình, hoặc là loại không có VAT. */
function vanDe(h) {
  if (h.ky_hieu[0] !== '1') return 'Đây là loại hóa đơn không có thuế VAT';
  if (chuSo(h.mst_mua) !== CONG_TY.mst) return h.mst_mua ? `Hóa đơn ghi mã số thuế ${h.mst_mua}, không phải công ty mình` : 'Hóa đơn không ghi mã số thuế công ty mình';
  return '';
}
const BO = new Set('cong ty cty tnhh cp co phan tm thuong mai dv dich vu sx san xuat mtv mot thanh vien xnk xuat nhap khau va viet nam vn nha phan phoi npp cua hang ho kinh doanh hkd dntn doanh nghiep tu nhan ha noi'.split(' '));
const loiTen = (s) => slugify(s).split('-').filter((x) => x && !BO.has(x));
const cungTen = (a, b) => { const x = loiTen(a); const y = loiTen(b); const [n, l] = x.length < y.length ? [x, y] : [y, x]; return n.length > 0 && n.every((w) => l.includes(w)); };

/** Phiếu nhập có ghi nhà cung cấp, chưa hủy, kèm hóa đơn đã ghép và tình trạng. */
async function phieuNhap(q = db, ma = null) {
  const [ps, hs] = await Promise.all([
    q('phieu_nhap as p').join('nha_cung_cap as n', 'n.id', 'p.ncc_id').where('p.da_huy', false).modify((x) => ma && x.where('p.phieu', ma)).orderBy('p.id', 'desc').select('p.phieu', 'p.ncc_id', 'p.tien_hang', 'p.giam', 'p.lay_hd', 'p.created_at', 'n.ten', 'n.mst'),
    q('hoa_don_vat').whereNotNull('phieu').where({ trang_thai: '' }).modify((x) => ma && x.where({ phieu: ma })).orderBy('id').select(COT),
  ]);
  const nay = todayVN();
  return ps.map((p) => {
    const hd = hs.filter((h) => h.phieu === p.phieu).map((h) => ({ ...h, vanDe: vanDe(h) })); const can = p.tien_hang - p.giam; const co = hd.reduce((t, h) => t + Number(h.tong), 0); const ngay = ngayVN(p.created_at);
    const loi = hd.map((h) => h.vanDe).find(Boolean) || ''; const lech = can - co; // dương: hóa đơn ghi thiếu
    const tt = hd.length ? (loi || Math.abs(lech) > LECH ? 'sai' : 'roi') : p.lay_hd && can > 0 ? 'cho' : 'khong';
    return { ...p, can, co, lech, hd, loi, ngay, cho: cach(nay, ngay), tt, nhan: tt === 'sai' && Math.abs(lech) <= LECH ? 'Sai thông tin' : TT[tt] };
  });
}

/** Hóa đơn này của phiếu nào? → { p, chac: ghép luôn | phải hỏi } hoặc null. */
function doan(h, ps) {
  const khong = new Set(JSON.parse(h.khong_phai || '[]')); const mstH = chuSo(h.mst_ban); if (h.lq_loai === 'dc') return null;
  const ds = ps.filter((p) => p.lay_hd && p.can > 0 && p.tt !== 'roi' && !khong.has(p.phieu) && cach(h.ngay, p.ngay) >= -30 && cach(h.ngay, p.ngay) <= 120)
    .map((p) => ({ p, mst: !!p.mst && chuSo(p.mst) === mstH, ten: !p.mst && cungTen(p.ten, h.ten_ban), khop: Math.abs(p.lech - Number(h.tong)) <= LECH, xa: Math.abs(cach(h.ngay, p.ngay)) })).filter((x) => x.p.mst ? x.mst : true).sort((a, b) => a.xa - b.xa);
  const khop = ds.filter((x) => x.mst && x.khop); if (khop.length) return { p: khop[0].p, chac: khop.length === 1 };
  const hoi = ds.find((x) => x.ten && x.khop) || ds.find((x) => x.khop); if (hoi) return { p: hoi.p, chac: false };
  // Đúng bên bán nhưng lệch tiền: chỉ tự ghép khi có đúng 1 phiếu đang chờ, ngày gần nhau, tiền không quá xa
  const lech = ds.filter((x) => (x.mst || x.ten) && x.p.tt === 'cho'); const tiLe = (x) => Number(h.tong) / x.p.can; const gan = lech.filter((x) => tiLe(x) >= 0.5 && tiLe(x) <= 2);
  if (!gan.length) return null;
  const [x] = gan; return { p: x.p, chac: lech.length === 1 && x.mst && cach(h.ngay, x.p.ngay) >= -3 && x.xa <= 20 && tiLe(x) >= 0.8 && tiLe(x) <= 1.25 };
}

const doiCho = () => { let sau = Promise.resolve(); return (f) => { const r = sau.then(f); sau = r.catch(() => {}); return r; }; };
const lanLuot = doiCho(); // mọi việc ghi hóa đơn chạy lần lượt: đọc Gmail và người bấm không giẫm nhau

/** Ghép mọi hóa đơn chưa có phiếu mà chắc chắn. Trả về số hóa đơn vừa ghép. */
async function soat(trx) {
  let n = 0;
  for (const h of await trx('hoa_don_vat').whereNull('phieu').where({ trang_thai: '' }).orderBy('ngay').orderBy('id').select(COT)) {
    let phieu = null;
    if (h.lq_loai === 'dc') phieu = (await trx('hoa_don_vat').where({ khoa: h.lq_khoa }).first('phieu'))?.phieu || null;
    else { const d = doan(h, await phieuNhap(trx)); if (d?.chac) phieu = d.p.phieu; }
    if (phieu && !JSON.parse(h.khong_phai || '[]').includes(phieu)) n += await trx('hoa_don_vat').where({ id: h.id }).whereNull('phieu').update({ phieu });
  }
  return n;
}
const soatLai = () => lanLuot(() => db.transaction(soat));

const loiMinh = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const batLoi = (f) => f.catch((e) => { if (e.nguoiDung) return { error: e.message }; throw e; });

/** Gắn hóa đơn vào phiếu; lần đầu gặp nhà cung cấp này thì nhớ luôn mã số thuế để lần sau tự ghép. */
async function gan(trx, h, phieu) {
  const [p] = await phieuNhap(trx, phieu); if (!p) loiMinh('Phiếu nhập này không còn hoặc chưa ghi nhà cung cấp.');
  if (p.mst && chuSo(p.mst) !== chuSo(h.mst_ban)) loiMinh(`Hóa đơn này của ${h.ten_ban} (mã số thuế ${h.mst_ban}), không phải của ${p.ten}. Nếu ${p.ten} dùng mã số thuế này thì sửa trong Nhà cung cấp rồi làm lại.`);
  if (!p.mst) await trx('nha_cung_cap').where({ id: p.ncc_id }).update({ mst: h.mst_ban });
  await trx('hoa_don_vat').where({ id: h.id }).update({ phieu, trang_thai: '', khong_phai: null }); await trx('phieu_nhap').where({ phieu }).update({ lay_hd: true });
}

/** Lưu các hóa đơn vừa đọc. phieu: người dùng chọn thẳng phiếu. → { moi, trung, hd: [...] } */
async function luu(ds, { phieu = null, nguon = 'tay', by = null } = {}) {
  return db.transaction(async (trx) => {
    const ra = { moi: 0, trung: 0, hd: [], ve: [] };
    for (const d of ds) {
      let h = await trx('hoa_don_vat').where({ khoa: d.khoa }).first(COT);
      if (h) {
        ra.trung++; if (nguon === 'tay' && h.trang_thai === 'thay') loiMinh(`Hóa đơn số ${h.so} đã bị hóa đơn khác thay thế.`);
        if (phieu && h.phieu && h.phieu !== phieu) loiMinh(`Hóa đơn số ${h.so} đã ghép với phiếu ${h.phieu}.`);
        if (nguon === 'tay' && h.trang_thai === 'bo') await trx('hoa_don_vat').where({ id: h.id }).update({ trang_thai: '' });
      } else {
        const biThay = await trx('hoa_don_vat').where({ lq_loai: 'thay', lq_khoa: d.khoa }).first('id');
        const [id] = await trx('hoa_don_vat').insert({ ...d, nguon, created_by: by, trang_thai: biThay ? 'thay' : '' }); h = { ...d, id, trang_thai: biThay ? 'thay' : '' }; ra.moi++; ra.ve.push(d);
        // Hóa đơn thay thế: hóa đơn cũ hết giá trị, cái mới đứng vào đúng phiếu đó
        if (d.lq_loai === 'thay') { const cu = await trx('hoa_don_vat').where({ khoa: d.lq_khoa }).first('id', 'phieu'); if (cu) { await trx('hoa_don_vat').where({ id: cu.id }).update({ trang_thai: 'thay', phieu: null }); if (cu.phieu) { await trx('hoa_don_vat').where({ id }).update({ phieu: cu.phieu }); h.phieu = cu.phieu; } } }
      }
      if (phieu && h.trang_thai !== 'thay' && h.phieu !== phieu) await gan(trx, h, phieu);
      ra.hd.push(h);
      // Thư "chỉ có link" nói về đúng hóa đơn này thì xong việc
      for (const t of await trx('thu_vat').where({ trang_thai: 'cho' })) { const s = new Set(JSON.parse(t.so_trong_thu || '[]')); if (s.has(chuSo(d.so).replace(/^0+/, '')) && (s.has(chuSo(d.mst_ban)) || s.has(String(d.tong)))) await trx('thu_vat').where({ id: t.id }).update({ trang_thai: 'xong' }); }
    }
    await soat(trx); return ra;
  });
}
async function them(ds, o) {
  const { ve, ...r } = await lanLuot(() => luu(ds, o));
  if (o?.nguon && o.nguon !== 'tay') for (const d of ve) await tb.ghi('vat', { ten: `Hóa đơn VAT mới: ${d.ten_ban}`, chu: `Số ${d.so}, ${tb.so(d.tong)}`, href: '/hoa-don-vat' }); return r;
}

/* ---------- Việc người dùng bấm; mỗi việc trả về phần để Hoàn tác ---------- */
const HD = ['phieu', 'trang_thai', 'khong_phai'];
const chup = async (q) => ({ hoa_don_vat: await q('hoa_don_vat').select('id', ...HD), phieu_nhap: await q('phieu_nhap').select('id', 'lay_hd'), nha_cung_cap: await q('nha_cung_cap').select('id', 'mst'), thu_vat: await q('thu_vat').select('id', 'trang_thai') });
const viecBam = (f) => batLoi(lanLuot(() => db.transaction(async (trx) => {
  const truoc = await chup(trx); const r = await f(trx) || {}; await soat(trx); const sau = await chup(trx); const lui = [];
  for (const [bang, ds] of Object.entries(sau)) { const cu = new Map(truoc[bang].map((x) => [x.id, x])); for (const { id, ...x } of ds) { const c = cu.get(id); for (const k of Object.keys(x)) if (c && c[k] !== x[k]) lui.push([bang, id, k, c[k], x[k]]); } }
  return { ...r, lui };
})));
/** Trả lại như trước lần bấm vừa rồi; chỗ nào đã đổi tiếp thì từ chối. */
const hoanTac = (lui) => batLoi(lanLuot(() => db.transaction(async (trx) => {
  const theo = new Map(); for (const [bang, id, k, cu, moi] of lui) { const m = `${bang}|${id}`; if (!theo.has(m)) theo.set(m, { bang, id, cu: {}, moi: {} }); theo.get(m).cu[k] = cu; theo.get(m).moi[k] = moi; }
  for (const x of theo.values()) if (!(await trx(x.bang).where({ id: x.id }).where((w) => Object.entries(x.moi).forEach(([k, m]) => (m === null ? w.whereNull(k) : w.where(k, m)))).update(x.cu))) loiMinh('Đã có thay đổi sau đó nên không hoàn tác được.');
  return {};
})));

const layHd = async (trx, id) => (await trx('hoa_don_vat').where({ id: Number(id) || 0 }).whereNot({ trang_thai: 'thay' }).first(COT)) || loiMinh('Không tìm thấy hóa đơn.');
const ghep = (id, phieu) => viecBam(async (trx) => { const h = await layHd(trx, id); if (h.phieu && h.phieu !== phieu) loiMinh(`Hóa đơn này đã ghép với phiếu ${h.phieu}.`); await gan(trx, h, String(phieu)); });
const khongPhai = (id, phieu) => viecBam(async (trx) => { const h = await layHd(trx, id); const ds = [...new Set([...JSON.parse(h.khong_phai || '[]'), String(phieu).slice(0, 20)])].slice(-200); await trx('hoa_don_vat').where({ id: h.id }).update({ khong_phai: JSON.stringify(ds), ...(h.phieu === phieu ? { phieu: null } : {}) }); });
const boHd = (id) => viecBam(async (trx) => { const h = await layHd(trx, id); if (h.phieu) loiMinh(`Hóa đơn này đã ghép với phiếu ${h.phieu}.`); await trx('hoa_don_vat').where({ id: h.id }).update({ trang_thai: 'bo' }); });
const boThu = (id) => viecBam(async (trx) => { if (!(await trx('thu_vat').where({ id: Number(id) || 0, trang_thai: 'cho' }).update({ trang_thai: 'bo' }))) loiMinh('Thư này đã xử lý rồi.'); });
/** Bỏ qua mọi thư đang nhắc tới thư mang số `den` (thư về sau lúc mở trang thì giữ lại). */
const boHetThu = (den) => viecBam(async (trx) => { const n = await trx('thu_vat').where({ trang_thai: 'cho' }).where('id', '<=', Number(den) || 0).update({ trang_thai: 'bo' }); if (!n) loiMinh('Các thư này đã xử lý rồi.'); return { n }; });
const doiLay = (phieu, lay) => viecBam(async (trx) => {
  const [p] = await phieuNhap(trx, String(phieu)); if (!p) loiMinh('Phiếu nhập này không còn hoặc chưa ghi nhà cung cấp.');
  if (!lay && p.hd.length) loiMinh('Phiếu này đã có hóa đơn.'); await trx('phieu_nhap').where({ phieu: p.phieu }).update({ lay_hd: !!lay });
});
/** Người dùng chọn file. phieu, thu: đang làm từ phiếu nào, thư nào. */
async function nhapFile(buf, { phieu, thu, by }) {
  let ds; try { ds = docFile(buf); } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  const r = await batLoi(them(ds, { phieu, by })); if (r.error) return r;
  if (thu) await db('thu_vat').where({ id: Number(thu) || 0 }).update({ trang_thai: 'xong' });
  const [h] = r.hd; const m = await db('hoa_don_vat').where({ id: h.id }).first('phieu'); const [p] = m.phieu ? await phieuNhap(db, m.phieu) : [];
  const ten = ds.length > 1 ? `${ds.length} hóa đơn` : `hóa đơn số ${h.so} của ${h.ten_ban}`;
  return { ...r, cau: ds.length > 1 ? `Đã thêm ${ten}.` : !p ? `Đã thêm ${ten}, chưa ghép vào phiếu nào.` : p.tt === 'roi' ? `Đã thêm ${ten}, số tiền khớp.` : `Đã thêm ${ten}. ${p.loi || `${p.lech > 0 ? 'Hóa đơn ghi thiếu' : 'Hóa đơn ghi thừa'} ${v(Math.abs(p.lech))}`}.` };
}

/* ---------- Màn hình ---------- */
const thongTin = (email) => `${CONG_TY.ten}\nMã số thuế: ${CONG_TY.mst}\nĐịa chỉ: ${CONG_TY.dia_chi}${email ? `\nEmail nhận hóa đơn: ${email}` : ''}`;
function tin(p, email) {
  if (p.tt !== 'sai') return `Chào anh/chị, nhờ bên mình gửi giúp em hóa đơn VAT của đơn hàng ngày ${ymd(p.ngay)}, tổng tiền ${v(p.can)} (gồm VAT).\n${thongTin(email)}\nNhờ gửi kèm file XML giúp em. Em cảm ơn.`;
  const h = p.hd.find((x) => x.vanDe) || p.hd[0]; const dau = `Chào anh/chị, bên em nhận được ${p.hd.length > 1 && !p.loi ? `các hóa đơn số ${p.hd.map((x) => x.so).join(', ')}` : `hóa đơn số ${h.so} ngày ${ymd(h.ngay)}`}.\n`;
  const tien = Math.abs(p.lech) > LECH ? `Hóa đơn đang ghi ${v(p.co)}, còn đơn hàng ngày ${ymd(p.ngay)} là ${v(p.can)} (gồm VAT), ${p.lech > 0 ? 'thiếu' : 'thừa'} ${v(Math.abs(p.lech))}.\n` : '';
  return `${dau}${tien}${p.loi ? `${p.loi.replace('công ty mình', 'công ty em')}. Thông tin đúng là:\n${thongTin(email)}\n` : ''}Nhờ anh/chị kiểm tra và xuất lại hóa đơn giúp em. Em cảm ơn.`;
}

/** Tất cả phiếu + việc cần làm. */
async function tinhHinh() {
  const [ps, roi, thu] = await Promise.all([phieuNhap(), db('hoa_don_vat').whereNull('phieu').where({ trang_thai: '' }).orderBy('id', 'desc').select(COT), db('thu_vat as t').leftJoin('nha_cung_cap as n', 'n.id', 't.ncc_id').where('t.trang_thai', 'cho').orderBy('t.id', 'desc').select('t.*', 'n.ten')]);
  const viec = ps.filter((p) => p.tt === 'sai').map((p) => ({ k: 'sai', p, ten: p.ten, tien: p.can, nho: p.nhan, t: Math.abs(p.lech) > LECH ? `${p.ten} xuất hóa đơn ${p.lech > 0 ? 'thiếu' : 'thừa'} ${v(Math.abs(p.lech))}` : `${p.ten} xuất hóa đơn sai thông tin`, s: Math.abs(p.lech) > LECH ? `Mình nhập ${v(p.can)}, hóa đơn ghi ${v(p.co)}` : p.loi }));
  const dangHoi = new Set();
  for (const h of roi) {
    h.vanDe = vanDe(h); const d = doan(h, ps.filter((p) => !dangHoi.has(p.phieu)));
    if (d) { dangHoi.add(d.p.phieu); const lech = d.p.lech - Number(h.tong); viec.push({ k: 'hoi', h, p: d.p, ten: h.ten_ban, tien: h.tong, nho: 'Cần xác nhận', t: `Hóa đơn ${v(h.tong)} của ${h.ten_ban} có phải đơn ngày ${ymd(d.p.ngay).slice(0, 5)} không?`, s: Math.abs(lech) <= LECH ? `Số tiền khớp với phiếu của ${d.p.ten}` : `Phiếu của ${d.p.ten} là ${v(d.p.can)}, lệch ${v(Math.abs(lech))}` }); }
    else viec.push({ k: 'la', h, ten: h.ten_ban, tien: h.tong, nho: 'Chưa có phiếu nhập', t: `Hóa đơn ${v(h.tong)} của ${h.ten_ban} chưa có phiếu nhập`, s: h.vanDe || `Số ${h.so}, ngày ${ymd(h.ngay)}. Nhập hàng xong phần mềm tự ghép` });
  }
  for (const x of thu) if (!x.ma_thu && !x.tu_mail) viec.push({ k: 'link', thu: x, ten: 'Thư chưa đọc được', tien: null, nho: 'Mở Gmail xem', t: 'Có một thư phần mềm chưa đọc được', s: 'Mở Gmail xem có hóa đơn không, có thì thêm file vào đây' });
    else viec.push({ k: 'link', thu: x, ten: x.ten || x.tu_ten || x.tu_mail, tien: null, nho: 'Cần thêm file', t: `${x.ten || x.tu_ten || x.tu_mail || 'Có thư'} chỉ gửi đường link, chưa có file`, s: 'Mở thư, tải file XML về máy rồi thêm vào đây' });
  for (const p of [...ps].reverse()) if (p.tt === 'cho' && p.cho >= CHO_NGAY && !dangHoi.has(p.phieu)) viec.push({ k: 'cho', p, ten: p.ten, tien: p.can, nho: `Chưa gửi, đã ${p.cho} ngày`, t: `${p.ten} chưa gửi hóa đơn sau ${p.cho} ngày`, s: `Đơn ngày ${ymd(p.ngay).slice(0, 5)}, ${v(p.can)}` });
  const link = viec.filter((x) => x.k === 'link'); // nhiều thư chỉ có link thì gom thành một việc
  return { ps, viec, ...(link.length > 3 ? { rieng: viec.filter((x) => x.k !== 'link'), link } : { rieng: viec, link: [] }) };
}
const phu = (p) => (p.tt === 'cho' ? (p.cho > 0 ? `Đã chờ ${p.cho} ngày` : 'Mới nhập hôm nay') : p.tt === 'sai' ? (Math.abs(p.lech) > LECH ? `${p.lech > 0 ? 'Thiếu' : 'Thừa'} ${v(Math.abs(p.lech))}` : 'Sai thông tin công ty') : p.tt === 'roi' ? `Số ${p.hd.map((h) => h.so).join(', ')}` : 'Không cần theo dõi');

module.exports = { lanLuot, soat, COT, TT, LECH, phieuNhap, doan, soatLai, them, ghep, khongPhai, boHd, boThu, boHetThu, doiLay, nhapFile, hoanTac, tinhHinh, tin, thongTin, phu, vanDe, cungTen };
