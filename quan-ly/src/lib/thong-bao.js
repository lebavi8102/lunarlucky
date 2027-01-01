/** Chuông: ghi việc vừa làm (nhập hàng, đơn mới, thu chi) và đẩy lên điện thoại. Ghi hỏng thì chỉ báo ở máy chủ, không làm hỏng phiếu hay đơn vừa lưu. */
const crypto = require('crypto');
const db = require('../db');
const day = require('./day');
const { duoc, can } = require('./quyen');

const so = (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0);
// xem: có một trong các quyền này thì thấy · tien: quyền thấy số tiền (không ghi = ai thấy thông báo cũng thấy tiền) · nhom: nhóm đẩy lên điện thoại (không ghi = chỉ hiện trong chuông)
const NHOM = { giao: ['Nhắc giao hàng', '7h30 sáng, và 17h cho đơn giao ngày mai'], don: ['Đơn hàng', 'Đơn mới, đổi ngày giao, hủy, giao xong, trả hàng'], nhap: ['Nhập hàng', 'Hàng mới về chờ điền giá, ai nhập, bao nhiêu tiền'], hang: ['Hàng hóa', 'Thiếu hàng cho đơn, sắp hết, hết hạn'], no: ['Khách chưa trả đủ', 'Giao xong 3 ngày mà còn nợ'], may: ['Sao lưu số liệu', 'Hai ngày liền không sao lưu được'] };
const LOAI = {
  nhap: { xem: ['phieu', 'ncc'], tien: ['von', 'ncc'], nhom: 'nhap', hinh: 'truck' },
  nhap_le: { xem: ['phieu'], tien: ['von'], nhom: 'nhap', hinh: 'truck' }, // không có nhà cung cấp: kế toán không có trang nào thấy phiếu này
  nhap_cho: { xem: ['kho'], nhom: 'nhap', hinh: 'truck' }, // người nhận hàng vừa ghi, chờ điền giá
  don: { xem: ['don'], nhom: 'don', hinh: 'bag' },
  giao: { xem: ['don'], tien: ['kho'], nhom: 'giao', hinh: 'calendar' }, // tien ở đây là phần còn thiếu, chưa đóng: ai xem được kho mới thấy
  hang: { xem: ['kho'], nhom: 'hang', hinh: 'box' }, no: { xem: ['don'], nhom: 'no', hinh: 'clock' }, vat: { xem: ['ncc'], hinh: 'file' },
  thu: { xem: ['don'], hinh: 'wallet' }, ncc: { xem: ['ncc'], hinh: 'building' }, quy: { xem: ['quy'], hinh: 'wallet' },
  may: { xem: ['chu'], nhom: 'may', hinh: 'cloud' }, // việc của phần mềm, chỉ chủ thấy
};
const co = (u, ds) => ds.some((q) => duoc(u, q));
const duocXem = (u) => Object.keys(LOAI).filter((k) => co(u, LOAI[k].xem));
/** Thông báo theo đúng quyền người xem: không được xem giá nhập thì không có tiền, không mở được trang thì không có đường dẫn. */
const hien = (r, u) => ({ id: r.id, ten: r.ten, chu: r.chu || '', tien: r.tien && (!LOAI[r.loai].tien || co(u, LOAI[r.loai].tien)) ? r.tien : '', nguoi: r.nguoi || '', luc: r.created_at, hinh: LOAI[r.loai].hinh, href: r.href && duoc(u, can('GET', r.href.split('?')[0])) ? r.href : '' });

