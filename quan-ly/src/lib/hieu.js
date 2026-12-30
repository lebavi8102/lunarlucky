/**
 * Hiểu câu hỏi ngay trên máy chủ, không gọi ra ngoài: câu quen (lãi, nợ, đơn, kho, thu chi...) trả lời liền, không tốn lượt Google.
 * Cách làm: nhận ra ngày, mã đơn, số tiền → nhận ra ý hỏi → phần chữ còn lại đối chiếu với tên khách, nhà cung cấp, hàng trong sổ.
 * thua = chữ chưa hiểu. Còn chữ thừa thì nơi gọi nhờ Gemini, không tự đoán.
 */
const db = require('../db'); const { ky } = require('./ky'); const { slugify, todayVN } = require('./format'); const timHang = require('../../public/js/tim');

/* ---------- So chữ ---------- */
const DAU = /[\u0300\u0301\u0303\u0309\u0323]/g;
/** Chữ thường, dấu thanh đưa về cuối: "hoá" = "hóa", "thuý" = "thúy". */
const du = (s) => { const n = s.toLowerCase().normalize('NFD'); return n.replace(DAU, '').normalize('NFC') + (n.match(DAU) || []).join(''); };
const tran = (s) => slugify(s).replace(/-/g, '');
const cumCua = (p) => p.split('|').map((c) => c.split(' ').map((w) => ({ d: du(w), k: tran(w) }))).sort((a, b) => b.length - a.length);
const nhoCum = new Map(); const cum = (p) => { if (!nhoCum.has(p)) nhoCum.set(p, cumCua(p)); return nhoCum.get(p); };
/** Gõ có dấu thì phải đúng dấu ("chị" khác "chi", "lại" khác "lãi"); cả câu gõ không dấu thì chữ nào cũng nhận. */
const la = (t, w) => t.d === w.d || (t.tron && t.k === w.k);
const TAT = { ko: 'không', k: 'không', hok: 'không', bn: 'bao nhiêu', bnhieu: 'bao nhiêu', bao: 'bao', sdt: 'số điện thoại', đt: 'điện thoại', dt: 'điện thoại', ncc: 'nhà cung cấp', hsd: 'hạn', sp: 'hàng', dthu: 'doanh thu', ln: 'lợi nhuận', hnay: 'hôm nay', hqua: 'hôm qua', dh: 'đơn hàng', cty: 'công ty', tm: 'tiền mặt', slg: 'số lượng', sl: 'số lượng', kh: 'khách hàng', hd: 'hóa đơn', gn: 'giá nhập', gb: 'giá bán', fb: 'facebook', qc: 'quảng cáo' };

const XUNG = 'anh|chị|cô|chú|bác|em|ông|bà|bạn|khách|bên|nhà|công ty|chi nhánh|cửa hàng|shop|xưởng|của|cho|tên';
const DEM = 'bao giờ|khi nào|lúc nào|bao lâu|bao nhiêu|mấy|là|thì|mà|có|được|đã|đang|còn|rồi|chưa|không|vậy|thế|nhỉ|nhé|ạ|à|ơi|hả|hử|em|anh|chị|tôi|mình|tao|mày|bạn|shop|cửa hàng|của|cho|với|xem|coi|hỏi|kiểm tra|tra|giúp|hộ|dùm|giùm|nào|gì|ai|những|các|tất cả|toàn bộ|tổng|tổng cộng|cộng|hết|số|ngày|trong|ở|từ|đến|tới|tính|ra|vào|đi|bây giờ|hiện tại|hiện|giờ|nay|thôi|cái|con|chiếc|món|hàng|mặt hàng|sản phẩm|loại|mẫu|mã|tiền|đồng|thật|đúng|phải|cần|muốn|biết|lại|này|đó|kia|ấy|và|hay|hoặc|theo|về|như|sao|thế nào|ra sao|tháng|năm|tuần|số lượng|danh sách|liệt kê|kê|người|bên|khách|khách hàng|nhiều|ít|nhất|xong|cùng|luôn|nữa|đều|vẫn|sẽ|mới|gần đây|gần nhất|lần|cuối|báo cáo|số liệu|thông tin|cụ thể|chi tiết|đơn|giao|bán|mua|nhập|đủ|trả|hôm|bữa|qua|trước';

