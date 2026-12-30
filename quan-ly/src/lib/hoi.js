/**
 * Hỏi đáp số liệu (23/12/2026): tra nợ, kho, đơn; lãi lỗ, thu chi, thuế... nằm ở hoi-them.js. CHỈ ĐỌC, không có hàm nào ghi sổ.
 * AI chỉ chọn hàm + điều kiện; số liệu do các hàm ở đây lấy và trả lời, không gửi cho AI.
 */
const db = require('../db');
const kho = require('./kho'); const tt = require('./thu-tien'); const ncc = require('./ncc'); const { ORDER_STATUS } = require('./orders');
const { laNgay } = require('./ky'); const { duoc } = require('./quyen'); const { slugify, ymd, todayVN } = require('./format');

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
const T = require('./hoi-them')({ sl, money, chu, nguyen, theoTen, bang });

async function noKhach(a) {
  const q = chu(a.ten); const tu = nguyen(a.no_tu); const giao = a.chi_da_giao === true; const no = (k) => (giao ? k.noDaGiao : k.no);
  const khach = theoTen(await tt.khachHang(), q); if (q && !khach.length) return { cau: `Không tìm thấy khách nào tên "${q}".` };
  let ds = khach.filter((k) => no(k) > 0 && (tu == null || no(k) >= tu)).sort((x, y) => no(y) - no(x)); const tong = ds.reduce((t, k) => t + no(k), 0); const n = ds.length;
  const loai = giao ? ' tiền hàng đã giao' : ''; const muc = tu ? ` từ ${money(tu)} trở lên` : '';
  if (!n) return { cau: q && khach.length === 1 && !tu ? `${khach[0].ten} không còn nợ${loai}.` : `Không có khách nào còn nợ${loai}${muc}.` };
  const lay = nguyen(a.lay); if (lay && lay < n) ds = ds.slice(0, lay);
  return { cau: n === 1 ? `${ds[0].ten} còn nợ ${money(tong)}${loai}.` : lay === 1 ? `${ds[0].ten} nợ nhiều nhất: ${money(no(ds[0]))}${loai}. Cả thảy ${n} khách còn nợ, tổng ${money(tong)}.` : `${n} khách còn nợ${loai}${muc}, tổng ${money(tong)}.`,
    ...bang([['Khách'], ['Đã trả', 1], ['Còn nợ', 1]], ds, (k) => ({ href: `/khach-hang/${encodeURIComponent(k.key)}`, o: [k.ten, sl(k.daThu), sl(no(k))] })), link: ['/khach-hang?loc=no', 'Xem tất cả khách nợ'] };
}

async function noNcc(a, u) {
  const q = chu(a.ten); const all = theoTen(await ncc.danhSach(), q); if (q && !all.length) return { cau: `Không tìm thấy nhà cung cấp nào tên "${q}".` };
  let ds = all.filter((n) => n.no > 0).sort((x, y) => y.no - x.no); const tong = ds.reduce((t, n) => t + n.no, 0); const n = ds.length;
  const ung = !q && duoc(u, 'quy') ? (await require('./so-quy').noUng()).filter((x) => x.con > 0 && x.ten !== 'Chưa rõ tên') : []; const ghi = ung.length ? `Người trong nhà đang bỏ tiền hộ: ${ung.map((x) => `${x.ten} ${money(x.con)}`).join(', ')}.` : '';
  if (!n) return { cau: q && all.length === 1 ? `Cửa hàng không nợ ${all[0].ten}.` : 'Cửa hàng không nợ nhà cung cấp nào.', ghi };
  const lay = nguyen(a.lay); if (lay && lay < n) ds = ds.slice(0, lay);
  return { cau: n === 1 ? `Cửa hàng đang nợ ${ds[0].ten} ${money(tong)}.` : lay === 1 ? `Nợ nhiều nhất là ${ds[0].ten}: ${money(ds[0].no)}. Cả thảy nợ ${n} nhà cung cấp, tổng ${money(tong)}.` : `Cửa hàng đang nợ ${n} nhà cung cấp, tổng ${money(tong)}.`, ghi,
    ...bang([['Nhà cung cấp'], ['Đã trả', 1], ['Đang nợ', 1]], ds, (x) => ({ href: `/nha-cung-cap/${x.id}`, o: [x.ten, sl(x.daTra), sl(x.no)] })), link: ['/nha-cung-cap?loc=no', 'Xem nhà cung cấp'] };
}

