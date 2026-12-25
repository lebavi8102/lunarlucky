/** Tạo set quà: chọn món cho 1 giỏ × số giỏ → món nào đủ, món nào phải mua; rồi lưu thành mẫu hoặc thành đơn trong 1 lần ghi. */
const db = require('../db');
const kho = require('./kho');
const dh = require('./dong-hop');
const hang = require('./hang');
const { tenGoc } = require('./mau');
const { taoDon, chu } = require('./don-moi');

const loiND = (m) => Object.assign(new Error(m), { nguoiDung: true });
const gon = (s) => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Hàng còn tự do: đã trừ phần dành cho các đơn đang chờ, tách theo hạn sử dụng. */
async function conTuDo() {
  await kho.dongBoDon(); const nc = await dh.nhuCau(); const [bang, ct, them] = await Promise.all([kho.bang({ nghi: true, nhuCau: nc, goc: true }), dh.congThuc(), dh.hanToiThieu()]); const lo = new Map(); const dung = new Set([...ct.values()].flatMap((c) => c.ds.map((m) => m.id)));
  for (const l of nc.con) if (l.ton > 0) for (const k of l.cha ? [l.id, l.cha] : [l.id]) lo.set(k, [...(lo.get(k) || []), { han: l.han, ton: l.ton }]); // mẫu chưa chọn màu thì tính gộp mọi màu
  return { them, mon: bang.filter((h) => h.loai === 'mon' && (!h.soMau || h.ton || dung.has(h.id))).map((h) => ({ ...h, ...(h.soMau ? { name: tenGoc(h) } : {}), lo: lo.get(h.id) || [] })), mau: bang.filter((h) => h.loai === 'hop' && h.is_active && ct.has(h.id)).map((h) => ({ ...h, ct: ct.get(h.id) })) };
}

/** Món gõ mới thì thêm vào Món lẻ; trùng tên món đã có thì dùng luôn món đó. */
async function docMon(trx, mon) {
  const co = await trx('products').where({ loai: 'mon' }).select('id', 'name'); const ds = [];
  for (const m of mon) {
    let { id } = m;
    if (!id) {
      const ten = chu(m.ten, 200); if (!ten) throw loiND('Gõ tên cho món mới.');
      id = co.find((x) => gon(x.name) === gon(ten))?.id;
      if (!id) { const r = await hang.luu(null, { name: ten, loai: 'mon', don_vi: m.dv }, trx); if (r.error) throw loiND(r.error); id = r.id; co.push({ id, name: ten }); }
    }
    ds.push({ id, sl: m.sl });
  }
  return ds;
}
async function mauMoi(trx, d) {
  const ten = chu(d.ten, 200); if (!ten) throw loiND('Đặt tên cho set quà.');
  if ((await trx('products').where({ loai: 'hop' }).select('name')).some((p) => gon(p.name) === gon(ten))) throw loiND(`Đã có mẫu tên "${ten}", đặt tên khác.`);
  const r = await hang.luu(null, { name: ten, price: d.gia, nhom: 'Set tự tạo' }, trx); if (r.error) throw loiND(r.error);
  await dh.ghiCongThuc(trx, r.id, { ds: await docMon(trx, d.mon), cong: d.cong }); return r.id;
}

/** d: { ten, mau, mon: [{ id|null, ten, dv, sl }], cong, gia, sl, don }. mau: dùng mẫu có sẵn, món đổi chỉ áp dụng cho đơn này. don = null: chỉ lưu mẫu. */
async function tao(d, by) {
  if (!d.mon.length) return { error: 'Chọn món cho giỏ quà.' };
  if (d.mon.some((m) => !Number.isInteger(m.sl) || m.sl < 1 || m.sl > 1000)) return { error: 'Có món chưa ghi đúng số lượng.' };
  if (!d.don) {
    if (d.mau) return { error: 'Mẫu này đã có. Đổi tên nếu muốn lưu thành set mới.' };
    try { return { productId: await db.transaction((trx) => mauMoi(trx, d)) }; } catch (e) { if (e.nguoiDung) return { error: e.message }; throw e; }
  }
  if (!d.mau && !chu(d.ten, 200)) return { error: 'Đặt tên cho set quà.' };
  if (d.mau && !(await dh.congThuc([d.mau])).size) return { error: 'Mẫu này không còn công thức, chọn lại.' };
  return taoDon({ hang: [{ id: d.mau || 'khac', ten: d.ten, sl: d.sl, gia: d.gia }], banNgay: false, giam: 0, ship: 0, ...d.don }, by, async (trx, orderId) => {
    if (d.mau) { await dh.ghiCongThuc(trx, d.mau, { ds: await docMon(trx, d.mon), cong: d.cong, orderId }); return null; }
    const id = await mauMoi(trx, d);
    await trx('order_items').where({ order_id: orderId }).update({ product_id: id }); await dh.capNhatVon(trx, orderId, id); return null;
  });
}
module.exports = { conTuDo, tao };