/* ---------- Ngày tháng ---------- */
const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 ? x.toISOString().slice(0, 10) : ''; };
const doiKy = (k) => { const x = ky(k); return { tu: x.from, den: x.to }; };
const cong = (n) => todayVN(n);
/** Bóc phần ngày ra khỏi câu. → { con: câu còn lại, tu, den } */
function ngayThang(cau) {
  let con = ` ${cau} `; const kq = {}; const nay = todayVN(); const [y, m] = nay.split('-').map(Number); const dat = (r) => Object.assign(kq, r);
  const thu = (r, f) => { if (kq.tu || kq.den) return; const x = r.exec(con); if (!x) return; const v = f(x); if (v && (v.tu || v.den)) { dat(v); con = con.replace(x[0], ' '); } };
  const nam = (d, t, n) => { const Y = n ? Number(n.length === 2 ? `20${n}` : n) : y; return iso(Y, Number(t), Number(d)); }; const cuoiThang = (Y, M) => new Date(Date.UTC(Y, M, 0)).toISOString().slice(0, 10);
  const N = '(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}|\\d{2}))?'; const w = (s) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, 'iu');
  thu(w(`(?:từ|tu)?\\s*(?:ngày|ngay)?\\s*${N}\\s*(?:đến|den|tới|toi|-|–)\\s*(?:ngày|ngay)?\\s*${N}`), (x) => ({ tu: nam(x[1], x[2], x[3] || x[6]), den: nam(x[4], x[5], x[6]) }));
  thu(w(`(?:từ|tu)\\s+(?:ngày|ngay)?\\s*${N}`), (x) => ({ tu: nam(x[1], x[2], x[3]) }));
  thu(w(`(?:ngày|ngay)?\\s*${N}`), (x) => { const d = nam(x[1], x[2], x[3]); return { tu: d, den: d }; });
  thu(w('(\\d{1,3})\\s*(?:ngày|ngay)\\s*(?:tới|toi|nữa|nua|sắp tới|sap toi)'), (x) => ({ tu: nay, den: cong(Number(x[1])), toi: Number(x[1]) }));
  thu(w('(\\d{1,3})\\s*(?:ngày|ngay)(?:\\s*(?:qua|gần đây|gan day|trước|truoc|vừa rồi|vua roi))?'), (x) => ({ tu: cong(1 - Number(x[1])), den: nay, soNgay: Number(x[1]) }));
  thu(w('hôm nay|hom nay|bữa nay|bua nay|ngày nay|sáng nay|chiều nay|tối nay|sang nay|chieu nay|toi nay'), () => doiKy('hom-nay'));
  thu(w('hôm qua|hom qua|tối qua|toi qua|ngày qua'), () => doiKy('hom-qua'));
  thu(w('hôm kia|hom kia'), () => ({ tu: cong(-2), den: cong(-2) }));
  thu(w('(?:ngày|ngay|sáng|sang|chiều|chieu|tối|toi|trưa|trua)\\s+mai'), () => ({ tu: cong(1), den: cong(1) }));
  thu(/^\s*mai(?=\s+(?:giao|phải|phai|cần|can|có|co|làm|lam)(?!\p{L}))|(?<=(?:giao|đơn|don|hàng|hang)\s)mai(?=\s*[?.]?\s*$)/u, () => ({ tu: cong(1), den: cong(1) }));
  thu(w('ngày kia|ngay kia'), () => ({ tu: cong(2), den: cong(2) }));
  const dauTuan = -((new Date(nay).getUTCDay() + 6) % 7);
  thu(w('tuần này|tuan nay'), () => ({ tu: cong(dauTuan), den: cong(dauTuan + 6) })); thu(w('tuần (?:trước|rồi|qua)|tuan (?:truoc|roi|qua)'), () => doiKy('tuan-truoc')); thu(w('tuần (?:sau|tới)|tuan (?:sau|toi)'), () => ({ tu: cong(dauTuan + 7), den: cong(dauTuan + 13) }));
  thu(w('tháng này|thang nay|tháng nay'), () => ({ tu: iso(y, m, 1), den: cuoiThang(y, m) })); thu(w('tháng (?:trước|rồi|qua|vừa rồi)|thang (?:truoc|roi|qua|vua roi)'), () => doiKy('thang-truoc')); thu(w('tháng (?:sau|tới)|thang (?:sau|toi)'), () => { const x = new Date(Date.UTC(y, m, 1)); return { tu: x.toISOString().slice(0, 10), den: cuoiThang(x.getUTCFullYear(), x.getUTCMonth() + 1) }; });
  thu(w('(?:tháng|thang|t)\\s*(\\d{1,2})(?:\\s*(?:năm|nam|/|-)\\s*(\\d{4}|\\d{2}))?'), (x) => { const M = Number(x[1]); if (M < 1 || M > 12) return null; const Y = x[2] ? Number(x[2].length === 2 ? `20${x[2]}` : x[2]) : M > m ? y - 1 : y; return { tu: iso(Y, M, 1), den: cuoiThang(Y, M) }; });
  thu(w('quý này|quy nay'), () => doiKy('quy-nay')); thu(w('quý trước|quy truoc'), () => doiKy('quy-truoc')); thu(w('năm nay|nam nay'), () => doiKy('nam-nay')); thu(w('năm (?:ngoái|trước)|nam (?:ngoai|truoc)'), () => doiKy('nam-truoc')); thu(w('(?:năm|nam)\\s*(\\d{4})'), (x) => ({ tu: `${x[1]}-01-01`, den: `${x[1]}-12-31` }));
  thu(w('từ trước tới nay|từ trước đến nay|từ đầu tới giờ|tu truoc toi nay|tu truoc den nay|từ xưa tới nay'), () => ({ tu: '2024-01-01', den: nay }));
  return { con, ...kq };
}