async function tonKho(a) {
  const q = chu(a.ten); const loc = ['het', 'sap_het', 'thieu', 'con'].includes(a.loc) ? a.loc : ''; const duoi = nguyen(a.duoi) ?? 5; const loai = ['hop', 'mon'].includes(a.loai) ? a.loai : '';
  const hang = T.timMon((await kho.bang({ goc: !!q })).filter((h) => !loai || h.loai === loai), q); if (q && !hang.length) return { cau: `Không tìm thấy hàng nào tên "${q}".`, link: ['/hang-hoa', 'Xem hàng hóa'] };
  const cac = q && !loc ? T.nha(hang) : []; const [nha] = cac; if (nha && hang.length > 1 && cac.length === 1) { // một tên nhiều màu: tổng phải bằng cộng các màu, phần chưa ghi màu cũng kể ra
    const mau = nha.cac.filter((h) => h.cha_id || h.ton); return { cau: `${nha.name} còn ${sl(nha.ton)} ${nha.don_vi || 'cái'}: ${mau.map((h) => `${h.mau || 'chưa ghi màu'} ${sl(h.ton)}`).join(', ')}.`, ...bang([['Màu'], ['Tồn', 1], ['Đơn giữ', 1], ['Thiếu', 1]], mau, (h) => ({ href: `/hang-hoa/${h.id}`, o: [h.mau || 'Chưa ghi màu', sl(h.ton), sl(h.giu), sl(h.thieu)] })), link: [`/hang-hoa/${nha.id}`, 'Mở món này'] };
  }
  if (cac.length > 1) { // nhiều hàng cùng chữ: mỗi tên một dòng, các màu ghi ngay dưới
    const dvi = new Set(cac.map((h) => h.don_vi || 'cái')); const tong = cac.reduce((t, h) => t + h.ton, 0); cac.sort((x, y) => y.ton - x.ton || x.name.localeCompare(y.name, 'vi')); const cong = (h, f) => h.cac.reduce((t, x) => t + (x[f] || 0), 0);
    return { cau: `${cac.length} mặt hàng "${q}", còn tổng ${sl(tong)}${dvi.size === 1 ? ` ${[...dvi][0].toLowerCase()}` : ''}.`, ...bang([['Hàng'], ['Tồn', 1], ['Đơn giữ', 1]], cac, (h) => { const mau = h.cac.filter((x) => x.mau || (h.cac.length > 1 && x.ton)); return { href: `/hang-hoa/${h.id}`, o: [h.name, sl(h.ton), sl(cong(h, 'giu'))], ...(mau.length && { nho: [mau.map((x) => `${x.mau || 'Chưa ghi màu'} ${sl(x.ton)}`).join(' · ')] }) }; }), link: ['/hang-hoa', 'Xem hàng hóa'] };
  }
  const ds = hang.filter((h) => (loc === 'het' ? h.daDem && h.ton <= 0 : loc === 'sap_het' ? h.daDem && h.trong <= duoi : loc === 'thieu' ? h.thieu > 0 : loc === 'con' ? h.daDem && h.ton > 0 : true));
  if (loc === 'thieu') ds.sort((x, y) => y.thieu - x.thieu); else if (loc) ds.sort((x, y) => x.trong - y.trong);
  const goi = loai === 'mon' ? 'món lẻ' : loai === 'hop' ? 'mẫu hộp' : 'mặt hàng'; const trong = q ? ` trong "${q}"` : ''; const n = ds.length; const chuaDem = ['het', 'sap_het'].includes(loc) ? hang.filter((h) => !h.daDem).length : 0;
  const TEN = { het: `đã hết`, sap_het: `chỉ còn từ ${duoi} trở xuống sau khi trừ phần giữ cho đơn`, thieu: 'đang thiếu so với đơn đã đặt', con: 'còn trong kho' };
  const [h] = ds; const dv = h && (h.don_vi || (h.loai === 'hop' ? 'hộp' : 'cái'));
  const cau = !n ? `Không có ${goi} nào${trong} ${TEN[loc] || ''}.` : n === 1 && q ? `${h.name} còn ${sl(h.ton)} ${dv}, đơn đang giữ ${sl(h.giu)}${h.trong >= 0 ? `, còn trống ${sl(h.trong)}` : ''}.${h.thieu ? ` Thiếu ${sl(h.thieu)}.` : ''}`
    : loc ? `${n} ${goi}${trong} ${TEN[loc]}.` : `Có ${n} ${goi}${trong}.`;
  return { cau, ghi: chuaDem ? `Không tính ${chuaDem} mặt hàng chưa nhập số lượng lần nào.` : '',
    ...(n ? bang([['Hàng'], ['Tồn', 1], ['Đơn giữ', 1], ['Thiếu', 1]], ds, (x) => ({ href: `/hang-hoa/${x.id}`, o: [x.name, sl(x.ton), sl(x.giu), x.thieu ? sl(x.thieu) : '0'] })) : {}), link: [loai === 'mon' ? '/hang-hoa?loai=mon' : '/hang-hoa', 'Xem hàng hóa'] };
}

