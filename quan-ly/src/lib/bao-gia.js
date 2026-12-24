/** Báo giá: lập, sửa, hủy, chốt thành đơn. Giá trên báo giá là giá đã hứa với khách nên đơn lấy đúng giá đó. */
const db = require('../db');
const { todayVN, normalizePhone, ymd } = require('./format');
const { laNgay } = require('./ky');
const { taoDon, TINH, laSoDt, chu } = require('./don-moi');

const MAC_DINH = {
  phu_de: 'Quà Tết doanh nghiệp', don_vi: 'Hộp', hieu_luc: 10, kieu: 'gop', gom_vat: true,
  kem_theo: 'In logo lên nắp hộp và túi · Vận chuyển đến 01 địa điểm tại Hà Nội',
  dieu_khoan: 'Đặt cọc: 50% giá trị đơn hàng khi chốt đơn.\nThanh toán còn lại: 50% còn lại thanh toán nốt sau khi nhận và bàn giao hàng.\nHoá đơn: Xuất hoá đơn VAT khi có yêu cầu.',
};
const nhieuDong = (v, n) => String(v ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean).join('\n').slice(0, n);
const hetHan = (b) => new Date(Date.parse(b.ngay) + b.hieu_luc * 86400000).toISOString().slice(0, 10);
const doc = (b) => {
  if (!b) return null; const hang = JSON.parse(b.hang); const coSl = hang.every((l) => l.sl);
  return { ...b, hang, gom_vat: !!b.gom_vat, coSl, den: hetHan(b), quaHan: b.trang_thai === 'mo' && hetHan(b) < todayVN(), sl: coSl ? hang.reduce((t, l) => t + l.sl, 0) : null, tong: coSl && b.kieu === 'gop' ? hang.reduce((t, l) => t + l.sl * l.gia, 0) : null };
};
const lay = async (id) => doc(Number(id) ? await db('bao_gia').where({ id: Number(id) }).first() : null);

/** d.hang: [{ id | 'khac', ten, sl (null: chưa rõ), gia, tp }] */
async function luu(id, d, by) {
  if (!Array.isArray(d.hang) || !d.hang.length) return { error: 'Chưa chọn mẫu nào để báo giá.' };
  if (d.hang.length > 30) return { error: 'Mỗi báo giá tối đa 30 mẫu.' };
  if (!laNgay(d.ngay)) return { error: 'Chọn ngày lập báo giá.' };
  if (!Number.isInteger(d.hieu_luc) || d.hieu_luc < 1 || d.hieu_luc > 365) return { error: 'Hiệu lực ghi từ 1 đến 365 ngày.' };
  const phone = normalizePhone(d.phone); if (phone && !laSoDt(phone)) return { error: 'Số điện thoại chưa đúng (VD: 0912 345 678).' };
  const sp = new Map((await db('products').where({ loai: 'hop' }).whereIn('id', d.hang.map((l) => l.id).filter(Number.isInteger)).select('id', 'name')).map((p) => [p.id, p])); const hang = [];
  for (const l of d.hang) {
    const p = l.id === 'khac' ? { id: null, name: chu(l.ten, 200) } : sp.get(l.id);
    if (!p) return { error: 'Có mẫu không còn trong danh sách, chọn lại.' }; if (!p.name) return { error: 'Gõ tên cho dòng "Mẫu khác".' };
    if (l.sl != null && (!Number.isInteger(l.sl) || l.sl < 1 || l.sl > 10000)) return { error: `Số lượng "${p.name}" không hợp lệ.` };
    if (!Number.isInteger(l.gia) || l.gia < 1000 || l.gia > 100000000) return { error: `Đơn giá "${p.name}" không hợp lệ.` };
    hang.push({ id: p.id, ten: p.name, sl: l.sl ?? null, gia: l.gia, tp: nhieuDong(l.tp, 1500) });
  }
  if (hang.some((l) => l.sl) && hang.some((l) => !l.sl)) return { error: 'Ghi số lượng cho mọi mẫu, hoặc để trống hết nếu khách chưa chốt số lượng.' };
  if (hang.reduce((t, l) => t + (l.sl || 0) * l.gia, 0) > 2000000000) return { error: 'Tổng tiền quá lớn, kiểm tra lại số lượng và đơn giá.' };
  const row = { khach: chu(d.khach, 120) || null, phone: phone || null, address: chu(d.address, 300) || null, province: TINH.includes(d.province) ? d.province : 'Hà Nội', ngay: d.ngay, hieu_luc: d.hieu_luc, phu_de: chu(d.phu_de, 80) || null, don_vi: chu(d.don_vi, 20) || 'Hộp',
    kieu: d.kieu === 'chon' ? 'chon' : 'gop', gom_vat: !!d.gom_vat, hang: JSON.stringify(hang), kem_theo: chu(d.kem_theo, 500) || null, quy_cach: nhieuDong(d.quy_cach, 1500) || null, dieu_khoan: nhieuDong(d.dieu_khoan, 3000) || null, note: chu(d.note, 500) || null };
  if (id) return (await db('bao_gia').where({ id, trang_thai: 'mo' }).update(row)) ? { id } : { error: 'Báo giá này đã chốt hoặc đã hủy, chép thành báo giá mới để sửa.' };
  return db.transaction(async (trx) => {
    const [moi] = await trx('bao_gia').insert({ ...row, code: `tam-${require('crypto').randomUUID().slice(0, 24)}`, created_by: by || null }); const code = `BG${String(moi).padStart(6, '0')}`;
    await trx('bao_gia').where({ id: moi }).update({ code }); return { id: moi, code };
  });
}

