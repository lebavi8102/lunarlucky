/** Ai mở được gì. Đường dẫn không có trong bảng DUONG thì chỉ chủ vào được, nên thêm trang mới phải khai ở đây. */
const VAI = { chu: 'Chủ', nha: 'Người nhà', ketoan: 'Kế toán', nvkho: 'Nhân viên kho' };
const GOM = { nha: ['chung', 'ban', 'don', 'thu', 'kho', 'dem', 'phieu'], ketoan: ['chung', 'don', 'thu', 'quy', 'ncc'], nvkho: ['dem'] };
const THEM = { nha: ['von', 'quy', 'ncc'], ketoan: ['von', 'phieu'] }; // chủ bật "xem giá vốn, lãi"
const PHU = Object.keys(VAI).filter((v) => v !== 'chu'); // các vai chủ được cấp cho người khác
const DAU = { nvkho: '/kiem-hang' }; // vai không có Tổng quan thì mở phần mềm là vào thẳng trang này

// chung: tổng quan, thông báo, hỏi số liệu · dem: đếm số lượng, ghi hàng mới về, chụp ảnh, thêm món chưa có tên (không thấy giá, không đổi tên) · ban: bán, sửa đơn · don: xem đơn, khách · thu: thu tiền khách · kho: hàng hóa, nhập, kiểm, đóng · phieu: xem phiếu nhập · quy: sổ quỹ · ncc: nhà cung cấp · von: giá vốn, lãi, báo cáo
const DUONG = [
  ['GET', /^\/$/, 'chung'], ['GET', /^\/media\/\d+$/, 'moi'], ['GET', /^\/khac$/, 'chung'], ['*', /^\/thong-bao(\/(moi|may|tat|thu|loai))?$/, 'chung'], ['GET', /^\/cai-dat$/, 'moi'], ['POST', /^\/cai-dat\/mat-khau$/, 'moi'],
  ['*', /^\/hoi$/, 'chung'], // từng câu xét quyền riêng trong lib/hoi.js
  ['*', /^\/ban-hang$/, 'ban'], ['GET', /^\/ban-hang\/(qr|mon)$/, 'ban'], ['*', /^\/tao-set$/, 'ban'], ['GET', /^\/tao-set\/kho\/\d+$/, 'ban'],
  ['*', /^\/bao-gia\/(tao|\d+\/sua)$/, 'ban'], ['GET', /^\/bao-gia(\/\d+(\/in)?)?$/, 'don'], ['POST', /^\/bao-gia(\/\d+\/(chot|huy|mo-lai))?$/, 'ban'],
  ['POST', /^\/don-hang\/\d+\/dot(\/\d+(\/(xong|chua|xoa))?)?$/, 'ban'], ['GET', /^\/don-hang\/\d+\/(phieu-giao|qr)$/, 'don'],
  ['GET', /^\/(don-hang|khach-hang)(\/[^/]+)?$/, 'don'], ['GET', /^\/hoa-don\/\d+\/in$/, 'don'],
  ['POST', /^\/don-hang\/\d+\/(thu|hoan-tien)$/, 'thu'], ['POST', /^\/thu-tien\/\d+\/xoa$/, 'thu'], ['POST', /^\/khach-hang\/[^/]+\/thu-no$/, 'thu'],
  ['POST', /^\/don-hang\/\d+\/vat$/, 'von'], ['POST', /^\/don-hang\/\d+\/(trang-thai|xong|sua|dieu-chinh)$/, 'ban'], ['POST', /^\/khach-hang(\/[^/]+\/(sua|xoa))?$/, 'ban'],
  ['*', /^\/tra-hang\/tao$/, 'ban'], ['GET', /^\/tra-hang(\/\d+)?$/, 'don'], ['POST', /^\/tra-hang(\/\d+\/huy)?$/, 'ban'],
  ['GET', /^\/nhap-hang\/PN[^/]*$/, 'phieu'], ['POST', /^\/nhap-hang\/PN[^/]*\/doi-ncc$/, 'ncc'],
  ['*', /^\/kiem-hang(\/(ds|mon(\/\d+(\/(xoa-)?mau)?)?))?$/, 'dem'], ['*', /^\/hang-moi-ve(\/ds)?$/, 'dem'],
  ['GET', /^\/gia-nhap$/, 'kho'], ['POST', /^\/gia-nhap\/\d+$/, 'kho'], // còn phải xem được giá vốn, xét trong routes/gia-nhap.js
  ['*', /^\/(hang-hoa|nhap-hang|kiem-kho|xuat-khac|dong-hop)(\/|$)/, 'kho'], ['GET', /^\/(can-mua|han-dung)$/, 'kho'],
  ['*', /^\/nha-cung-cap(\/|$)/, 'ncc'], ['*', /^\/hoa-don-vat(\/|$)/, 'ncc'], ['*', /^\/so-quy(\/|$)/, 'quy'], ['GET', /^\/bao-cao(\/thang\/[\d-]+)?$/, 'von'],
];
function duoc(u, viec) {
  if (!u) return false;
  if (u.vai === 'chu') return true;
  return viec === 'moi' || (GOM[u.vai] || []).includes(viec) || (!!u.xem_von && (THEM[u.vai] || []).includes(viec));
}
const can = (method, path) => (DUONG.find(([m, r]) => (m === '*' || m === (method === 'HEAD' ? 'GET' : method)) && r.test(path)) || [])[2] || 'chu';

function gac(req, res, next) {
  if (duoc(req.user, can(req.method, req.path))) return next();
  if (req.method === 'GET' && DAU[req.user.vai] && ['/', '/khac'].includes(req.path)) return res.redirect(DAU[req.user.vai]);
  res.status(403).render('loi', { title: 'Chưa được phép', chu: 'Tài khoản của bạn không dùng được phần này. Cần thì nhờ chủ cửa hàng mở quyền.' });
}
module.exports = { VAI, PHU, duoc, can, gac };