/* ---------- Tên trong sổ ---------- */
async function so() {
  const [don, kh, nc, sp, chi, ds] = await Promise.all([db('orders').distinct('customer_name').pluck('customer_name'), db('khach_hang').pluck('ten'), db('nha_cung_cap').pluck('ten'), db('products').select('name', 'sku', 'nhom'), db('expenses').whereNotNull('nguoi_ung').distinct('nguoi_ung').pluck('nguoi_ung'), require('./nguoi-chi').ds()]);
  const g = (ten) => [...new Set(ten.filter(Boolean).map((t) => `-${slugify(t)}-`))]; const T = { khach: [...don, ...kh], ncc: nc, hang: sp.flatMap((p) => [p.name, p.sku]), nguoi: [...chi, ...ds] };
  // Hỏi đúng một chữ thì phải đúng dấu: "vợ" không phải "vỏ hộp", "Thành" không phải "Thanh". Cả câu không dấu hoặc tên trong sổ ghi không dấu thì so chữ trần.
  const chu = Object.fromEntries(Object.entries(T).map(([l, ten]) => { const m = new Set(); for (const t of ten) { const tr = !/[^\x00-\x7f]/.test(t || ''); for (const w of String(t || '').match(/[\p{L}\p{M}\p{N}]+/gu) || []) { m.add(du(w)); if (tr) m.add(`~${tran(w)}`); } } return [l, m]; })); // eslint-disable-line no-control-regex
  const motChu = (l, x) => x.tron || chu[l].has(x.d) || chu[l].has(`~${x.k}`);
  return { khach: g(T.khach), ncc: g(T.ncc), hang: g(T.hang), nguoi: g(T.nguoi), motChu, sp };
}
const LOAI_HOP = new Set(['hop', 'gio', 'set', 'qua']); const DON_VI = new Set(['hop', 'gio', 'set', 'goi', 'tui', 'lo', 'chai', 'lon', 'thung', 'kg']);

/** Tìm hàng theo chữ gõ tay: trúng hết chữ, hoặc gõ sai một chút nhưng chữ dài nào cũng giống. "cổ phiếu" không ra "kẹo socola". */
function timTen(ds, chu, lay = (p) => ({ ten: p.name, ma: p.sku, nhom: p.nhom })) {
  const { khop, gan } = timHang.tao(ds, lay)(chu); if (khop.length) return khop; const tu = timHang.chuan(chu).split(' ').filter((w) => w.length > 3);
  return tu.length ? gan.filter((p) => { const ten = timHang.chuan(lay(p).ten).split(' '); return tu.every((w) => ten.some((x) => x === w || ((w.length > 5 || (w.length > 4 && !chu.trim().includes(' '))) && timHang.gan(w, x)))); }) : [];
}

/* ---------- Nhận ra ý hỏi ---------- */
const CACH = [
  ['dien_gia_nhap', 'điền giá nhập|ghi giá nhập|sửa giá nhập|nhập giá'], ['giao_xong', 'giao xong|báo đã giao|đánh dấu đã giao|đánh dấu giao'], ['tao_set', 'tạo set|lên set|làm set|tạo giỏ|ghép giỏ|ghép set'], ['bao_gia', 'báo giá|làm báo giá'], ['xuat_vat', 'xuất vat|xuất hóa đơn|hóa đơn vat|hóa đơn đỏ'],
  ['tao_don', 'tạo đơn|lên đơn|lập đơn|thêm đơn|làm đơn|đặt đơn|bán hàng|ghi đơn'], ['tra_hang', 'trả hàng|hoàn hàng|đổi hàng'], ['thu_tien', 'thu tiền|thu nợ|ghi thu nợ|khách trả tiền'], ['huy_don', 'hủy đơn|xóa đơn|hủy hết đơn|xóa hết đơn'], ['them_khach', 'thêm khách|tạo khách|thêm khách hàng|tạo khách hàng'],
  ['nhap_hang', 'nhập hàng|nhập kho|phiếu nhập|hàng về'], ['them_mau', 'thêm màu|ghi màu|chia màu|tạo màu'], ['them_hang', 'thêm hàng|tạo hàng|thêm món|tạo món|thêm sản phẩm|tạo sản phẩm|thêm mã|tạo mã'], ['kiem_hang', 'kiểm hàng|kiểm kho|đếm hàng|đếm kho|chụp ảnh'],
  ['phieu_chi', 'phiếu chi|ghi chi|ghi khoản chi|thêm chi phí|ghi chi phí|nhập chi phí'], ['phieu_thu', 'phiếu thu|ghi thu|ghi khoản thu'], ['nhan_vien', 'nhân viên|thêm tài khoản|tạo tài khoản|thêm người|phân quyền'], ['doi_mat_khau', 'mật khẩu'], ['sao_luu', 'sao lưu|tải dữ liệu'], ['xem_lai', 'xem lãi|xem lỗ|xem lãi lỗ|xem lợi nhuận|xem báo cáo|tính lãi|xuất lợi nhuận|xuất lãi lỗ'],
];
const HOI_CACH = 'làm sao|làm thế nào|bằng cách nào|cách|kiểu gì|như thế nào|ở đâu|chỗ nào|hướng dẫn|chỉ chỗ|chỉ cách|bấm đâu|bấm vào đâu|vào đâu|mở trang|mở';
const DONG_TU = 'hủy|tạo|thêm|lập|lên|ghi|làm|sửa|đổi|xóa|nhập|xuất|đánh dấu|điền|chụp|đếm';
const MUC_CHI = 'quảng cáo|facebook|zalo|vận chuyển|ship|phí ship|cước|lương|thưởng|nhân công|bao bì|điện|nước|điện nước|mặt bằng|thuê nhà|xăng|xăng xe|đi lại|điện thoại|internet|mạng|kế toán|dịch vụ|tiếp khách|quà biếu|thiết kế|hình ảnh|hosting|phần mềm|thiết bị|đồ dùng|phí ngân hàng|nhập hàng|tiền hàng';

