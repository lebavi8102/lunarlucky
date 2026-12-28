/**
 * Hóa đơn VAT đầu vào (28/12/2026): nhận file XML từ email (scripts/gmail-hoa-don.gs → routes/cong-hoa-don.js) hoặc thả vào nhóm tài chính,
 * khớp với khoản đã chuyển tiền trong sổ, rồi tô xanh dòng đó trên Google Sheet để kế toán đối soát. KHÔNG dùng AI.
 *  - Tự khớp chỉ khi: đúng số tiền + đúng tên nhà cung cấp + chỉ có 1 khoản như vậy + hóa đơn xuất cho công ty mình. Còn lại hỏi bằng nút.
 *  - 1 hóa đơn trả nhiều lần (cọc + còn lại) và 1 lần chuyển trả nhiều hóa đơn đều được.
 */
const db = require('../db');
const notify = require('./notify');
const { gon } = require('./nguoi-chi');
const { money, todayVN } = require('./format');

const MST = '0111724079'; // mã số thuế công ty (công khai ở chân trang web)
const SAI = 1000;         // chênh tới 1.000đ vẫn coi là đủ (làm tròn)
const LOAI_CO_HD = ['chi_phi', 'nhap_hang'];
const e = (s) => notify.escapeTg(String(s ?? ''));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const so = (x) => [x.ky_hieu, x.so].filter(Boolean).join('-');
const cong = (ds, k) => ds.reduce((t, x) => t + (Number(x[k]) || 0), 0);

// ------------------------------------------------------------------ đọc XML
const giai = (s) => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16) || 32)).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n) || 32)).replace(/&amp;/g, '&').trim();
const the = (xml, ten) => { const m = new RegExp(`<(?:[\\w-]+:)?${ten}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${ten}>`).exec(xml || ''); return m ? m[1] : ''; };
const chu = (xml, ten) => giai(the(xml, ten));
const tien = (s) => Math.round(Number(String(s).replace(/,/g, '')) || 0);

