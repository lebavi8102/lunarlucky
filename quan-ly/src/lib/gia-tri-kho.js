const lo = require('./lo'); const dh = require('./dong-hop');

/** Tiền hàng đang nằm trong kho theo giá nhập; thieu: số mã còn hàng mà chưa có giá nhập. */
async function giaTriTon(bang) {
  const [lots, gia] = await Promise.all([lo.tonLo(), lo.gia()]); const dang = new Set(bang.map((h) => h.id)); const hop = bang.filter((h) => h.loai !== 'mon' && h.daDem && h.ton > 0);
  const ct = await dh.congThuc(hop.map((h) => h.id)); const kq = { tien: 0, sl: 0, thieu: 0 }; const chua = new Set();
  const cong = (id, sl, g) => { kq.sl += sl; if (g == null) chua.add(id); else kq.tien += sl * g; };
  for (const l of lots) if (l.ton > 0 && dang.has(l.id)) cong(l.id, l.ton, gia.lo(l.id, l.han));
  for (const h of hop) cong(h.id, h.ton, ct.has(h.id) ? dh.tamTinh(ct.get(h.id), gia) : h.cost_price_si ?? h.cost_price);
  return { tien: Math.round(kq.tien), sl: kq.sl, thieu: chua.size };
}

module.exports = { giaTriTon };
