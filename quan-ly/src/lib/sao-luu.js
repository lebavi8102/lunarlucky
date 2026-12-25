/** Tải toàn bộ sổ sách ra 1 file Excel. */
const db = require('../db');
const { buildXlsx } = require('./xlsx');
const tt = require('./thu-tien');
const { ORDER_STATUS, PAYMENT_STATUS } = require('./orders');

async function excel() {
  const c = (header, key, width = 14, type = 'text') => ({ header, key, width, type });
  const T = (h, k) => c(h, k, 15, 'money');
  const [don, dong, thu, hang, ncc, nhap, tra, quy, ct, pd, bg, dot, hd, khach] = await Promise.all([
    db('orders').orderBy('id').then(tt.gan), db('order_items as i').join('orders as o', 'o.id', 'i.order_id').orderBy('i.id').select('i.*', 'o.code'),
    db('thu_tien as t').join('orders as o', 'o.id', 't.order_id').orderBy('t.id').select('t.*', 'o.code', 'o.customer_name'), require('./kho').bang({ nghi: true }),
    require('./ncc').danhSach(), db('kho_so as k').join('products as p', 'p.id', 'k.product_id').orderBy('k.id').select('k.*', 'p.name', 'p.sku'),
    require('./tra-hang').danhSach({ limit: 100000 }), require('./so-quy').tatCa(),
    db('cong_thuc as c').join('products as h', 'h.id', 'c.product_id').join('products as m', 'm.id', 'c.mon_id').orderBy('c.id').select('h.name as hop', 'm.name as mon', 'm.don_vi', 'c.qty', 'h.cong_dong'),
    require('./dong-hop').danhSach({ limit: 100000 }), db('bao_gia as b').leftJoin('orders as o', 'o.id', 'b.order_id').orderBy('b.id').select('b.*', 'o.code as don'),
    db('giao_dot_dong as d').join('giao_dot as g', 'g.id', 'd.giao_dot_id').join('orders as o', 'o.id', 'g.order_id').join('order_items as i', 'i.id', 'd.order_item_id').orderBy('g.order_id').orderBy('g.stt').select('g.*', 'o.code', 'i.name', 'd.qty'),
    db('hoa_don_vat').orderBy('ngay').orderBy('id').select(require('./hoa-don-vat').COT), tt.khachHang(),
  ]);
  const pt = (m) => (m === 'cash' ? 'Tiền mặt' : 'Chuyển khoản');
  return buildXlsx([
    { name: 'Đơn hàng', columns: [c('Mã đơn', 'code', 18), c('Ngày đặt', 'created_at', 17, 'datetime'), c('Khách', 'customer_name', 26), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Khu vực', 'province'), c('Ngày giao', 'delivery_date', 12, 'date'), c('Trạng thái', 'tt', 16), c('Thanh toán', 'ttt', 16), c('Số hộp', 'qty', 9, 'number'), T('Tiền hàng', 'subtotal'), T('Giảm giá', 'discount'), T('Điều chỉnh', 'adjustment'), T('Phí giao', 'shipping_fee'), T('Phí VAT', 'vat_fee'), T('Tổng cộng', 'total'), T('Đã thu', 'daThu'), T('Còn nợ', 'no'), T('Giá vốn', 'von'), T('Lãi', 'lai'), c('Ghi chú', 'note', 30)], rows: don.map((o) => ({ ...o, tt: ORDER_STATUS[o.status], ttt: PAYMENT_STATUS[o.payment_status] })) },
    { name: 'Hàng trong đơn', columns: [c('Mã đơn', 'code', 18), c('Tên hàng', 'name', 34), c('Số lượng', 'qty', 10, 'number'), T('Đơn giá', 'price'), T('Thành tiền', 'line_total'), T('Giá nhập', 'unit_cost')], rows: dong },
    { name: 'Báo giá', columns: [c('Mã báo giá', 'code'), c('Ngày lập', 'ngay', 12, 'date'), c('Khách', 'khach', 26), c('Điện thoại', 'phone'), c('Mẫu', 'ten', 34), c('Số lượng', 'sl', 10, 'number'), T('Đơn giá', 'gia'), c('Trạng thái', 'tt', 18), c('Mã đơn', 'don', 18)], rows: bg.flatMap((b) => { const tt1 = require('./bao-gia').tenTT(require('./bao-gia').doc(b)); return JSON.parse(b.hang).map((l) => ({ ...b, ...l, tt: tt1 })); }) },
    { name: 'Đợt giao', columns: [c('Mã đơn', 'code', 18), c('Đợt', 'stt', 7, 'number'), c('Ngày giao', 'ngay', 12, 'date'), c('Tên hàng', 'name', 34), c('Số lượng', 'qty', 10, 'number'), c('Nơi giao', 'dia_chi', 34), c('Người nhận', 'nguoi_nhan', 20), c('Trạng thái', 'tt')], rows: dot.map((d) => ({ ...d, tt: d.da_giao ? 'Đã giao' : 'Chưa giao' })) },
    { name: 'Khách trả tiền', columns: [c('Ngày', 'paid_on', 12, 'date'), c('Mã đơn', 'code', 18), c('Khách', 'customer_name', 26), T('Số tiền', 'amount'), c('Cách trả', 'pt'), c('Ghi chú', 'note', 30), c('Người ghi', 'created_by')], rows: thu.map((t) => ({ ...t, pt: pt(t.method) })) },
    { name: 'Khách hàng', columns: [c('Tên khách', 'ten', 28), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Khu vực', 'province'), c('Mã số thuế', 'mst'), T('Tổng bán', 'tongBan'), T('Đã trả', 'daThu'), T('Còn nợ', 'no'), c('Ghi chú', 'note', 30)], rows: khach },
    { name: 'Hàng hóa', columns: [c('Mã hàng', 'sku'), c('Tên hàng', 'name', 34), c('Loại', 'lh'), c('Nhóm hàng', 'nhom'), T('Giá lẻ', 'price'), T('Giá từ 10', 'gia_10'), T('Giá từ 50', 'gia_50'), T('Giá từ 100', 'gia_100'), T('Giá nhập lẻ', 'cost_price'), T('Giá nhập sỉ', 'cost_price_si'), c('Tồn kho', 'ton', 10, 'number'), c('Khách đặt', 'giu', 10, 'number'), c('Tình trạng', 'tt')], rows: hang.map((h) => ({ ...h, lh: h.loai === 'mon' ? 'Món lẻ' : 'Hộp', ton: h.daDem ? h.ton : null, tt: h.is_active ? 'Đang bán' : 'Ngừng bán' })) },
    { name: 'Sổ kho', columns: [c('Thời gian', 'created_at', 17, 'datetime'), c('Mã hàng', 'sku'), c('Tên hàng', 'name', 34), c('Loại', 'ten', 16), c('Số lượng', 'delta', 10, 'number'), c('Hạn sử dụng', 'han_dung', 12, 'date'), c('Màu', 'mau', 12), c('Phiếu', 'phieu', 16), T('Giá nhập', 'gia_nhap'), c('Ghi chú', 'note', 30), c('Người ghi', 'created_by')], rows: nhap.map((k) => ({ ...k, han_dung: require('./lo').ngay(k.han_dung), mau: require('./lo').tach(k.han_dung).mau, ten: require('./kho').LOAI[k.loai] || 'Đầu kỳ' })) },
    { name: 'Công thức hộp', columns: [c('Mẫu hộp', 'hop', 34), c('Món', 'mon', 34), c('Số lượng 1 hộp', 'qty', 14, 'number'), c('Đơn vị', 'don_vi', 10), T('Công đóng 1 hộp', 'cong_dong')], rows: ct },
    { name: 'Đóng hộp', columns: [c('Thời gian', 'created_at', 17, 'datetime'), c('Phiếu', 'phieu', 16), c('Mẫu hộp', 'name', 34), c('Số hộp', 'qty', 10, 'number'), T('Giá vốn 1 hộp', 'gia_von'), c('Hạn gần nhất', 'han_som', 12, 'date'), c('Mã đơn', 'code', 18), c('Tình trạng', 'tt'), c('Ghi chú', 'note', 30)], rows: pd.map((p) => ({ ...p, tt: p.da_huy ? 'Đã hủy' : 'Đã đóng' })) },
    { name: 'Nhà cung cấp', columns: [c('Mã', 'ma'), c('Tên', 'ten', 30), c('Điện thoại', 'phone'), c('Địa chỉ', 'address', 34), c('Mã số thuế', 'mst'), T('Nợ từ trước', 'no_dau'), T('Tổng mua', 'tongMua'), T('Đã trả', 'daTra'), T('Còn nợ', 'no')], rows: ncc },
    { name: 'Hóa đơn VAT mua hàng', columns: [c('Ngày', 'ngay', 12, 'date'), c('Ký hiệu', 'ky_hieu'), c('Số', 'so', 12), c('Bên bán', 'ten_ban', 36), c('Mã số thuế', 'mst_ban'), T('Trước thuế', 'truoc_thue'), T('Thuế VAT', 'thue'), T('Tổng tiền', 'tong'), c('Thuế suất', 'thue_suat', 12), c('Phiếu nhập', 'phieu', 16), c('Tình trạng', 'tt', 22)], rows: hd.map((h) => ({ ...h, tt: h.trang_thai === 'thay' ? 'Đã bị thay thế' : h.trang_thai === 'bo' ? 'Bỏ qua' : require('./hoa-don-vat').vanDe(h) || (h.phieu ? 'Đã ghép' : 'Chưa ghép') })) },
    { name: 'Trả hàng', columns: [c('Mã phiếu', 'ma', 16), c('Ngày', 'ngay', 12, 'date'), c('Mã đơn', 'code', 18), c('Khách', 'customer_name', 26), T('Tiền hàng trả', 'tien_hang'), T('Phí', 'phi'), T('Đưa lại khách', 'hoan'), c('Tình trạng', 'tt'), c('Ghi chú', 'note', 30)], rows: tra.map((t) => ({ ...t, tt: t.da_huy ? 'Đã hủy' : 'Đã trả' })) },
    { name: 'Sổ quỹ', columns: [c('Ngày', 'ngay', 12, 'date'), c('Mã phiếu', 'ma', 18), c('Loại', 'loai', 26), c('Người nộp/nhận', 'nguoi', 26), T('Thu (+) / Chi (−)', 'tien'), c('Quỹ', 'pt'), c('Người chi', 'chi', 26), c('Ghi chú', 'note', 30)], rows: quy.sort((a, b) => a.ngay.localeCompare(b.ngay)).map((x) => ({ ...x, chi: x.chi === '?' ? 'Chưa rõ' : x.chi, pt: require('./so-quy').tenQuy(x) })) },
  ]);
}
module.exports = { excel };
