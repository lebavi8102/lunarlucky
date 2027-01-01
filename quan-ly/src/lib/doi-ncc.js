/** Đổi nhà cung cấp của phiếu nhập đã xong (31/12/2026): chỉ chuyển nợ, tiền đã trả của đúng phiếu này và hóa đơn VAT; kho và giá nhập giữ nguyên. */
const db = require('../db'); const tb = require('./thong-bao'); const { lanLuot, soat } = require('./hoa-don-vat');
const chuSo = (s) => String(s || '').replace(/\D/g, '');
const loi = (chu) => { throw Object.assign(new Error(chu), { nguoiDung: true }); };
const khoa = (q) => q.modify((s) => db.isMysql && s.forUpdate());
/** Các mã phiếu nhập nhắc trong ghi chú của một lần trả tiền. */
const cacPhieu = (note) => new Set(String(note || '').toUpperCase().match(/\bPN[0-9A-Z]{6,}\b/g) || []);

/** cu: nhà cung cấp người bấm đang nhìn thấy; phiếu đã đổi ở máy khác thì từ chối. → { cu, moi, tra: số tiền chuyển theo, chung: tiền trả chung nhiều phiếu phải giữ lại, boHd: số hóa đơn đã gỡ } */
async function doiNcc(phieu, { cu, moi }, by) {
  let r;
  try {
    r = await lanLuot(() => db.transaction(async (trx) => {
      const p = await khoa(trx('phieu_nhap').where({ phieu: String(phieu) })).first();
      if (!p || p.da_huy) loi('Phiếu này không có hoặc đã hủy.');
      const ks = require('./khoa-so'); const dong = await ks.chan(trx, ks.ngayVN(p.created_at)); if (dong) loi(dong);
      if (!p.ncc_id) loi('Phiếu này chưa ghi nhà cung cấp.');
      if (p.ncc_id !== Number(cu)) loi('Phiếu này vừa đổi nhà cung cấp ở máy khác. Xem lại rồi làm tiếp.');
      const n = await trx('nha_cung_cap').where({ id: Number(moi) || 0 }).first(); if (!n) loi('Chọn nhà cung cấp đúng của phiếu này.');
      if (n.id === p.ncc_id) loi(`Phiếu này đang ghi ${n.ten} rồi.`);
      const c = await trx('nha_cung_cap').where({ id: p.ncc_id }).first();
      let tra = 0; let chung = 0;
      for (const x of await trx('expenses').where({ loai: 'nhap_hang', ncc_id: c.id }).where('note', 'like', `%${p.phieu}%`)) {
        const m = cacPhieu(x.note); if (!m.has(p.phieu)) continue;
        if (m.size > 1) { chung += Number(x.amount); continue; }
        await trx('expenses').where({ id: x.id }).update({ ncc_id: n.id, nguoi: n.ten }); tra += Number(x.amount);
      }
      // Hóa đơn đã ghép: đúng mã số thuế của bên mới thì giữ, không thì gỡ ra để ghép lại
      let mst = chuSo(n.mst); let boHd = 0;
      for (const h of await trx('hoa_don_vat').where({ phieu: p.phieu })) {
        const m = chuSo(h.mst_ban);
        if (!mst && m && !(await trx('nha_cung_cap').whereNot({ id: n.id }).whereNotNull('mst').pluck('mst')).some((x) => chuSo(x) === m)) { mst = m; await trx('nha_cung_cap').where({ id: n.id }).update({ mst: h.mst_ban }); }
        if (m !== mst) { await trx('hoa_don_vat').where({ id: h.id }).update({ phieu: null }); boHd++; }
      }
      await trx('phieu_nhap').where({ id: p.id }).update({ ncc_id: n.id }); await soat(trx);
      return { cu: c.ten, moi: n.ten, tra, chung, boHd };
    }));
  } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  await tb.ghi('ncc', { ten: `Đổi nhà cung cấp phiếu ${phieu}`, chu: `${r.cu} → ${r.moi}`, href: `/nhap-hang/${phieu}`, by });
  return r;
}
module.exports = { doiNcc };