async function hanDung(a) {
  const q = chu(a.ten); const trong = nguyen(a.trong_ngay); const ds = theoTen(await require('../routes/dong-hop').loHan(), q, (l) => l.name, () => '').filter((l) => (trong != null ? l.con <= trong : q || l.muc !== 'con'));
  const het = ds.filter((l) => l.con < 0).length; const kieu = trong != null ? `hết hạn trong ${trong} ngày tới` : q ? `của "${q}"` : 'sắp hết hạn';
  return { cau: !ds.length ? `Không có lô hàng nào ${kieu}.` : `${ds.length} lô hàng ${kieu}${het ? `, trong đó ${het} lô đã quá hạn` : ''}.`,
    ...(ds.length ? bang([['Món'], ['Hạn', 1], ['Tồn', 1]], ds, (l) => ({ href: `/hang-hoa/${l.id}`, o: [l.name, `${ymd(l.han)} (${l.con < 0 ? `quá ${-l.con}` : `còn ${l.con}`} ngày)`, `${sl(l.ton)} ${l.don_vi || ''}`.trim()] })) : {}), link: ['/han-dung', 'Xem hạn sử dụng'] };
}

const TT = { qua_hen: ['quá hẹn chưa giao', (o) => !['completed', 'cancelled'].includes(o.status) && o.delivery_date && o.delivery_date < todayVN()], chua_giao: ['chưa giao xong', (o) => !['completed', 'cancelled'].includes(o.status)], dang_giao: ['đang giao', (o) => o.status === 'shipping'], da_giao: ['đã giao', (o) => o.status === 'completed'], da_huy: ['đã hủy', (o) => o.status === 'cancelled'] };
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
const NGAY = { tu: S('Từ ngày, YYYY-MM-DD'), den: S('Đến ngày, YYYY-MM-DD') };
// ham: [quyền cần có, hàm chạy, mô tả cho AI, tham số]
const HAM = {
  no_khach: ['don', noKhach, 'Khách hàng còn nợ cửa hàng bao nhiêu. Xếp nợ nhiều trước.', { ten: TEN, no_tu: I('Chỉ lấy khách nợ từ số tiền này trở lên, đơn vị đồng'), chi_da_giao: B('true: chỉ tính nợ của đơn đã giao'), lay: LAY }],
  no_nha_cung_cap: ['ncc', noNcc, 'Cửa hàng đang nợ nhà cung cấp bao nhiêu.', { ten: TEN, lay: LAY }],
  ton_kho: ['kho', tonKho, 'Hàng trong kho: còn bao nhiêu, hết, sắp hết, thiếu so với đơn đã đặt.', { ten: S('Tên hàng, bỏ chữ chung như "hộp", "giỏ" nếu có tên riêng'), loai: S('hop: hộp/giỏ quà bán cho khách; mon: món lẻ để đóng hộp. Bỏ trống nếu không rõ', { enum: ['hop', 'mon'] }), loc: S('Chỉ dùng khi hỏi theo tình trạng', { enum: ['con', 'het', 'sap_het', 'thieu'] }), duoi: I('Dùng với sap_het: còn từ bao nhiêu trở xuống') }],
  han_su_dung: ['kho', hanDung, 'Món lẻ sắp hết hạn hoặc quá hạn sử dụng.', { ten: S('Tên món'), trong_ngay: I('Hết hạn trong bao nhiêu ngày tới') }],
  tim_don: ['don', timDon, 'Tìm và đếm đơn hàng: theo khách, mã đơn, mẫu hàng, tình trạng giao, ngày.', { ten: TEN, ma: S('Mã đơn, VD HD000012'), hang: S('Tên mẫu hàng có trong đơn'), tinh_trang: S('chua_giao gồm cả đơn đang giao', { enum: Object.keys(TT) }), con_no: B('true: chỉ đơn khách chưa trả đủ'), ngay_theo: S('giao: theo ngày giao; dat: theo ngày đặt. Mặc định giao', { enum: ['giao', 'dat'] }), tu: S('Từ ngày, YYYY-MM-DD'), den: S('Đến ngày, YYYY-MM-DD') }],
  lai_lo: ['von', T.laiLo, 'Lãi, lỗ, lợi nhuận, doanh thu. Có tên khách hoặc mã đơn: lãi của đơn đó. Không có: lãi cả kỳ.', { ten: TEN, ma: S('Mã đơn'), xem: S('doanh_thu: chỉ hỏi bán được bao nhiêu tiền; don: lãi từng đơn, đơn nào lãi nhất; don_lo: đơn nào lỗ', { enum: ['lai', 'doanh_thu', 'don', 'don_lo'] }), ...NGAY }],
  thu_chi: ['quy', T.thuChi, 'Tiền thu vào, chi ra, chi phí theo khoản (quảng cáo, vận chuyển, lương...), tiền còn trong quỹ.', { chieu: S('Chỉ hỏi thu hoặc chỉ hỏi chi', { enum: ['thu', 'chi'] }), muc: S('Khoản muốn xem, VD quảng cáo, vận chuyển; hỏi chung chi phí thì ghi "chi phí"'), nguoi: S('Tên người trong nhà bỏ tiền chi, VD "vợ tôi chi bao nhiêu" thì bỏ trống nếu không có tên'), xem: S('quy: hỏi quỹ, tiền mặt, ngân hàng đang còn bao nhiêu', { enum: ['quy'] }), ...NGAY }],
  thue: ['von', T.thue, 'Thuế VAT phải đóng, tạm tính theo đơn có xuất hóa đơn.', NGAY],
  hang_ban_chay: ['von', T.banChay, 'Hàng bán chạy nhất.', { lay: LAY, ...NGAY }],
  gia_hang: ['kho', T.giaHang, 'Giá nhập, giá bán của một hàng; hoặc các món chưa có giá nhập.', { ten: S('Tên hàng'), xem: S('nhap: hỏi giá nhập; ban: hỏi giá bán', { enum: ['nhap', 'ban'] }), chua_gia: B('true: liệt kê món chưa có giá nhập') }],
  khach_hang: ['don', T.khach, 'Thông tin khách: số điện thoại, địa chỉ, đã mua bao nhiêu. Bỏ trống tên thì liệt kê khách mua nhiều.', { ten: TEN }],
  viec_hom_nay: ['chung', T.viecHomNay, 'Hôm nay cần làm gì, tình hình cửa hàng: đơn phải giao, hàng thiếu, sắp hết hạn, khách nợ.', {}],
  tien_hang_trong_kho: ['von', T.khoTien, 'Tổng tiền hàng đang nằm trong kho tính theo giá nhập.', {}],
  hang_da_nhap: ['phieu', T.nhapHang, 'Hàng đã nhập về: theo kỳ, theo nhà cung cấp, hoặc lần nhập gần nhất của một món.', { ncc: S('Tên nhà cung cấp'), hang: S('Tên hàng'), ...NGAY }],
  cach_lam: ['moi', T.cachLam, 'Người dùng hỏi cách làm hoặc chỗ bấm, hoặc nhờ làm một việc (tạo đơn, nhập hàng...): chỉ đúng chỗ để họ tự bấm.', { viec: S('Việc cần chỉ', { enum: Object.keys(T.CACH) }) }],
};
const KHONG_CO = { name: 'khong_tra_duoc', description: 'Dùng khi câu hỏi không liên quan tới việc bán hàng, kho, tiền của cửa hàng (VD thời tiết, tư vấn chung), hoặc yêu cầu sửa, xóa số liệu.', parameters: { type: 'object', properties: {} } };
const KHAI = [...Object.entries(HAM).map(([name, [, , description, properties]]) => ({ name, description, parameters: { type: 'object', properties } })), KHONG_CO];

