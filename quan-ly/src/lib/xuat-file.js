/** Nút "Xuất file": tải đúng danh sách đang xem ra Excel. Cột tiền vốn chỉ có khi người tải được xem giá vốn. */
const { buildXlsx } = require('./xlsx');
const { todayVN } = require('./format');

const c = (header, key, width = 14, type = 'text') => ({ header, key, width, type });
const T = (header, key) => c(header, key, 15, 'money');
const S = (header, key, width = 11) => c(header, key, width, 'number');

function gui(res, ten, columns, rows) {
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${ten}-${todayVN().replace(/-/g, '')}.xlsx"`)
    .send(buildXlsx([{ name: ten.replace(/-/g, ' '), columns: columns.filter(Boolean), rows }]));
}
const HANG = (von) => [c('Loại hàng', 'lh', 12), c('Nhóm hàng', 'nhom', 18), c('Mã hàng', 'sku'), c('Tên hàng', 'name', 38), c('Đơn vị', 'don_vi', 10), T('Giá bán', 'price'), T('Giá từ 10', 'gia_10'), T('Giá từ 50', 'gia_50'), T('Giá từ 100', 'gia_100'), von && T('Giá vốn', 'cost_price'), von && T('Giá nhập sỉ', 'cost_price_si'), S('Tồn kho', 'tonDem'), S('Khách đặt', 'giu'), c('Có hạn sử dụng', 'ch', 16), c('Đang kinh doanh', 'kd', 16)];
const dongHang = (h) => ({ ...h, lh: h.loai === 'mon' ? 'Món lẻ' : 'Hộp quà', price: h.price || null, tonDem: h.daDem ? h.ton : null, ch: h.loai === 'mon' ? (h.co_han ? 'Có' : 'Không') : '', kd: h.is_active ? 'Có' : 'Không' });
const KIEM = (von) => [c('Mã hàng', 'ma'), c('Tên hàng', 'ten', 38), c('Nhóm hàng', 'nhom', 18), c('Đơn vị', 'dvt', 10), c('Hạn sử dụng', 'han', 14, 'date'), S('Tồn kho', 'ton'), S('Thực tế', 'sl'), S('SL lệch', 'lech'), von && T('Giá trị lệch', 'gt')];
/** Cột lãi lỗ của từng đơn, dùng cho file Đơn hàng và file Báo cáo. o: đơn đã qua tt.gan(). */
const LAI = [T('Tiền bán', 'doanhThu'), T('Tiền vốn', 'xVon'), T('VAT bán ra', 'xRa'), T('VAT mua vào', 'xVao'), T('Thuế phải đóng', 'xThue'), T('Tiền lãi', 'xLai')];
const dongLai = (o) => ({ ...o, xVon: o.thieuVon ? null : o.von, xRa: o.vat ? o.vat.ra : null, xVao: o.vat ? o.vat.vao : null, xThue: o.vat ? o.vat.nop : null, xLai: o.thieuVon ? null : o.lai });
module.exports = { LAI, dongLai, c, T, S, gui, HANG, dongHang, KIEM };