const [[[NAO]]] = [cum('nào')]; const THE = cum('thế|chỗ|cách|kiểu|ra').map((c) => c[0]); const XUNG_DAU = cum('anh|chị|cô|chú|bác|em|ông|bà|khách|bên').map((c) => c[0]);
/** Một câu, một ý. → { ten, a, thua } hoặc null khi không ra ý nào. cuoi: câu trước đã hiểu là gì, để hỏi nối "thế tháng trước?". */
async function mot(cau, sach, cuoi) {
  const goc = String(cau).normalize('NFC'); const { con, tu, den, toi, soNgay } = ngayThang(goc); const coNgay = tu || den ? { ...(tu && { tu }), ...(den && { den }) } : {};
  const khongDau = !/[^\x00-\x7f]/.test(goc); // eslint-disable-line no-control-regex
  let t = [...con.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((x) => x[0]).flatMap((s) => { const v = TAT[s.toLowerCase()]; return v && v !== s.toLowerCase() ? v.split(' ').map((w) => ({ s: w, moi: 1 })) : [{ s }]; }).map((x) => ({ ...x, d: du(x.s), k: tran(x.s), tron: !x.moi && khongDau }));
  const tim = (p, dung) => { let co = false; for (const c of cum(p)) for (let i = 0; i + c.length <= t.length; i++) if (c.every((w, j) => la(t[i + j], w) && !t[i + j].giu && !(dung && t[i + j].dung))) { co = true; if (!dung) return true; for (let j = 0; j < c.length; j++) t[i + j].dung = 1; } return co; };
  const co = (p) => tim(p, false); const dung = (p) => tim(p, true);
  const dem = new Set(); for (const p of [DEM, XUNG]) for (const c of cum(p)) for (let i = 0; i + c.length <= t.length; i++) if (c.every((w, j) => la(t[i + j], w))) for (let j = 0; j < c.length; j++) dem.add(t[i + j]);
  t.forEach((x, i) => { if (x.k === 'dong' && t[i - 1] && !/^\d+$/.test(t[i - 1].s) && !['nhieu', 'may', 'nghin', 'ngan', 'trieu'].includes(t[i - 1].k)) dem.delete(x); }); // "trống đồng" là tên, "bao nhiêu đồng" là tiền
  const naoRieng = () => t.some((x, i) => la(x, NAO) && !(t[i - 1] && THE.some((w) => la(t[i - 1], w))));
  const cach = (co(HOI_CACH) || cum(DONG_TU).some((c) => t[0] && c.every((w, j) => t[j] && la(t[j], w)))) && !tu && !den && !co('bao nhiêu|mấy|chưa|tình hình') && !naoRieng() ? CACH.find(([, p]) => co(p)) : null; if (cach) return { ten: 'cach_lam', a: { viec: cach[0] }, thua: [] };
  // Cụm từ hai chữ trở lên trùng tên trong sổ thì giữ lại làm tên: "giỏ Gia Phúc" không phải hỏi giá
  const co2 = (c) => ['khach', 'ncc', 'hang'].some((l) => sach[l].some((n) => n.includes(`-${c.map((x) => slugify(x.s)).join('-')}-`)));
  for (let n = t.length, xong = false; n > 1 && !xong; n--) for (let i = 0; i + n <= t.length && !xong; i++) { const c = t.slice(i, i + n); if ((n > 2 || c.some((x) => !dem.has(x) && !LOAI_HOP.has(x.k))) && co2(c)) { for (const x of c) if (!(XUNG_DAU.some((w) => la(x, w)) && x === c[0])) x.giu = 1; xong = true; } }
  // Mã đơn, số điện thoại, mức tiền, "nhất" / top
  const a = {}; const dtSo = /(?<!\d)\+?\d(?:[ .-]?\d){7,11}(?!\d)/.exec(con); if (dtSo) { a.ten = dtSo[0].trim(); const d = dtSo[0].replace(/\D/g, ''); t = t.filter((x) => !(/^\d+$/.test(x.s) && d.includes(x.s))); }
  const ma = t.find((x) => /^[a-z]{2,4}\d{4,}[a-z0-9]*$/i.test(x.s)); if (ma) { a.ma = ma.s.toUpperCase(); ma.dung = 1; }
  let tien = null; const mt = /(trên|tren|hơn|hon|từ|tu|quá|qua|dưới|duoi)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|củ|cu)(?![\p{L}])/iu.exec(con); if (mt && !/^d/i.test(tran(mt[1]))) { tien = Math.round(Number(mt[2].replace(',', '.')) * (/^(tri|tr|c)/.test(tran(mt[3])) ? 1e6 : 1e3)); const bo = mt[0].match(/[\p{L}\p{M}\p{N}]+/gu).map((x) => x.toLowerCase()); t = t.filter((x) => !bo.includes(x.s.toLowerCase())); }
  const top = /(?:top|nhất|đầu)\s*(\d{1,2})|(\d{1,2})\s*(?:khách|món|hàng|mẫu|đơn|người)\s*(?:nhiều|bán|nợ|mua)/iu.exec(con); const lay = top ? Number(top[1] || top[2]) : co('nhiều nhất|cao nhất|lớn nhất|nhất') && !co('mới nhất|gần nhất') ? 1 : 0; if (top) { t = t.filter((x) => x.s !== (top[1] || top[2])); dung('top|đầu'); }
  // "còn lại" không phải lãi, "chị Thu" không phải thu tiền, "chi Hoa" gõ không dấu là chị Hoa
  t.forEach((x, i) => { const s = t[i + 1]; const tr = t[i - 1]; if (s && x.tron && x.k === 'chi' && [...sach.khach, ...sach.ncc].some((n) => n.includes(`-${s.k}-`)) && !['phi', 'ra', 'tieu', 'tien', 'bao', 'nhung', 'gi', 'cho', 'thang', 'hom', 'tra', 'het'].includes(s.k)) Object.assign(x, { d: du('chị'), tron: false }); if (tr && ['chị', 'anh', 'em', 'cô', 'bác', 'chú', 'bà', 'ông'].some((w) => tr.d === du(w)) && ['thu', 'chi', 'lai', 'loi', 'vat'].includes(x.k) && /^\p{Lu}/u.test(x.s)) x.ten = 1; if (tr?.k === 'con' && x.tron && x.k === 'lai') x.dung = 1; });
  for (const x of t) if (x.ten) Object.assign(x, { d: `~${x.k}`, tron: false });

  let y = null; let yeu = false; const giu = { ...a }; const them = (o) => Object.assign(giu, o); const don = co('đơn|đơn hàng|hóa đơn'); const LAI = 'lãi lỗ|lời lỗ|lãi|lỗ|lời|lợi nhuận|doanh thu|doanh số|bán được'; const traTien = co('trả tiền|khách trả|trả bao nhiêu|đã trả|chuyển khoản|chuyển tiền') && !co('nợ|chưa|đủ|hết|nhà cung cấp|mình trả'); const thuTien = traTien || co('thu nợ|thu tiền|thu được|thu về|thu vào');
  if (co('xin chào|chào em|chào bạn|alo|hello|cảm ơn|làm được gì|làm được những gì|giúp được gì|biết làm gì|hỏi được gì|hỏi gì được|hỏi những gì') && t.length < 8) return { ten: 'chao', a: {}, thua: [] };
  if (co('cần làm gì|phải làm gì|làm gì|việc gì|việc cần làm|việc hôm nay|tình hình|tóm tắt|có gì mới|có gì cần|có việc|nhắc việc')) { y = 'viec_hom_nay'; dung('cần làm gì|phải làm gì|làm gì|việc gì|việc cần làm|việc|tình hình|tóm tắt|có gì mới|có gì cần|có việc|nhắc việc|kinh doanh|làm ăn'); delete coNgay.tu; delete coNgay.den; } else if (co('thuế|vat')) { y = 'thue'; dung('thuế|vat|đóng|nộp|gtgt|giá trị gia tăng|đầu ra|đầu vào|kê khai|tạm tính|quyết toán'); } else if (co('hạn sử dụng|hết hạn|quá hạn|sắp hạn|cận hạn|hạn dùng|hạn|quá đát|hết đát') && !don && !co('nợ')) { y = 'han_su_dung'; dung('hạn sử dụng|hết hạn|quá hạn|sắp hạn|cận hạn|hạn dùng|hạn|quá đát|hết đát|sắp|quá|gần|lô'); if (toi != null) them({ trong_ngay: toi }); else if (soNgay) them({ trong_ngay: soNgay }); else if (den) them({ trong_ngay: Math.max(0, Math.round((Date.parse(den) - Date.parse(todayVN())) / 86400000)) }); delete coNgay.tu; delete coNgay.den; } else if (co('chưa có giá|thiếu giá|chưa ghi giá|không có giá|chưa điền giá|chưa nhập giá|quên giá')) { y = 'gia_hang'; them({ chua_gia: true }); dung('chưa có giá|thiếu giá|chưa ghi giá|không có giá|chưa điền giá|chưa nhập giá|quên giá|nhập|vốn|giá'); } else if (co('bán chạy|chạy nhất|bán nhiều nhất|được mua nhiều|chạy hàng|bán nhiều')) { y = 'hang_ban_chay'; dung('bán chạy|chạy nhất|bán nhiều nhất|được mua nhiều|chạy hàng|bán nhiều|chạy|hộp|giỏ|quà|top'); } else if (co('kho|tồn|tồn kho') && co('bao nhiêu tiền|tiền hàng|giá trị|trị giá|tiền vốn|vốn|đọng')) { y = 'tien_hang_trong_kho'; dung('kho|tồn|tồn kho|tiền hàng|giá trị|trị giá|tiền vốn|vốn|đọng|chôn|nằm|bao nhiêu tiền'); } else if (co('bán được') && don) { y = 'tim_don'; them({ ngay_theo: 'dat' }); dung('bán được|đơn|đơn hàng'); } else if (co(LAI)) { y = 'lai_lo'; if (co('doanh thu|doanh số|bán được') && !co('lãi|lỗ|lời|lợi nhuận')) them({ xem: 'doanh_thu' }); else if (don && co('đơn nào|những đơn|đơn lãi nhất|đơn lỗ nhất|từng đơn')) them({ xem: co('lỗ') && !co('lãi') ? 'don_lo' : 'don' }); dung(`${LAI}|từng|vốn|gộp|ròng|kiếm được|kinh doanh|hộp|đơn hàng`); } else if (co('giá|giá nhập|giá bán|giá vốn|giá sỉ|giá lẻ')) { y = 'gia_hang'; if (co('giá nhập|giá vốn|nhập')) them({ xem: 'nhap' }); dung('giá nhập|giá bán|giá vốn|giá sỉ|giá lẻ|giá|vốn'); } else if (co('nợ|công nợ|chưa trả đủ|chưa trả tiền|chưa trả|chưa thanh toán|trả đủ chưa|trả hết chưa|trả tiền chưa|trả chưa|trả đủ tiền chưa|trả hết tiền chưa|còn thiếu tiền') && !thuTien) {
    y = co('mình nợ|tôi nợ|shop nợ|em nợ|tao nợ|nợ ai|nợ nhà cung cấp|nhà cung cấp|phải trả|nợ bên|cửa hàng nợ|công ty nợ|nợ xưởng') ? 'no_nha_cung_cap' : don ? 'tim_don' : 'no_khach'; if (co('đã giao') && y === 'no_khach') them({ chi_da_giao: true }); if (y === 'tim_don') them({ con_no: true }); dung('nợ|công nợ|thanh toán|thiếu|đơn hàng|đơn|nhà cung cấp|phải trả|xưởng|đã giao|giao|nặng');
  } else if (co('thiếu') && !don && !co('tiền')) { y = 'ton_kho'; them({ loc: 'thieu' }); dung('thiếu|cần mua|so với|phải mua|kho'); } else if (co('thiếu') && don && co('hàng|món|hộp')) { y = 'ton_kho'; them({ loc: 'thieu' }); dung('thiếu|so với|đơn hàng|đơn|đặt|đủ|làm|cho'); } else if (co('số điện thoại|điện thoại|địa chỉ|liên hệ|liên lạc')) { y = 'khach_hang'; dung('số điện thoại|điện thoại|địa chỉ|liên hệ|liên lạc'); } else if (don || co('giao hàng|phải giao|cần giao|chưa giao|đã giao|đang giao|giao cho|giao ngày|giao')) {
    y = 'tim_don'; const tt = co('hủy|bị hủy') ? 'da_huy' : co('trễ|quá hạn|quá hẹn|trễ hẹn|chậm|muộn|lố hẹn') ? 'qua_hen' : co('chưa giao|phải giao|cần giao|chưa xong|đang làm|chưa giao xong|sắp giao') ? 'chua_giao' : co('đang giao') ? 'dang_giao' : co('đã giao|giao xong|giao rồi|hoàn thành') && !co('chưa') ? 'da_giao' : ''; if (tt) them({ tinh_trang: tt });
    if (!tt && (co('đặt|mới|lên đơn|nhận') || (don && !co('giao') && den && den <= todayVN()))) them({ ngay_theo: 'dat' }); dung('trễ hẹn|quá hẹn|quá hạn|lố hẹn|trễ|chậm|muộn|đơn hàng|hóa đơn|đơn|giao hàng|hủy|bị hủy|phải giao|cần giao|chưa giao|đã giao|đang giao|sắp giao|giao|chưa xong|đang làm|hoàn thành|đặt|nhận|sắp|gồm|trạng thái|đến đâu|tới đâu');
  } else if (co('nhập hàng|đã nhập|nhập|mua hàng|mua vào|phiếu nhập|lấy hàng|hàng về')) { y = 'hang_da_nhap'; dung('nhập hàng|đã nhập|nhập|mua hàng|mua vào|phiếu nhập|phiếu|lấy hàng|lấy|hàng về|kho'); } else if (co('quỹ|tiền mặt|ngân hàng|tài khoản|trong két') && !co('thu|chi|tiêu')) { y = 'thu_chi'; them({ xem: 'quy' }); dung('quỹ|sổ quỹ|tiền mặt|ngân hàng|tài khoản|trong két|sổ|công ty'); delete coNgay.tu; delete coNgay.den; } else if (co('thu chi|thu|chi|tiêu|chi phí|chi tiêu|tiền ra|tiền vào|xài') || co(MUC_CHI.replace('|nhập hàng|tiền hàng', '')) || co('tiền hộp|tiền túi|tiền thiệp|tiền vỏ hộp') || thuTien) {
    y = 'thu_chi'; const thu = (traTien || co('thu|thu vào|thu được|tiền vào')) && !co('chi|tiêu|chi phí|xài'); const chi = co('chi|tiêu|chi phí|tiền ra|xài|chi tiêu') && !co('thu|thu chi'); if (thu) them({ chieu: 'thu' }); if (chi) them({ chieu: 'chi' });
    const muc = cum(MUC_CHI).find((c) => t.some((_, i) => c.every((w, j) => t[i + j] && la(t[i + j], w)))); if (muc) { const i = t.findIndex((_, n) => muc.every((w, j) => t[n + j] && la(t[n + j], w))); them({ muc: t.slice(i, i + muc.length).map((x) => x.s).join(' ') }); dung(MUC_CHI); } else if (co('chi phí')) them({ muc: 'chi phí' });
    dung('thu chi|thu vào|thu được|thu tiền|thu nợ|thu về|thu|chi phí|chi tiêu|chi ra|chi|tiêu|tiền ra|tiền vào|xài|trả|phí|khoản|nợ|công ty|chuyển khoản|chuyển tiền'); if (!giu.muc && co('tiền hộp|vỏ hộp|tiền túi|tiền thiệp|mua hộp|in hộp')) { them({ muc: 'bao bì' }); dung('hộp|vỏ|túi|thiệp|in|mua'); }
  } else if (co('tồn kho|tồn|kho|sắp hết|hết hàng|còn hàng|hết|còn')) { y = 'ton_kho'; yeu = !co('tồn kho|tồn|kho|sắp hết|hết hàng|còn hàng|hết'); const loc = co('sắp hết|gần hết|còn ít') ? 'sap_het' : co('hết hàng|hết') && !co('hết bao nhiêu') ? 'het' : ''; if (loc) them({ loc }); dung('tồn kho|tồn|kho|sắp hết|gần hết|còn ít|hết hàng|còn hàng|hết|sắp|gần'); }

  // Tên khách, nhà cung cấp, hàng: lấy đoạn chữ liền nhau dài nhất có trong sổ
  const LA_NGUOI = ['no_khach', 'khach_hang', 'tim_don', 'lai_lo']; const LA_HANG = ['ton_kho', 'gia_hang', 'han_su_dung']; const LA_NCC = ['no_nha_cung_cap', 'hang_da_nhap']; const thuTu = y === 'thu_chi' ? ['nguoi', 'ncc', 'khach', 'hang'] : LA_NCC.includes(y) ? ['ncc', 'hang', 'khach'] : LA_HANG.includes(y) ? (yeu ? ['hang', 'khach', 'ncc'] : ['hang']) : ['khach', 'hang', 'ncc'];
  t.forEach((x, i) => { if (!x.giu && !x.dung && DON_VI.has(x.k) && t[i - 1] && ['may', 'nhieu'].includes(t[i - 1].k) && t.some((z) => z !== x && !z.dung && !dem.has(z) && !DON_VI.has(z.k))) dem.add(x); }); // "còn mấy hộp": hộp là đơn vị, không phải tên
  let doan = null;
  for (let n = t.length; n > 0 && !doan; n--) for (let i = 0; i + n <= t.length && !doan; i++) {
    const c = t.slice(i, i + n); if (c.some((x) => x.dung && !dem.has(x) && !LOAI_HOP.has(x.k)) || c.every((x) => !x.giu && (dem.has(x) || x.dung || LOAI_HOP.has(x.k))) || c.every((x) => /^\d+$/.test(x.s))) continue; if (n > 1 && [c[0], c.at(-1)].some((x) => x.dung)) continue;
    const k = `-${c.map((x) => slugify(x.s)).join('-')}-`; const loai = thuTu.find((l) => sach[l].some((s) => s.includes(k)) && (n > 1 || sach.motChu(l, c[0]))); if (loai) { while (loai !== 'hang' && c.length > 1 && XUNG_DAU.some((w) => la(c[0], w))) c.shift(); doan = { loai, c, chu: c.map((x) => x.s).join(' ') }; }
  }
  const xet = () => t.filter((x) => !x.dung && !dem.has(x) && !doan?.c.includes(x)); let thua = xet();
  if (!doan && thua.length && !LA_NGUOI.includes(y) && !['no_nha_cung_cap', 'viec_hom_nay', 'thue', 'thu_chi'].includes(y)) { // gõ sai hoặc không liền chữ: tìm như ô tìm hàng; không rõ hỏi gì mà còn chữ khác thì không đoán
    const chuTim = thua.map((x) => x.s).join(' '); if ((y || thua.length === t.length) && timTen(sach.sp, chuTim).length) { doan = { loai: 'hang', c: thua, chu: chuTim }; thua = xet(); }
  }
  if (doan?.loai === 'hang' && thua.length) { const c = t.filter((x) => doan.c.includes(x) || thua.includes(x)); const chuTim = c.map((x) => x.s).join(' '); if (timTen(sach.sp, chuTim).length) { doan = { loai: 'hang', c, chu: chuTim }; thua = xet(); } }
  if (!doan && !giu.ten && thua.length && (LA_NGUOI.includes(y) || y === 'no_nha_cung_cap')) { const i = t.indexOf(thua[0]); if (i > 0 && XUNG_DAU.slice(0).some((w) => la(t[i - 1], w)) && thua.every((x, n) => t[i + n] === x)) { doan = { loai: y === 'no_nha_cung_cap' ? 'ncc' : 'khach', c: thua, chu: thua.map((x) => x.s).join(' ') }; thua = []; } } // có gọi anh, chị mà sổ không có tên đó: trả lời là không tìm thấy
  if (yeu && doan && doan.loai !== 'hang') y = null; // "còn anh Hoài?": hỏi nối câu trước, không phải hỏi tồn kho
  // Còn đúng chữ "hộp", "giỏ" hay "món lẻ" thì là hỏi theo loại hàng
  if (thua.length && thua.every((x) => LOAI_HOP.has(x.k) || x.k === 'le')) { if (y === 'ton_kho') them({ loai: thua.some((x) => x.k === 'le') ? 'mon' : 'hop' }); thua = []; }

  const nguoiAy = !doan && cuoi && t.some((x, i) => ['ấy', 'đó', 'này', 'nớ'].some((w) => x.d === du(w)) && t[i - 1] && [...cum(XUNG), ...cum('đơn|món|hàng|giỏ|hộp')].some((c) => c.length === 1 && la(t[i - 1], c[0]))); if (nguoiAy && cuoi.a.ten && !giu.ten) them({ ten: cuoi.a.ten });
  if (doan) {
    const { loai, chu } = doan;
    if (y === 'thu_chi') { if (loai === 'nguoi') them({ nguoi: chu }); else if (loai === 'khach' && traTien) { y = 'khach_hang'; delete giu.chieu; them({ ten: chu }); } else them({ muc: giu.muc || chu }); } else if (y === 'tim_don') them(loai === 'hang' ? { hang: chu } : { ten: chu }); else if (y === 'hang_da_nhap') { if (loai === 'khach') { y = 'tim_don'; them({ ten: chu }); } else them(loai === 'ncc' ? { ncc: chu } : { hang: chu }); } else if (y === 'no_khach' && loai === 'ncc') { y = 'no_nha_cung_cap'; them({ ten: chu }); } else if (y === 'lai_lo' && loai !== 'khach') { if (loai === 'hang') return { ten: 'lai_lo', a: { ...giu, ...coNgay }, thua: doan.c.map((x) => x.s) }; } else if (y && !['viec_hom_nay', 'thue', 'hang_ban_chay', 'tien_hang_trong_kho'].includes(y)) them({ ten: chu });
    if (!y && cuoi && ((loai === 'khach' && LA_NGUOI.includes(cuoi.ten)) || (loai === 'hang' && LA_HANG.includes(cuoi.ten)) || (loai === 'ncc' && LA_NCC.includes(cuoi.ten)))) return { ten: cuoi.ten, a: { ...cuoi.a, ma: undefined, ten: chu, ...coNgay }, thua: thua.map((x) => x.s) };
    if (!y) { if (loai === 'khach' && co('mua|đặt|lấy')) { dung('mua|đặt|lấy|hàng'); thua = xet(); } y = loai === 'khach' ? co('mua|đặt|lấy') || tu ? 'tim_don' : 'khach_hang' : loai === 'ncc' ? 'no_nha_cung_cap' : 'gia_hang'; them({ ten: chu }); }
  }
  if (!y && (giu.ma || giu.ten)) y = giu.ma ? 'tim_don' : 'khach_hang'; if (!y && cuoi && (tu || den) && ['lai_lo', 'thu_chi', 'thue', 'hang_ban_chay', 'tim_don', 'hang_da_nhap'].includes(cuoi.ten)) return { ten: cuoi.ten, a: { ...cuoi.a, tu: undefined, den: undefined, ...coNgay }, thua: thua.map((x) => x.s) };
  if (!y && co('khách|khách hàng') && !thua.length) y = 'khach_hang'; if (!y) return null;
  if (y === 'gia_hang' && !giu.ten && !giu.chua_gia && cuoi?.a.ten && LA_HANG.includes(cuoi.ten)) them({ ten: cuoi.a.ten }); if (tien != null) { if (y === 'no_khach') them({ no_tu: tien }); else thua.push({ s: mt[0].trim() }); } if (lay && ['no_khach', 'no_nha_cung_cap', 'hang_ban_chay'].includes(y)) them({ lay });
  const nhanNgay = ['lai_lo', 'thu_chi', 'thue', 'hang_ban_chay', 'tim_don', 'hang_da_nhap'].includes(y); if (!nhanNgay && (coNgay.tu || coNgay.den) && !(tu === todayVN() && den === tu)) thua.push({ s: 'thời gian' });
  const vt = thua.map((x) => t.indexOf(x)).filter((i) => i >= 0); // cum: đoạn chữ liền từ chữ lạ đầu tới chữ lạ cuối, để nói "không tìm thấy hộp trống đồng" cho đủ tên
  return { ten: y, a: { ...giu, ...(nhanNgay ? coNgay : {}) }, thua: thua.map((x) => x.s), cum: vt.length ? t.slice(vt[0], vt.at(-1) + 1).map((x) => x.s).join(' ') : '' };
}

/** Cả câu; hỏi hai việc bằng "và", dấu phẩy thì tách ra, phần nào cũng hiểu mới nhận. → { ham: [{ ten, a }], thua: [chữ chưa hiểu] } hoặc null */
async function hieu(cau, cuoi = null) {
  const sach = await so(); const phan = String(cau).split(/\s+(?:và|va)\s+|[,;?!]+\s*/iu).map((x) => x.trim()).filter(Boolean);
  if (phan.length > 1 && phan.length <= 3) { const r = []; let truoc = null; for (const p of phan) { const x = await mot(p, sach, truoc); if (x) { r.push(x); truoc = x; } else { r.length = 0; break; } } if (r.length === phan.length && r.every((x) => !x.thua.length) && new Set(r.map((x) => JSON.stringify([x.ten, x.a]))).size === r.length) return { ham: r.map(({ ten, a }) => ({ ten, a })), thua: [] }; }
  const x = await mot(cau, sach, cuoi); return x && { ham: [{ ten: x.ten, a: x.a }], thua: x.thua, cum: x.cum || x.thua.join(' ') };
}
module.exports = { hieu, ngayThang, timTen };