/** Câu bấm sẵn: tra thẳng, không cần AI. */
const NHANH = [['Hôm nay cần làm gì?', 'viec_hom_nay', {}], ['Tháng này lãi bao nhiêu?', 'lai_lo', {}], ['Hôm nay thu chi bao nhiêu?', 'thu_chi', { homNay: 1 }], ['Khách nào còn nợ?', 'no_khach', {}], ['Đơn nào chưa giao?', 'tim_don', { tinh_trang: 'chua_giao' }], ['Món nào chưa có giá nhập?', 'gia_hang', { chua_gia: true }], ['Hàng nào thiếu so với đơn?', 'ton_kho', { loc: 'thieu' }], ['Mình nợ nhà cung cấp nào?', 'no_nha_cung_cap', {}]];
const nhanhCua = (u) => NHANH.map((x, i) => ({ i, cau: x[0], viec: HAM[x[1]][0], gia: !!x[2].chua_gia })).filter((x) => duoc(u, x.viec) && (!x.gia || duoc(u, 'von')));
const traDuoc = (u) => [['von', 'lãi lỗ, thuế'], ['quy', 'thu chi'], ['don', 'khách nợ, đơn hàng'], ['kho', 'hàng trong kho, giá, hạn sử dụng'], ['ncc', 'nợ nhà cung cấp']].filter(([v]) => duoc(u, v)).map(([, t]) => t).join(', ');

/** Chạy 1 hàm cho đúng quyền người hỏi. AI gọi gì thì quyền vẫn xét ở đây. */
async function tra(u, ten, a) {
  const h = Object.hasOwn(HAM, ten) ? HAM[ten] : null;
  if (ten === 'chao') return { cau: `Em xem giúp được: ${traDuoc(u)}; và chỉ chỗ bấm khi hỏi cách làm. Cứ gõ như nói chuyện, ví dụ: ${nhanhCua(u).slice(1, 4).map((x) => `"${x.cau}"`).join(', ')}.` };
  if (!h) return { cau: `Em chưa trả lời được câu này. Em xem được: ${traDuoc(u)}; và chỉ chỗ bấm khi hỏi cách làm.`, khong: true };
  if (!duoc(u, h[0])) return { cau: 'Tài khoản của bạn chưa được xem phần này. Cần thì nhờ chủ cửa hàng mở quyền.' };
  const b = a && typeof a === 'object' && !Array.isArray(a) ? a : {}; return h[1](b.homNay ? { tu: todayVN(), den: todayVN() } : b, u);
}
module.exports = { HAM, KHAI, NHANH, nhanhCua, traDuoc, tra };
