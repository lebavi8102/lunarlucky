/**
 * Nhà cung cấp (23/12/2026). Nợ cần trả = nợ đầu + tiền các phiếu nhập − tiền đã trả.
 * Tiền đã trả nằm ở expenses (loai nhap_hang) nên vào thẳng sổ quỹ, không trừ lãi lần 2.
 */
const db = require('../db');
const { todayVN, slugify, toDate } = require('./format');
const tb = require('./thong-bao');

const ngayVN = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(toDate(d));
const maNcc = (id) => `NCC${String(id).padStart(6, '0')}`;

/** Tất cả nhà cung cấp kèm phiếu nhập, các lần trả, tổng mua, nợ. */
async function danhSach() {
  const [ncc, phieu, chi] = await Promise.all([
    db('nha_cung_cap').orderBy('id', 'desc'), db('phieu_nhap').whereNotNull('ncc_id').orderBy('id', 'desc'),
    db('expenses').where({ loai: 'nhap_hang' }).orderBy('spent_on', 'desc').orderBy('id', 'desc'),
  ]);
  const list = ncc.map((n) => ({ ...n, ma: maNcc(n.id), khoa: slugify(n.ten), phieu: [], tra: [], tongMua: 0, daTra: 0 }));
  const byId = new Map(list.map((n) => [n.id, n]));
  for (const p of phieu) {
    const n = byId.get(p.ncc_id);
    const canTra = p.tien_hang - p.giam;
    n.phieu.push({ ...p, canTra });
    if (!p.da_huy) n.tongMua += canTra;
  }
  for (const x of chi) {
    const n = byId.get(x.ncc_id);
    if (n) { n.tra.push(x); n.daTra += Number(x.amount); }
  }
  for (const n of list) n.no = Number(n.no_dau) + n.tongMua - n.daTra;
  return list;
}

/** Mã số thuế: 10 số, chi nhánh thêm 3 số (0100000001-001). '' = không ghi, null = sai. */
const docMst = (v) => { const s = String(v || '').replace(/\D/g, ''); return !s && !String(v || '').trim() ? '' : s.length === 10 ? s : s.length === 13 ? `${s.slice(0, 10)}-${s.slice(10)}` : s.length === 12 ? s : null; };

async function luu(id, { ten, phone, address, note, noDau, mst }, by) {
  const s = (v, n) => String(v || '').trim().slice(0, n) || null;
  const row = { ten: s(ten, 120), phone: s(phone, 30), address: s(address, 300), note: s(note, 200), no_dau: noDau };
  if (mst !== undefined) { row.mst = docMst(mst); if (row.mst === null) return { error: 'Mã số thuế phải có 10 hoặc 13 số.' }; row.mst = row.mst || null; }
  if (!row.ten) return { error: 'Ghi tên nhà cung cấp.' };
  if (!Number.isInteger(noDau) || noDau < 0 || noDau > 2000000000) return { error: 'Nợ đầu không hợp lệ.' };
  const co = await db('nha_cung_cap').select('id', 'ten');
  if (co.some((n) => n.id !== id && slugify(n.ten) === slugify(row.ten))) return { error: `Đã có nhà cung cấp tên ${row.ten}.` };
  if (!id) { const [x] = await db('nha_cung_cap').insert({ ...row, created_by: by || null }); return { id: typeof x === 'object' ? x.id : x }; }
  return (await db('nha_cung_cap').where({ id }).update(row)) ? { id } : { error: 'Không tìm thấy nhà cung cấp.' };
}

async function xoa(id, by) {
  const n = (await danhSach()).find((x) => x.id === id);
  if (!n) return { error: 'Không tìm thấy nhà cung cấp.' };
  if (n.phieu.length || n.tra.length) return { error: 'Nhà cung cấp đã có phiếu nhập hoặc lần trả tiền, không xóa được.' };
  await db.transaction(async (trx) => { const cu = await trx('nha_cung_cap').where({ id }).first(); await trx('nha_cung_cap').where({ id }).del(); if (cu) await require('./nhat-ky').xoa(trx, { loai: 'nha_cung_cap', ten: n.ten, viec: 'Xóa nhà cung cấp', cu: { nha_cung_cap: [cu] }, by }); });
  return { ten: n.ten };
}

/** 1 dòng expenses cho tiền trả nhà cung cấp. */
const dongTra = (n, { amount, paidOn, method, note }, by) => ({
  spent_on: paidOn, loai: 'nhap_hang', category: 'Nhập hàng', amount, nguoi: n.ten, ncc_id: n.id,
  method: ['cash', 'rieng'].includes(method) ? method : 'bank', note: String(note || '').trim().slice(0, 300) || null, created_by: String(by || '').slice(0, 80) || null,
});

async function tra(id, { amount, paidOn, method, note }, by) {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 2000000000) return { error: 'Ghi số tiền trả nhà cung cấp.' };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(paidOn || '')) ? paidOn : todayVN();
  if (day > todayVN()) return { error: 'Ngày trả không được ở tương lai.' };
  const khoa = await require('./khoa-so').chan(db, day); if (khoa) return { error: khoa };
  const n = await db('nha_cung_cap').where({ id }).first();
  if (!n) return { error: 'Không tìm thấy nhà cung cấp.' };
  await db('expenses').insert(dongTra(n, { amount, paidOn: day, method, note }, by));
  const no = (await danhSach()).find((x) => x.id === id).no; await tb.ghi('ncc', { ten: `Trả nhà cung cấp: ${n.ten}`, chu: `${tb.so(amount)}, ${no > 0 ? `còn nợ ${tb.so(no)}` : 'hết nợ'}`, href: `/nha-cung-cap/${id}`, by });
  return { ten: n.ten, no };
}

module.exports = { docMst, danhSach, luu, xoa, tra, dongTra, maNcc, ngayVN };