let dangGui = Promise.resolve();
/** Việc làm sau, lần lượt, không bắt người bấm Lưu chờ. */
const sau = (f) => { dangGui = dangGui.then(f).catch((e) => console.error('[thông báo]', e.message)); return dangGui; };
const cat = (s, n) => String(s || '').slice(0, n) || null;
const dongMoi = (loai, { ten, chu, tien, href, by }) => ({ loai, ten: cat(ten, 200), chu: cat(chu, 300), tien: cat(tien, 200), href: cat(href, 120), nguoi: cat(by, 80), created_at: new Date() });
async function ghi(loai, d) {
  try {
    const row = dongMoi(loai, d);
    const [id] = await db('thong_bao').insert(row);
    if (LOAI[loai].nhom) sau(() => dayDi([{ ...row, id }]));
    if (id % 200 === 0) await db('thong_bao').where('id', '<', id - 1000).del();
  } catch (e) { console.error('[thông báo]', e.message); }
}
/** Ghi nhiều việc vào chuông nhưng mỗi máy chỉ kêu một lần. gop(các việc người đó được xem) → { ten, chu } */
async function ghiGop(rows, gop) {
  if (!rows.length) return; const ds = []; for (const x of [...rows].reverse()) { const row = dongMoi(x.loai, x); const [id] = await db('thong_bao').insert(row); ds.unshift({ ...x, ...row, id }); } // ghi ngược để việc gấp nhất nằm trên cùng trong chuông
  sau(() => dayDi(ds, gop));
}
const tat = (u) => String(u.tb_tat || '').split(',').filter(Boolean);
async function dayDi(ds, gop) {
  const may = await db('may_nhan as m').join('users as u', 'u.id', 'm.user_id').whereRaw('u.phien = m.phien').select('m.id as may', 'm.noi', 'm.p256dh', 'm.auth', 'u.*');
  await Promise.all(may.map(async (m) => {
    const bo = tat(m); const cua = ds.filter((r) => co(m, LOAI[r.loai].xem) && !bo.includes(LOAI[r.loai].nhom)).map((r) => ({ ...r, ...hien(r, m) })); if (!cua.length) return;
    const [h] = cua; const tin = cua.length > 1 ? { ...gop(cua), href: '/thong-bao' } : { ten: h.ten, chu: [h.tien, h.chu, h.nguoi && `${h.nguoi} ghi`].filter(Boolean).join('\n'), href: h.href || '/thong-bao' };
    if (await day.gui(m, { ...tin, chu: tin.chu.slice(0, 1000) }) === 'mat') await db('may_nhan').where({ id: m.may }).del();
  }));
}
/** Các nhóm người này được chọn: [{ ma, ten, chu, bat }] */
const nhomCua = (u) => Object.entries(NHOM).filter(([ma]) => Object.values(LOAI).some((l) => l.nhom === ma && co(u, l.xem))).map(([ma, [ten, chu]]) => ({ ma, ten, chu, bat: !tat(u).includes(ma) }));
async function datNhom(u, ma, bat) {
  if (!nhomCua(u).some((n) => n.ma === ma)) return false; const ds = new Set(tat(u)); if (bat) ds.delete(ma); else ds.add(ma);
  await db('users').where({ id: u.id }).update({ tb_tat: [...ds].join() }); return true;
}

const dem = async (u) => Number((await db('thong_bao').whereIn('loai', duocXem(u)).where('id', '>', u.tb_doc).count({ n: '*' }).first()).n);
/** 100 thông báo gần nhất; moi: chưa xem. Xem xong thì coi như đã đọc hết. */
async function danhSach(u) {
  const ds = (await db('thong_bao').whereIn('loai', duocXem(u)).orderBy('id', 'desc').limit(100)).map((r) => ({ ...hien(r, u), moi: r.id > u.tb_doc }));
  if (ds.length && ds[0].moi) await db('users').where({ id: u.id }).where('tb_doc', '<', ds[0].id).update({ tb_doc: ds[0].id }); return ds;
}

const maMay = (noi) => crypto.createHash('sha256').update(noi).digest('hex');
/** Nhớ máy này của người đang đăng nhập. Máy đổi người dùng thì chuyển sang người mới. → mã máy hoặc null */
async function nhanMay(u, d) {
  const x = day.soat(d); if (!x) return null; const khoa = maMay(x.noi);
  await db('may_nhan').insert({ ...x, khoa, user_id: u.id, phien: u.phien, created_at: new Date() }).onConflict('khoa').merge(['user_id', 'phien', 'p256dh', 'auth']); return khoa;
}
const boMay = (khoa) => (khoa ? db('may_nhan').where({ khoa }).del() : 0);
async function guiThu(u, khoa) {
  const m = khoa && await db('may_nhan').where({ khoa, user_id: u.id }).first(); if (!m) return 'mat';
  const r = await day.gui(m, { ten: 'Lunar Lucky', chu: 'Máy này đã nhận được thông báo.', href: '/thong-bao' }); if (r === 'mat') await boMay(khoa); return r;
}
module.exports = { ghi, ghiGop, sau, nhomCua, datNhom, so, dem, danhSach, nhanMay, boMay, guiThu, xong: () => dangGui };
