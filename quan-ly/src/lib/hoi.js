/**
 * Hỏi đáp số liệu (23/12/2026): tra nợ, kho, đơn. CHỈ ĐỌC, không có hàm nào ghi sổ.
 * AI chỉ chọn hàm + điều kiện; số liệu do các hàm ở đây lấy và trả lời, không gửi cho AI.
 */
const db = require('../db');
const kho = require('./kho'); const tt = require('./thu-tien'); const ncc = require('./ncc'); const { ORDER_STATUS } = require('./orders');
const { laNgay } = require('./ky'); const { duoc } = require('./quyen'); const { slugify, ymd } = require('./format');

const TOI_DA = 20;
const sl = (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0);
const money = (n) => `${sl(n)}₫`; // cùng kiểu số với các bảng
const chu = (v) => String(v ?? '').trim().slice(0, 80);
const nguyen = (v) => { const n = Math.round(Number(v)); return v != null && v !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
/** Lọc theo tên hoặc số điện thoại: ưu tiên đúng nguyên chữ ("Hoa" không ra "Hoài"), không có thì tìm gần đúng. */
function theoTen(ds, q, ten = (x) => x.ten, dt = (x) => x.phone) {
  if (!q) return ds;
  const so = q.replace(/\D/g, ''); if (so.length >= 4 && !/\p{L}/u.test(q)) return ds.filter((x) => String(dt(x) || '').replace(/\D/g, '').includes(so.replace(/^84/, '0')));
  const k = slugify(q); if (!k) return [];
  const dung = ds.filter((x) => `-${slugify(ten(x))}-`.includes(`-${k}-`)); return dung.length ? dung : ds.filter((x) => slugify(ten(x)).includes(k));
}
const bang = (cot, ds, dong, them = {}) => ({ cot, dong: ds.slice(0, TOI_DA).map(dong), con: Math.max(0, ds.length - TOI_DA), ...them });

async function noKhach(a) {
  const q = chu(a.ten); const tu = nguyen(a.no_tu); const giao = a.chi_da_giao === true; const no = (k) => (giao ? k.noDaGiao : k.no);
  const khach = theoTen(await tt.khachHang(), q); if (q && !khach.length) return { cau: `Không tìm thấy khách nào tên "${q}".` };
  let ds = khach.filter((k) => no(k) > 0 && (tu == null || no(k) >= tu)).sort((x, y) => no(y) - no(x)); const tong = ds.reduce((t, k) => t + no(k), 0); const n = ds.length;
  const loai = giao ? ' tiền hàng đã giao' : ''; const muc = tu ? ` từ ${money(tu)} trở lên` : '';
  if (!n) return { cau: q && khach.length === 1 && !tu ? `${khach[0].ten} không còn nợ${loai}.` : `Không có khách nào còn nợ${loai}${muc}.` };
  const lay = nguyen(a.lay); if (lay && lay < n) ds = ds.slice(0, lay);
  return { cau: n === 1 ? `${ds[0].ten} còn nợ ${money(tong)}${loai}.` : `${n} khách còn nợ${loai}${muc}, tổng ${money(tong)}.`,
    ...bang([['Khách'], ['Đã trả', 1], ['Còn nợ', 1]], ds, (k) => ({ href: `/khach-hang/${encodeURIComponent(k.key)}`, o: [k.ten, sl(k.daThu), sl(no(k))] })), link: ['/khach-hang?loc=no', 'Xem tất cả khách nợ'] };
}

async function noNcc(a) {
  const q = chu(a.ten); const all = theoTen(await ncc.danhSach(), q); if (q && !all.length) return { cau: `Không tìm thấy nhà cung cấp nào tên "${q}".` };
  let ds = all.filter((n) => n.no > 0).sort((x, y) => y.no - x.no); const tong = ds.reduce((t, n) => t + n.no, 0); const n = ds.length;
  if (!n) return { cau: q && all.length === 1 ? `Cửa hàng không nợ ${all[0].ten}.` : 'Cửa hàng không nợ nhà cung cấp nào.' };
  const lay = nguyen(a.lay); if (lay && lay < n) ds = ds.slice(0, lay);
  return { cau: n === 1 ? `Cửa hàng đang nợ ${ds[0].ten} ${money(tong)}.` : `Cửa hàng đang nợ ${n} nhà cung cấp, tổng ${money(tong)}.`,
    ...bang([['Nhà cung cấp'], ['Đã trả', 1], ['Đang nợ', 1]], ds, (x) => ({ href: `/nha-cung-cap/${x.id}`, o: [x.ten, sl(x.daTra), sl(x.no)] })), link: ['/nha-cung-cap?loc=no', 'Xem nhà cung cấp'] };
}

async function tonKho(a) {
  const q = chu(a.ten); const loc = ['het', 'sap_het', 'thieu', 'con'].includes(a.loc) ? a.loc : ''; const duoi = nguyen(a.duoi) ?? 5; const loai = ['hop', 'mon'].includes(a.loai) ? a.loai : '';
  const hang = theoTen((await kho.bang()).filter((h) => !loai || h.loai === loai), q, (h) => h.name, () => ''); if (q && !hang.length) return { cau: `Không tìm thấy hàng nào tên "${q}".` };
  const ds = hang.filter((h) => (loc === 'het' ? h.daDem && h.ton <= 0 : loc === 'sap_het' ? h.daDem && h.trong <= duoi : loc === 'thieu' ? h.thieu > 0 : loc === 'con' ? h.daDem && h.ton > 0 : true));
  if (loc === 'thieu') ds.sort((x, y) => y.thieu - x.thieu); else if (loc) ds.sort((x, y) => x.trong - y.trong);
  const goi = loai === 'mon' ? 'món lẻ' : loai === 'hop' ? 'mẫu hộp' : 'mặt hàng'; const trong = q ? ` trong "${q}"` : ''; const n = ds.length; const chuaDem = hang.filter((h) => !h.daDem).length;
  const TEN = { het: `đã hết`, sap_het: `chỉ còn từ ${duoi} trở xuống sau khi trừ phần giữ cho đơn`, thieu: 'đang thiếu so với đơn đã đặt', con: 'còn trong kho' };
  const [h] = ds; const dv = h && (h.don_vi || (h.loai === 'hop' ? 'hộp' : 'cái'));
  const cau = !n ? `Không có ${goi} nào${trong} ${TEN[loc] || ''}.` : n === 1 && q ? (h.daDem ? `${h.name} còn ${sl(h.ton)} ${dv}, đơn đang giữ ${sl(h.giu)}${h.trong >= 0 ? `, còn trống ${sl(h.trong)}` : ''}.${h.thieu ? ` Thiếu ${sl(h.thieu)}.` : ''}` : `${h.name} chưa đếm kho nên chưa biết còn bao nhiêu. Đơn đang giữ ${sl(h.giu)}.`)
    : loc ? `${n} ${goi}${trong} ${TEN[loc]}.` : `Có ${n} ${goi}${trong}.`;
  return { cau, ghi: chuaDem && !(n === 1 && q) && loc !== 'thieu' ? `${chuaDem} mặt hàng chưa đếm kho nên chưa biết còn hay hết.` : '',
    ...(n ? bang([['Hàng'], ['Tồn', 1], ['Đơn giữ', 1], ['Thiếu', 1]], ds, (x) => ({ href: `/hang-hoa/${x.id}`, o: [x.name, x.daDem ? sl(x.ton) : 'Chưa đếm', sl(x.giu), x.thieu ? sl(x.thieu) : '0'] })) : {}), link: [loai === 'mon' ? '/hang-hoa?loai=mon' : '/hang-hoa', 'Xem hàng hóa'] };
}

async function hanDung(a) {
  const q = chu(a.ten); const trong = nguyen(a.trong_ngay); const ds = theoTen(await require('../routes/dong-hop').loHan(), q, (l) => l.name, () => '').filter((l) => (trong != null ? l.con <= trong : q || l.muc !== 'con'));
  const het = ds.filter((l) => l.con < 0).length; const kieu = trong != null ? `hết hạn trong ${trong} ngày tới` : q ? `của "${q}"` : 'sắp hết hạn';
  return { cau: !ds.length ? `Không có lô hàng nào ${kieu}.` : `${ds.length} lô hàng ${kieu}${het ? `, trong đó ${het} lô đã quá hạn` : ''}.`,
    ...(ds.length ? bang([['Món'], ['Hạn', 1], ['Tồn', 1]], ds, (l) => ({ href: `/hang-hoa/${l.id}`, o: [l.name, `${ymd(l.han)} (${l.con < 0 ? `quá ${-l.con}` : `còn ${l.con}`} ngày)`, `${sl(l.ton)} ${l.don_vi || ''}`.trim()] })) : {}), link: ['/han-dung', 'Xem hạn sử dụng'] };
}

const TT = { chua_giao: ['chưa giao xong', (o) => !['completed', 'cancelled'].includes(o.status)], dang_giao: ['đang giao', (o) => o.status === 'shipping'], da_giao: ['đã giao', (o) => o.status === 'completed'], da_huy: ['đã hủy', (o) => o.status === 'cancelled'] };
async function timDon(a) {
  const q = chu(a.ten); const ma = chu(a.ma).toUpperCase(); const hang = chu(a.hang); const no = a.con_no === true; const dat = a.ngay_theo === 'dat'; const loc = Object.hasOwn(TT, String(a.tinh_trang)) ? TT[a.tinh_trang] : null;
  const tu = laNgay(a.tu) ? a.tu : ''; const den = laNgay(a.den) ? a.den : '';
  const ngayGiao = (o) => (o.status === 'completed' && o.completed_at ? ncc.ngayVN(o.completed_at) : o.delivery_date || ''); const ngay = (o) => (dat ? ncc.ngayVN(o.created_at) : ngayGiao(o));
  let ds = (await db('orders').orderBy('id', 'desc')).filter((o) => (ma ? String(o.code).toUpperCase().includes(ma) : loc ? loc[1](o) : o.status !== 'cancelled') && (!no || (tt.tinh(o) && tt.conNo(o) > 0)) && ((!tu && !den) || (ngay(o) && (!tu || ngay(o) >= tu) && (!den || ngay(o) <= den))));
  ds = theoTen(ds, q, (o) => o.customer_name);
  const mon = new Map(); const ids = ds.map((o) => o.id);
  for (let i = 0; i < ids.length; i += 500) for (const x of await db('order_items').whereIn('order_id', ids.slice(i, i + 500)).orderBy('id').select('order_id', 'name', 'qty')) mon.set(x.order_id, [...(mon.get(x.order_id) || []), x]);
  if (hang) { const co = new Set(theoTen([...new Set([...mon.values()].flat().map((x) => x.name))], hang, (x) => x, () => '')); ds = ds.filter((o) => { const m = (mon.get(o.id) || []).filter((x) => co.has(x.name)); mon.set(o.id, m); return m.length; }); }
  ds = await tt.gan(ds); if (tu || den || loc === TT.chua_giao) ds.sort((x, y) => (ngay(x) || '9999').localeCompare(ngay(y) || '9999') || x.id - y.id);
  const soHop = (o) => (hang ? mon.get(o.id).reduce((t, x) => t + Number(x.qty), 0) : o.qty); const cong = (f) => ds.reduce((t, o) => t + f(o), 0);
  const kieu = [loc && !ma ? loc[0] : '', no ? 'còn nợ' : '', q ? `của "${q}"` : '', hang ? `có "${hang}"` : '', ma ? `mã ${ma}` : '', tu || den ? `${dat ? 'đặt' : loc === TT.da_giao ? 'giao xong' : 'giao'} ${tu && tu === den ? `ngày ${ymd(tu)}` : [tu && `từ ${ymd(tu)}`, den && `đến ${ymd(den)}`].filter(Boolean).join(' ')}` : ''].filter(Boolean).join(', ');
  if (!ds.length) return { cau: `Không có đơn nào${kieu ? ` ${kieu}` : ''}.` };
  const chiTiet = ds.length <= 5; const conNo = cong((o) => (tt.tinh(o) ? o.no : 0));
  return { cau: `${ds.length} đơn${kieu ? ` ${kieu}` : ''}: ${sl(cong(soHop))} hộp, ${hang ? 'tổng tiền các đơn này' : 'tổng tiền'} ${money(cong((o) => Number(o.total)))}, còn nợ ${money(conNo)}.`,
    ...bang([['Đơn'], ['Hộp', 1], ['Còn nợ', 1]], ds, (o) => ({ href: `/don-hang/${o.id}`, o: [`${o.customer_name} · ${o.code}`, sl(soHop(o)), sl(tt.tinh(o) ? o.no : 0)], nho: [`${ngayGiao(o) ? `Giao ${ymd(ngayGiao(o))}` : 'Chưa hẹn ngày giao'} · ${ORDER_STATUS[o.status]}${chiTiet ? ` · ${(mon.get(o.id) || []).map((x) => `${sl(x.qty)} ${x.name}`).join(', ')}` : ''}`] })), link: ['/don-hang', 'Xem đơn hàng'] };
}

const S = (description, them = {}) => ({ type: 'string', description, ...them }); const I = (description) => ({ type: 'integer', description }); const B = (description) => ({ type: 'boolean', description });
const TEN = S('Tên người hoặc số điện thoại, chép nguyên mã TEN1, TEN2... trong câu hỏi'); const LAY = I('Chỉ lấy bao nhiêu dòng đầu, VD "ai nợ nhiều nhất" là 1');
// ham: [quyền cần có, hàm chạy, mô tả cho AI, tham số]
const HAM = {
  no_khach: ['don', noKhach, 'Khách hàng còn nợ cửa hàng bao nhiêu. Xếp nợ nhiều trước.', { ten: TEN, no_tu: I('Chỉ lấy khách nợ từ số tiền này trở lên, đơn vị đồng'), chi_da_giao: B('true: chỉ tính nợ của đơn đã giao'), lay: LAY }],
  no_nha_cung_cap: ['ncc', noNcc, 'Cửa hàng đang nợ nhà cung cấp bao nhiêu.', { ten: TEN, lay: LAY }],
  ton_kho: ['kho', tonKho, 'Hàng trong kho: còn bao nhiêu, hết, sắp hết, thiếu so với đơn đã đặt.', { ten: S('Tên hàng, bỏ chữ chung như "hộp", "giỏ" nếu có tên riêng'), loai: S('hop: hộp/giỏ quà bán cho khách; mon: món lẻ để đóng hộp. Bỏ trống nếu không rõ', { enum: ['hop', 'mon'] }), loc: S('Chỉ dùng khi hỏi theo tình trạng', { enum: ['con', 'het', 'sap_het', 'thieu'] }), duoi: I('Dùng với sap_het: còn từ bao nhiêu trở xuống') }],
  han_su_dung: ['kho', hanDung, 'Món lẻ sắp hết hạn hoặc quá hạn sử dụng.', { ten: S('Tên món'), trong_ngay: I('Hết hạn trong bao nhiêu ngày tới') }],
  tim_don: ['don', timDon, 'Tìm và đếm đơn hàng: theo khách, mã đơn, mẫu hàng, tình trạng giao, ngày.', { ten: TEN, ma: S('Mã đơn, VD HD000012'), hang: S('Tên mẫu hàng có trong đơn'), tinh_trang: S('chua_giao gồm cả đơn đang giao', { enum: Object.keys(TT) }), con_no: B('true: chỉ đơn khách chưa trả đủ'), ngay_theo: S('giao: theo ngày giao; dat: theo ngày đặt. Mặc định giao', { enum: ['giao', 'dat'] }), tu: S('Từ ngày, YYYY-MM-DD'), den: S('Đến ngày, YYYY-MM-DD') }],
};
const KHONG_CO = { name: 'khong_tra_duoc', description: 'Dùng khi câu hỏi không phải về nợ, kho, hạn sử dụng hay đơn hàng (VD lãi, doanh thu, giá vốn, tư vấn), hoặc yêu cầu ghi, sửa, xóa.', parameters: { type: 'object', properties: {} } };
const KHAI = [...Object.entries(HAM).map(([name, [, , description, properties]]) => ({ name, description, parameters: { type: 'object', properties } })), KHONG_CO];

/** Câu bấm sẵn: tra thẳng, không cần AI. */
const NHANH = [['Khách nào còn nợ?', 'no_khach', {}], ['Đơn nào chưa giao?', 'tim_don', { tinh_trang: 'chua_giao' }], ['Hàng nào thiếu so với đơn?', 'ton_kho', { loc: 'thieu' }], ['Món nào sắp hết hạn?', 'han_su_dung', {}], ['Mình nợ nhà cung cấp nào?', 'no_nha_cung_cap', {}]];
const nhanhCua = (u) => NHANH.map((x, i) => ({ i, cau: x[0], viec: HAM[x[1]][0] })).filter((x) => duoc(u, x.viec));
const traDuoc = (u) => [['don', 'khách nợ, đơn hàng'], ['kho', 'hàng trong kho, hạn sử dụng'], ['ncc', 'nợ nhà cung cấp']].filter(([v]) => duoc(u, v)).map(([, t]) => t).join(', ');

/** Chạy 1 hàm cho đúng quyền người hỏi. AI gọi gì thì quyền vẫn xét ở đây. */
async function tra(u, ten, a) {
  const h = Object.hasOwn(HAM, ten) ? HAM[ten] : null;
  if (!h) return { cau: `Phần này chỉ tra được: ${traDuoc(u)}. Không ghi hay sửa sổ được.` };
  if (!duoc(u, h[0])) return { cau: 'Tài khoản của bạn chưa được xem phần này. Cần thì nhờ chủ cửa hàng mở quyền.' };
  return h[1](a && typeof a === 'object' && !Array.isArray(a) ? a : {});
}
module.exports = { HAM, KHAI, NHANH, nhanhCua, traDuoc, tra };