/** Khách đồng ý → tạo đơn. hang: [{ i: dòng thứ mấy trên báo giá, sl }]. Bấm 2 lần chỉ ra 1 đơn; đơn cũ đã hủy thì chốt lại được. */
async function chot(id, { hang, ten, dt, dc, tinh, ngay, tra, cach }, by) {
  const b = await lay(id); if (!b) return { error: 'Không tìm thấy báo giá.' }; if (b.trang_thai === 'huy') return { error: 'Báo giá đã hủy, mở lại trước khi chốt.' };
  const cu = b.order_id; if (cu && (await db('orders').where({ id: cu }).first('status'))?.status !== 'cancelled') return { error: 'Báo giá này đã thành đơn rồi.', orderId: cu };
  const ds = hang.filter((l) => l.sl !== 0); if (!ds.length) return { error: 'Ghi số lượng khách chốt.' }; if (ds.some((l) => !b.hang[l.i])) return { error: 'Mẫu không có trong báo giá.' };
  return taoDon({ hang: ds.map((l) => { const x = b.hang[l.i]; return { id: x.id ?? 'khac', ten: x.ten, sl: l.sl, gia: x.gia }; }), banNgay: false, ten, dt, dc, tinh, ngay, ghiChu: [`Theo báo giá ${b.code}`, b.note].filter(Boolean).join('. '), giam: 0, ship: 0, tra, cach }, by,
    async (trx, orderId) => ((await trx('bao_gia').where({ id }).whereNot('trang_thai', 'huy').where((q) => (cu ? q.where({ order_id: cu }) : q.whereNull('order_id'))).update({ order_id: orderId, trang_thai: 'chot' })) ? null : 'Báo giá này vừa được chốt thành đơn rồi.'));
}
const doi = async (id, tu, den) => ((await db('bao_gia').where({ id, trang_thai: tu }).update({ trang_thai: den })) ? {} : { error: 'Báo giá đã đổi trạng thái, xem lại.' });

/** Thành phần gõ sẵn cho từng mẫu: lấy từ báo giá gần nhất, chưa có thì từ công thức hộp. */
async function thanhPhan() {
  const map = new Map();
  for (const r of await db('cong_thuc as c').join('products as m', 'm.id', 'c.mon_id').orderBy('c.id').select('c.product_id', 'c.qty', 'm.name', 'm.don_vi')) map.set(r.product_id, [...(map.get(r.product_id) || []), r.qty > 1 ? `${r.name} x ${r.qty}${r.don_vi ? ` ${r.don_vi}` : ''}` : r.name]);
  const kq = new Map([...map].map(([id, ds]) => [id, ds.join('\n')])); const daCo = new Set();
  for (const b of await db('bao_gia').orderBy('id', 'desc').limit(200).select('hang')) for (const l of JSON.parse(b.hang)) if (l.id && l.tp && !daCo.has(l.id)) { daCo.add(l.id); kq.set(l.id, l.tp); }
  return kq;
}
const TT = { mo: 'Chờ khách trả lời', chot: 'Đã thành đơn', huy: 'Đã hủy' };
const tenTT = (b) => (b.quaHan ? 'Quá hạn' : TT[b.trang_thai]);
/** "Nhãn: nội dung" mỗi dòng → [[nhãn, nội dung]] */
const cap = (v) => String(v || '').split('\n').filter(Boolean).map((s) => { const m = /^([^:]{1,40}):\s*(.+)$/.exec(s); return m ? [m[1], m[2]] : ['', s]; });

module.exports = { MAC_DINH, lay, luu, chot, huy: (id) => doi(id, 'mo', 'huy'), moLai: (id) => doi(id, 'huy', 'mo'), doc, thanhPhan, tenTT, cap, ymd };
