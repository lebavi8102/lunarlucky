/** Lô hàng của món lẻ: 1 lô = món + nhãn lô. Nhãn lô (cột han_dung) là hạn sử dụng: 2027-10-31. Mỗi màu là một mã riêng (lib/mau.js); chỉ hàng ghi gộp nhiều màu từ trước mới còn chữ màu trong nhãn: 2027-10-31~Đỏ, xanh.
 *  So như chữ thường vẫn đúng thứ tự hạn, không có hạn thì đứng sau mọi ngày. Hết hạn trước thì dùng trước. */
const db = require('../db');
const { laNgay } = require('./ky');

/** Có hỏi hạn sử dụng lúc nhập hàng không. Chủ shop tạm tắt từ 26/12/2026: nhập hàng không hiện ô hạn, không ghi hạn vẫn nhập được. Bật lại: đặt HAN_KHI_NHAP=1. */
const HAN_NHAP = process.env.HAN_KHI_NHAP === '1';

const gonMau = (v) => { const s = String(v ?? '').normalize('NFC').replace(/[~|<>"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim().toLowerCase(); return s && s[0].toUpperCase() + s.slice(1); };
const ghep = (han, mau) => { const m = gonMau(mau); return `${han || ''}${m ? `~${m}` : ''}` || null; };
const ngay = (nhan) => (/^\d/.test(nhan || '') ? nhan.slice(0, 10) : null);
const tach = (nhan) => ({ han: ngay(nhan), mau: String(nhan || '').split('~')[1] || '' });
const hopLe = (nhan) => { const { han, mau } = tach(nhan); return ghep(han, mau) === nhan && (!han || laNgay(han)); };

const khoa = (id, han) => `${id}|${han || ''}`;
const theoLo = (q, han) => (han ? q.where({ han_dung: han }) : q.whereNull('han_dung'));
const congNgay = (ngay, n) => new Date(Date.parse(ngay) + n * 86400000).toISOString().slice(0, 10);

/** Tồn từng lô, hạn gần đứng trước, không hạn đứng cuối. */
async function tonLo(ids = null, q = db) {
  const rows = await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').where('p.loai', 'mon').modify((s) => ids && s.whereIn('k.product_id', ids))
    .groupBy('k.product_id', 'k.han_dung', 'p.cha_id').select('k.product_id', 'k.han_dung', 'p.cha_id').sum({ n: 'k.delta' });
  return rows.map((r) => ({ id: r.product_id, han: r.han_dung || null, ton: Number(r.n), ...(r.cha_id ? { cha: r.cha_id } : {}) })).filter((r) => r.ton)
    .sort((a, b) => a.id - b.id || ((x, y) => (x < y ? -1 : x > y ? 1 : 0))(a.han || '~', b.han || '~'));
}

/** Giá mua thật (đã trừ giảm giá trên phiếu nhập). lo(id, hạn): bình quân của hàng đang còn trong lô; moi(id): lần nhập gần nhất, không kể hàng tặng. Chưa nhập lần nào thì lấy giá nhập ghi tay ở món đó. phieu(id): chỉ giá theo phiếu, chưa có thì null. Tên chung của món nhiều màu thì lấy lần nhập gần nhất của bất kỳ màu nào. */
async function gia(ids = null, q = db) {
  const nha = (s, c) => ids && s.where((w) => w.whereIn(`${c}id`, ids).orWhereIn(`${c}cha_id`, ids));
  const mon = await q('products').where({ loai: 'mon' }).modify(nha, '').select('id', 'cost_price');
  const rows = await q('kho_so as k').join('products as p', 'p.id', 'k.product_id').leftJoin('phieu_nhap as n', 'n.phieu', 'k.phieu').where('p.loai', 'mon')
    .modify(nha, 'p.').orderBy('k.id').select('k.product_id', 'p.cha_id', 'k.loai', 'k.han_dung', 'k.delta', 'k.gia_nhap', 'n.tien_hang', 'n.giam', 'n.da_huy');
  const duKien = new Map(mon.map((m) => [m.id, m.cost_price])); const moi = new Map(); const moiNha = new Map(); const lo = new Map();
  for (const r of rows) {
    if (r.da_huy) continue; // phiếu nhập đã hủy: bỏ cả dòng nhập lẫn dòng trừ lại
    const k = khoa(r.product_id, r.han_dung); const x = lo.get(k) || { ton: 0, gia: null };
    if (r.loai === 'nhap' && r.delta > 0 && r.gia_nhap != null) {
      const g = r.gia_nhap * (r.tien_hang ? 1 - r.giam / r.tien_hang : 1); const cu = x.gia == null ? 0 : Math.max(0, x.ton);
      if (g) { moi.set(r.product_id, g); moiNha.set(r.cha_id || r.product_id, g); } x.gia = (cu * (x.gia || 0) + r.delta * g) / (cu + r.delta);
    }
    x.ton += r.delta; lo.set(k, x);
  }
  const phieu = (id) => moiNha.get(id) ?? moi.get(id) ?? null; const lay = (id) => phieu(id) ?? duKien.get(id) ?? null;
  return { phieu, moi: lay, lo: (id, han) => lo.get(khoa(id, han))?.gia ?? lay(id) };
}

/** Lấy `can` cái từ các lô còn hạn tới hanTu, trừ thẳng vào `lo`. id = null: lấy mọi lô được đưa vào. → { lay: [{ han, sl }], thieu } */
function chia(lo, id, can, hanTu) {
  const lay = []; let con = can;
  for (const l of lo) {
    if (!con) break;
    if ((id != null && l.id !== id) || l.ton <= 0 || (l.han && l.han < hanTu)) continue;
    const sl = Math.min(con, l.ton); l.ton -= sl; con -= sl; lay.push({ han: l.han, sl });
  }
  return { lay, thieu: con };
}

module.exports = { HAN_NHAP, gonMau, ghep, ngay, tach, hopLe, khoa, theoLo, congNgay, tonLo, gia, chia };
