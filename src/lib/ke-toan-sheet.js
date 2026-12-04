/**
 * Ghi mỗi khoản bot kế toán đã ✅ Lưu sang Google Sheet "Thu chi Lunar Lucky" (trang Nhập thu chi) để chủ shop đối chiếu.
 * Sheet nhận qua Apps Script (scripts/google-sheet-ke-toan.gs) — kết nối bằng lệnh /ketnoisheet URL KHÓA.
 * Ảnh hóa đơn được Apps Script lưu vào Drive "Chứng từ Lunar Lucky", link ghi ở cột Ghi chú.
 */
const db = require('../db');
const settings = require('./settings');

// nhóm của bot → nhóm trong file Sheet (trang Danh mục)
const NHOM_CHI = {
  'Phí vận chuyển thực trả': 'Ship, vận chuyển',
  'Bao bì, hộp, thiệp': 'Hộp, giỏ, phụ kiện',
  'Quảng cáo (Facebook, Zalo...)': 'Quảng cáo',
  'Hosting & phần mềm': 'Chi khác',
  'Nhân công': 'Lương',
  'Lương, thưởng': 'Lương',
  'Phí ngân hàng / SePay': 'Nộp thuế khác, phí',
  'Kế toán, dịch vụ, pháp lý': 'Kế toán, dịch vụ',
  'Mặt bằng, điện nước': 'Mặt bằng, điện nước',
  'Thuế, phí khác': 'Nộp thuế khác, phí',
  'Khác': 'Chi khác',
};

function toRow(x) {
  const loai = x.loai || 'chi_phi';
  const thu = ['gop_von', 'thu_khac'].includes(loai);
  const nhom = loai === 'chi_phi' ? NHOM_CHI[x.category] || 'Chi khác'
    : loai === 'nhap_hang' ? 'Nhập hàng'
    : loai === 'nop_thue' ? (x.category === 'Thuế VAT' ? 'Nộp thuế VAT' : 'Nộp thuế khác, phí')
    : loai === 'gop_von' ? 'Góp vốn'
    : loai === 'rut_tien' ? 'Tạm ứng'
    : 'Thu khác';
  const ai = `${x.paid_by || ''} ${x.created_by || ''}`;
  const nguoi = /huy[eề]n/i.test(ai) ? 'Huyền' : /v[ĩi]\b/i.test(ai) ? 'Vĩ' : 'Khác';
  return {
    ma: x.id, ngay: x.spent_on, thuChi: thu ? 'Thu' : 'Chi', nhom, noiDung: x.note || x.category, soTien: Number(x.amount),
    nguoi, taiKhoan: x.account || 'TK công ty', coHoaDon: !!x.has_invoice, thueSuat: x.has_invoice && x.vat_rate != null ? `${x.vat_rate}%` : '',
    soHoaDon: x.invoice_no || '', ncc: x.supplier || '', ghiChu: x.created_by ? `ghi bởi ${x.created_by}` : '',
  };
}

async function cfg() {
  const s = await settings.all();
  return { url: String(s.ke_toan_sheet_url || '').trim(), key: String(s.ke_toan_sheet_key || '').trim() };
}

async function post(body) {
  const { url, key } = await cfg();
  if (!url || !key) return { ok: false, chuaKetNoi: true };
  // Apps Script trả 302 sang googleusercontent → fetch tự theo
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, khoa: key }), redirect: 'follow', signal: AbortSignal.timeout(45000) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { ok: false, loi: `Sheet trả về không đúng (${r.status}) — kiểm tra lại link triển khai Apps Script` }; }
}

async function ping() { return post({ ping: true }); }

/** Gửi 1 khoản (id trong expenses) sang Sheet. */
async function push(id) {
  const x = await db('expenses').where({ id }).first();
  if (!x) return { ok: false, loi: 'Không thấy khoản' };
  let anh = null;
  if (x.receipt_id) {
    const i = await db('ke_toan_chung_tu').where({ id: x.receipt_id }).first();
    if (i) anh = { base64: Buffer.from(i.data).toString('base64'), mime: i.mime, ten: `chungtu_${x.id}_${x.spent_on}.${i.mime.split('/')[1].replace('jpeg', 'jpg')}` };
  }
  const r = await post({ dong: toRow(x), anh });
  if (r && r.ok) await db('expenses').where({ id }).update({ sheet_ok: true });
  return r;
}

/** Gửi lại các khoản bot đã ghi nhưng chưa sang được Sheet. */
async function syncPending(limit = 30) {
  const rows = await db('expenses').where({ source: 'telegram' }).andWhere((q) => q.where('sheet_ok', false).orWhereNull('sheet_ok')).orderBy('id').limit(limit).select('id');
  let ok = 0; let loi = '';
  for (const r of rows) {
    const k = await push(r.id).catch((err) => ({ ok: false, loi: err.message }));
    if (k.ok) ok++; else { loi = k.chuaKetNoi ? 'chưa kết nối Sheet' : k.loi; break; }
  }
  return { tong: rows.length, ok, loi };
}

module.exports = { toRow, ping, push, syncPending, cfg, NHOM_CHI };