/** XML hóa đơn điện tử theo mẫu của thuế (TT78) → dữ liệu; không phải hóa đơn thì trả null. */
function docXml(xml) {
  const d = the(xml, 'DLHDon'); if (!d) return null;
  const chung = the(d, 'TTChung'); const ban = the(d, 'NBan'); const mua = the(d, 'NMua'); const toan = the(d, 'TToan');
  const x = { ky_hieu: chu(chung, 'KHHDon').slice(0, 20), so: chu(chung, 'SHDon').slice(0, 20), ngay: chu(chung, 'NLap').slice(0, 10),
    ben_ban: chu(ban, 'Ten').slice(0, 200), mst_ban: chu(ban, 'MST').slice(0, 20), mst_mua: chu(mua, 'MST').slice(0, 20),
    tong: tien(chu(toan, 'TgTTTBSo')), thue: tien(chu(toan, 'TgTThue')) };
  if (!x.so || !x.mst_ban || !/^\d{4}-\d{2}-\d{2}$/.test(x.ngay)) return null;
  const suat = [...new Set([...toan.matchAll(/<(?:[\w-]+:)?TSuat>([\s\S]*?)<\//g)].map((m) => giai(m[1])))];
  x.thue_suat = suat.length === 1 && /^\d+\s*%?$/.test(suat[0]) ? parseInt(suat[0], 10) : null;
  x.mat_hang = [...d.matchAll(/<(?:[\w-]+:)?THHDVu>([\s\S]*?)<\//g)].map((m) => giai(m[1])).slice(0, 4).join(', ').slice(0, 300);
  const cb = [];
  if (x.mst_mua !== MST) cb.push(`hóa đơn KHÔNG ghi mã số thuế công ty mình (đang ghi ${x.mst_mua || 'trống'})`);
  const lq = the(chung, 'TTHDLQuan'); const tc = chu(lq, 'TCHDon');
  if (tc) cb.push(tc === '1' ? `hóa đơn THAY THẾ số ${chu(lq, 'SHDCLQuan') || '?'}` : `hóa đơn ĐIỀU CHỈNH số ${chu(lq, 'SHDCLQuan') || '?'}`);
  const te = chu(chung, 'DVTTe'); if (te && te !== 'VND') cb.push(`tiền ${te}, không phải VND`);
  if (x.tong <= 0) cb.push('tổng tiền không phải số dương');
  x.canh_bao = cb.join('; ').slice(0, 200) || null;
  x.khoa = `${x.mst_ban}|${x.ky_hieu}|${x.so.replace(/^0+(?=\d)/, '')}`;
  return x;
}

// ------------------------------------------------------------------ tìm khoản khớp
const BO = new Set('cong ty tnhh cty ct cp co phan mtv mot thanh vien tm thuong mai dv dich vu va sx san xuat dau tu xnk xuat nhap khau viet nam chi nhanh tai ho kinh doanh group'.split(' '));
const tu = (s) => [...new Set(gon(s).split(' ').filter((w) => w.length > 1 && !BO.has(w)))];
/** Tên trên sao kê (không dấu, viết tắt) có phải nhà cung cấp trên hóa đơn không. */
function giongTen(a, b) {
  const x = tu(a); const y = tu(b); const it = Math.min(x.length, y.length); if (!it) return false;
  const chung = x.filter((w) => y.includes(w)).length;
  return chung >= Math.min(2, it) && chung / it >= 0.6;
}

async function noi(ids, cot = 'expense_id') {
  return ids.length ? db('ke_toan_hoa_don_khoan as k').join('ke_toan_hoa_don as h', 'h.id', 'k.hoa_don_id').whereIn(`k.${cot}`, ids).select('k.expense_id', 'k.hoa_don_id', 'k.truoc', 'h.*') : [];
}
/** Các khoản có thể là tiền trả cho hóa đơn này, chắc nhất đứng trước. */
async function ungVien(h) {
  const ngay = new Date(`${h.ngay}T12:00:00Z`).getTime(); const d = (n) => new Date(ngay + n * 86400000).toISOString().slice(0, 10);
  const ds = await db('expenses').whereIn('loai', LOAI_CO_HD).whereBetween('spent_on', [d(-90), d(90)]).orderBy('spent_on').orderBy('id');
  const da = await noi(ds.map((x) => x.id)); const out = [];
  for (const x of ds) {
    const cu = da.filter((k) => k.expense_id === x.id);
    if (cu.some((k) => k.hoa_don_id === h.id) || (cu.length && cong(cu, 'tong') >= x.amount - SAI)) continue; // đã đủ hóa đơn
    const ten = giongTen(x.supplier, h.ben_ban) || giongTen(x.note, h.ben_ban); const dung = Math.abs(x.amount - h.tong) <= SAI;
    const cungSo = !!x.invoice_no && String(x.invoice_no).replace(/^0+/, '').split(/\D+/).includes(String(h.so).replace(/^0+/, ''));
    if (ten || dung) out.push({ ...x, ten, dung, diem: (dung ? 4 : 0) + (ten ? 3 : 0) + (cungSo ? 2 : 0) });
  }
  return out.sort((a, b) => b.diem - a.diem || (a.spent_on < b.spent_on ? -1 : 1));
}

// ------------------------------------------------------------------ khớp / gỡ
/** Tính lại số hóa đơn, thuế suất, tiền VAT của các khoản theo hóa đơn đang gắn. */
async function tinhLai(trx, ids) {
  for (const id of ids) {
    const k = await trx('ke_toan_hoa_don_khoan as k').join('ke_toan_hoa_don as h', 'h.id', 'k.hoa_don_id').where('k.expense_id', id).select('h.*');
    if (!k.length) continue;
    let vat = 0;
    for (const h of k) { // tiền VAT của hóa đơn chia theo số tiền từng lần trả
      const tra = await trx('ke_toan_hoa_don_khoan as k').join('expenses as x', 'x.id', 'k.expense_id').where('k.hoa_don_id', h.id).select('x.id', 'x.amount');
      vat += Number(h.thue) * tra.find((x) => x.id === id).amount / cong(tra, 'amount');
    }
    const suat = [...new Set(k.map((h) => h.thue_suat))];
    await trx('expenses').where({ id }).update({ has_invoice: true, invoice_no: k.map(so).join(', ').slice(0, 60), vat_rate: suat.length === 1 ? suat[0] : null, vat_amount: Math.max(0, Math.round(vat)), hoa_don_sheet_ok: false, updated_at: new Date() });
  }
}
async function khop(hid, ids) {
  await db.transaction(async (trx) => {
    for (const id of ids) {
      const x = await trx('expenses').where({ id }).first(); if (!x) continue;
      const cu = await trx('ke_toan_hoa_don_khoan').where({ expense_id: id }).first();
      const truoc = cu ? cu.truoc : JSON.stringify({ has_invoice: !!x.has_invoice, invoice_no: x.invoice_no, vat_rate: x.vat_rate, vat_amount: x.vat_amount });
      await trx('ke_toan_hoa_don_khoan').insert({ hoa_don_id: hid, expense_id: id, truoc }).onConflict(['hoa_don_id', 'expense_id']).ignore();
    }
    await trx('ke_toan_hoa_don').where({ id: hid }).update({ status: 'khop', chon: null });
    const moi = (await trx('ke_toan_hoa_don_khoan').where({ hoa_don_id: hid }).select('expense_id')).map((k) => k.expense_id);
    await tinhLai(trx, moi);
  });
}
async function go(hid) {
  await db.transaction(async (trx) => {
    const k = await trx('ke_toan_hoa_don_khoan').where({ hoa_don_id: hid });
    await trx('ke_toan_hoa_don_khoan').where({ hoa_don_id: hid }).del();
    await trx('ke_toan_hoa_don').where({ id: hid }).update({ status: 'cho', chon: null });
    for (const x of k) {
      if (await trx('ke_toan_hoa_don_khoan').where({ expense_id: x.expense_id }).first()) await tinhLai(trx, [x.expense_id]);
      else await trx('expenses').where({ id: x.expense_id }).update({ ...JSON.parse(x.truoc || '{}'), hoa_don_sheet_ok: false, updated_at: new Date() });
    }
  });
}

/** Chữ ở cột "Đối soát hóa đơn" của khoản đã khớp. Bắt đầu bằng "Đã hóa đơn" thì Sheet tô xanh. */
async function doiSoat(eid) {
  const k = await noi([eid]); if (!k.length) return { chu: '', link: '', ds: [] };
  const hids = [...new Set(k.map((h) => h.hoa_don_id))];
  const tra = await db('expenses').whereIn('id', db('ke_toan_hoa_don_khoan').whereIn('hoa_don_id', hids).select('expense_id')).select('amount');
  const lech = cong(k, 'tong') - cong(tra, 'amount');
  const chuTT = lech > SAI ? `Đã hóa đơn, còn phải trả ${money(lech)}` : lech < -SAI ? `Hóa đơn còn thiếu ${money(-lech)}` : 'Đã hóa đơn';
  return { chu: chuTT, link: k.map((h) => h.link).filter(Boolean)[0] || '', ds: k.map((h) => ({ so: so(h), link: h.link || '' })) };
}

/** Gửi thông tin hóa đơn của các khoản vừa đổi sang Google Sheet. */
async function dayLenSheet() {
  const ds = await db('expenses').where({ source: 'telegram', sheet_ok: true, hoa_don_sheet_ok: false }).orderBy('id').limit(100);
  if (!ds.length) return { ok: true, so: 0 };
  const hoaDon = [];
  for (const x of ds) { const s = await doiSoat(x.id); hoaDon.push({ ma: x.id, coHoaDon: !!x.has_invoice, thueSuat: x.has_invoice && x.vat_rate != null ? `${x.vat_rate}%` : '', soHoaDon: x.invoice_no || '', doiSoat: s.chu, link: s.link, cacHD: s.ds }); }
  const r = await require('./ke-toan-sheet').post({ hoaDon });
  if (r && r.ok && r.hoaDon != null) { await db('expenses').whereIn('id', ds.map((x) => x.id)).update({ hoa_don_sheet_ok: true }); return { ok: true, so: ds.length }; }
  return { ok: false, chuaKetNoi: r && r.chuaKetNoi, loi: (r && r.loi) || 'mã trên Google Sheet là bản cũ, cần dán bản mới' };
}
const dayLen = () => dayLenSheet().catch((err) => ({ ok: false, loi: err.message })).then((r) => { if (!r.ok && !r.chuaKetNoi) console.error('[hóa đơn] ghi Sheet lỗi:', r.loi); return r; });

// ------------------------------------------------------------------ thẻ trong Telegram
const dongHD = (h) => [`🏪 <b>${e(h.ben_ban)}</b>`, `💵 <b>${money(Number(h.tong))}</b> (VAT ${money(Number(h.thue))}) · số ${e(so(h))} · ngày ${dmy(h.ngay)}`,
  ...(h.mat_hang ? [`📄 ${e(h.mat_hang)}`] : []), ...(h.link ? [`🔗 <a href="${e(h.link)}">Xem hóa đơn</a>`] : []), ...(h.canh_bao ? [`⚠️ <b>${e(h.canh_bao)}</b>`] : [])];
const dongKhoan = (x) => `#${x.id} · ${dmy(x.spent_on).slice(0, 5)} · ${money(x.amount)} · ${e(String(x.note || x.supplier || '').slice(0, 60))}`;

async function theHD(h) {
  if (h.status === 'khop') {
    const ds = await db('expenses').whereIn('id', db('ke_toan_hoa_don_khoan').where({ hoa_don_id: h.id }).select('expense_id')).orderBy('spent_on');
    const st = ds.length ? await doiSoat(ds[0].id) : { chu: '' };
    return { text: [`✅ <b>Đã khớp hóa đơn</b>`, ...dongHD(h), '', 'Khoản đã chuyển:', ...ds.map((x) => `• ${dongKhoan(x)}`), ...(st.chu !== 'Đã hóa đơn' ? [`⚠️ ${e(st.chu)}`] : [])].join('\n'),
      kb: { inline_keyboard: [[{ text: '↩️ Khớp nhầm, gỡ ra', callback_data: `kt:hd:go:${h.id}` }]] } };
  }
  if (h.status === 'bo') return { text: ['🗑 <b>Đã bỏ hóa đơn này</b>', ...dongHD(h)].join('\n'), kb: { inline_keyboard: [] } };
  const uv = (await ungVien(h)).slice(0, 6); const chon = new Set(JSON.parse(h.chon || '[]'));
  const da = uv.filter((x) => chon.has(x.id));
  const text = ['🧾 <b>Hóa đơn mới, chưa khớp khoản nào</b>', ...dongHD(h), '',
    uv.length ? 'Hóa đơn này của khoản nào? Bấm chọn (trả nhiều lần thì chọn nhiều khoản), rồi bấm Khớp.' : 'Trong sổ chưa có khoản nào giống. Khi ghi khoản chuyển tiền đúng số tiền, bot tự khớp.',
    ...(da.length ? [`Đang chọn: <b>${money(cong(da, 'amount'))}</b> / ${money(Number(h.tong))}`] : [])].join('\n');
  const kb = uv.map((x) => [{ text: `${chon.has(x.id) ? '☑️' : '⬜'} ${dmy(x.spent_on).slice(0, 5)} · ${money(x.amount)} · ${String(x.note || x.supplier || '').slice(0, 28)}`, callback_data: `kt:hd:t:${h.id}:${x.id}` }]);
  kb.push([...(uv.length ? [{ text: '✅ Khớp', callback_data: `kt:hd:ok:${h.id}` }] : []), { text: '❌ Không phải của công ty', callback_data: `kt:hd:bo:${h.id}` }]);
  return { text, kb: { inline_keyboard: kb } };
}
const guiThe = async (h) => { const t = await theHD(h); return notify.telegram(t.text, null, { topic: 'ketoan', reply_markup: t.kb, disable_web_page_preview: true }); };

/** Tự khớp nếu chắc chắn. → true nếu đã khớp. */
async function tuKhop(h) {
  if (h.canh_bao) return false;
  const chac = (await ungVien(h)).filter((x) => x.dung && x.ten);
  if (chac.length !== 1) return false;
  await khop(h.id, [chac[0].id]);
  return true;
}

/** Nhận 1 file XML. → { moi, trung, khop, boQua } */
async function nhanXml(xml, link = '') {
  const x = docXml(xml);
  if (!x) return { boQua: 'không phải hóa đơn' };
  if (x.mst_ban === MST) return { boQua: 'hóa đơn công ty mình bán ra' };
  const cu = await db('ke_toan_hoa_don').where({ khoa: x.khoa }).first();
  if (cu) { if (!cu.link && link) await db('ke_toan_hoa_don').where({ id: cu.id }).update({ link }); return { trung: true, id: cu.id }; }
  await db('ke_toan_hoa_don').insert({ ...x, link: link || null });
  const h = await db('ke_toan_hoa_don').where({ khoa: x.khoa }).first();
  const ok = await tuKhop(h);
  console.log(`[hóa đơn] nhận ${x.khoa} ${x.tong}${ok ? ' · tự khớp' : ' · chờ chọn'}`);
  await guiThe(ok ? { ...h, status: 'khop' } : h).catch((err) => console.error('[hóa đơn] gửi Telegram lỗi:', err.message));
  if (ok) await dayLen();
  return { moi: true, khop: ok, id: h.id };
}

/** 1 thư từ email nhận hóa đơn. */
async function nhanThu({ id, tu: nguoiGui, tieuDe, xml = [], link = '' }) {
  const kq = [];
  for (const s of xml.slice(0, 20)) kq.push(await nhanXml(String(s), link));
  if (kq.some((k) => k.moi || k.trung || k.boQua === 'hóa đơn công ty mình bán ra')) return kq;
  // Thư nói về hóa đơn mà không có file XML → báo 1 lần để người xem, không đoán số
  const khoa = `mail:${String(id).slice(0, 100)}`;
  if (await db('ke_toan_hoa_don').where({ khoa }).first()) return kq;
  await db('ke_toan_hoa_don').insert({ khoa, ben_ban: String(nguoiGui || '').slice(0, 200), mat_hang: String(tieuDe || '').slice(0, 300), link: link || null, status: 'thu' });
  await notify.telegram(['📧 <b>Có thư về hóa đơn nhưng không kèm file XML</b>, bot chưa đọc được.', `Từ: ${e(nguoiGui)}`, `Tiêu đề: ${e(tieuDe)}`, ...(link ? [`🔗 <a href="${e(link)}">Xem file</a>`] : []),
    '', 'Xin nhà cung cấp gửi file XML, hoặc tự ghi: <code>/hoadon 25 0000123 8</code> (khoản #25, số hóa đơn, thuế 8%).'].join('\n'), null, { topic: 'ketoan', disable_web_page_preview: true }).catch(() => {});
  return [...kq, { thu: true }];
}

/** Vừa ghi 1 khoản chi mới: có hóa đơn đang chờ khớp chắc chắn thì khớp luôn. */
async function sauKhiGhi(eid) {
  for (const h of await db('ke_toan_hoa_don').where({ status: 'cho' }).orderBy('id')) {
    if (h.canh_bao) continue;
    const chac = (await ungVien(h)).filter((x) => x.dung && x.ten);
    if (chac.length !== 1 || chac[0].id !== eid) continue;
    await khop(h.id, [eid]); await guiThe({ ...h, status: 'khop' }).catch(() => {}); await dayLen();
    return true;
  }
  return false;
}

async function onCallback(cb) {
  const m = /^kt:hd:(t|ok|bo|go):(\d+)(?::(\d+))?$/.exec(cb.data); if (!m) return 'Lệnh không hợp lệ.';
  const h = await db('ke_toan_hoa_don').where({ id: m[2] }).first(); if (!h) return 'Không thấy hóa đơn này.';
  const act = m[1]; let nhac = '';
  if (act === 'go') { if (h.status === 'khop') { await go(h.id); await dayLen(); } nhac = 'Đã gỡ.'; }
  else if (h.status !== 'cho') nhac = h.status === 'khop' ? 'Hóa đơn này đã khớp.' : 'Hóa đơn này đã bỏ.';
  else if (act === 'bo') { await db('ke_toan_hoa_don').where({ id: h.id }).update({ status: 'bo' }); nhac = 'Đã bỏ.'; }
  else {
    const chon = new Set(JSON.parse(h.chon || '[]'));
    if (act === 't') { const id = Number(m[3]); if (!chon.delete(id)) chon.add(id); await db('ke_toan_hoa_don').where({ id: h.id }).update({ chon: JSON.stringify([...chon]) }); }
    else {
      const ids = (await ungVien(h)).map((x) => x.id).filter((id) => chon.has(id));
      if (!ids.length) return 'Bấm chọn khoản đã chuyển tiền trước đã.';
      await khop(h.id, ids); const r = await dayLen(); nhac = r.ok || r.chuaKetNoi ? 'Đã khớp.' : 'Đã khớp, nhưng chưa ghi được sang Google Sheet.';
    }
  }
  const t = await theHD(await db('ke_toan_hoa_don').where({ id: h.id }).first());
  await notify.tgApi('editMessageText', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, text: t.text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: t.kb })
    .catch((err) => { if (!/not modified/i.test(err.message)) throw err; });
  return nhac;
}

/** /hoadon: khoản chưa có hóa đơn + hóa đơn chưa thấy trả tiền · /hoadon 25 0000123 8: tự ghi hóa đơn cho khoản #25. */
async function lenh(args) {
  const m = /^#?(\d+)\s+(\S{1,40})(?:\s+(\d{1,2})\s*%?)?$/.exec(String(args || '').trim());
  if (m) {
    const x = await db('expenses').where({ id: m[1] }).first();
    if (!x || !LOAI_CO_HD.includes(x.loai)) return `Không thấy khoản chi #${m[1]}.`;
    if ((await noi([x.id])).length) return `Khoản #${x.id} đã khớp hóa đơn số ${e(x.invoice_no)}.`;
    const suat = m[3] === undefined ? (x.vat_rate ?? 8) : Number(m[3]);
    if (![0, 5, 8, 10].includes(suat)) return 'Thuế suất chỉ có 0, 5, 8 hoặc 10.';
    await db('expenses').where({ id: x.id }).update({ has_invoice: true, invoice_no: m[2], vat_rate: suat, vat_amount: Math.round(x.amount * suat / (100 + suat)), hoa_don_sheet_ok: false, updated_at: new Date() });
    const r = await dayLen();
    return `✅ Khoản #${x.id} ${money(x.amount)}: hóa đơn số <b>${e(m[2])}</b>, thuế ${suat}%.${r.ok || r.chuaKetNoi ? '' : `\n⚠️ Chưa ghi được sang Google Sheet: ${e(r.loi)}`}`;
  }
  if (String(args || '').trim()) return 'Ví dụ: <code>/hoadon 25 0000123 8</code> (khoản #25, số hóa đơn, thuế 8%). Gõ <code>/hoadon</code> để xem khoản nào còn thiếu hóa đơn.';
  const thieu = await db('expenses').whereIn('loai', LOAI_CO_HD).where('has_invoice', false).where('spent_on', '<=', todayVN()).orderBy('amount', 'desc');
  const cho = await db('ke_toan_hoa_don').where({ status: 'cho' }).orderBy('ngay');
  const L = [`🧾 <b>Chưa có hóa đơn: ${thieu.length} khoản · ${money(cong(thieu, 'amount'))}</b>`, ...thieu.slice(0, 20).map((x) => `• ${dongKhoan(x)}`)];
  if (thieu.length > 20) L.push(`… và ${thieu.length - 20} khoản nhỏ hơn.`);
  L.push('', `📥 <b>Hóa đơn chưa khớp khoản nào: ${cho.length}</b>`, ...cho.slice(0, 15).map((h) => `• ${dmy(h.ngay).slice(0, 5)} · ${money(Number(h.tong))} · ${e(h.ben_ban)} · số ${e(so(h))}`));
  L.push('', 'Tự ghi hóa đơn cho 1 khoản: <code>/hoadon 25 0000123 8</code>');
  return L.join('\n');
}

module.exports = { MST, docXml, giongTen, ungVien, nhanXml, nhanThu, sauKhiGhi, onCallback, lenh, doiSoat, dayLenSheet };
