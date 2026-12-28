const db = require('../db');

/**
 * Cài đặt cửa hàng — chủ shop chỉnh trong /admin/cai-dat.
 * Giá trị mặc định dùng khi chưa có trong DB.
 */
const DEFAULTS = {
  shop_name: 'Lunar Lucky',
  telegram_chat_id: '',
  telegram_seen_chats: '',
  low_stock_threshold: '5',
  telegram_order_thread: '',
  telegram_stock_thread: '',
  telegram_photo_thread: '',
  telegram_ops_thread: '',
  telegram_wholesale_thread: '', // chủ đề Đơn sỉ (/chonsi)
  wholesale_min_qty: '10', // từ bao nhiêu giỏ thì là đơn sỉ
  order_sheet_key: '', // khóa bí mật link CSV bảng đơn (Google Sheets IMPORTDATA)
  order_sheet_url: '', // link file Google Sheets bảng đơn (hiện nút mở trong admin)
  telegram_ship_thread: '',
  telegram_money_thread: '',
  telegram_ketoan_thread: '', // chủ đề KẾ TOÁN (/chonketoan)
  telegram_ketoan_chat_id: '', // nhóm TÀI CHÍNH riêng (gõ /chonketoan ở nhóm đó); trống = dùng nhóm đơn hàng
  ke_toan_tu_ngay: '2026-12-09', // sổ kế toán công ty tính từ ngày này (ngày nộp hồ sơ thành lập)
  ke_toan_b2b_tu_ngay: '', // đơn sỉ đặt từ ngày này mới là của công ty Lunar; trống = đơn sỉ vẫn ký qua Thành Anh Gift
  ke_toan_sheet_url: '', // Apps Script của Google Sheet "Thu chi Lunar Lucky" (/ketnoisheet)
  ke_toan_sheet_key: '',
  ke_toan_nguoi: '', // họ tên người hay bỏ tiền ra chi cho công ty, cách nhau dấu phẩy (/nguoichi)
  ke_toan_stk: '', // tài khoản nào của ai, bot tự học khi bấm Lưu: JSON [{ nh, stk, ten }], ten = 'cong_ty' là của công ty (/stk)
  ke_toan_phan_mem: '', // bản băm mã nối phần mềm quản lý (/noiphanmem)
  ke_toan_hoa_don_key: '', // bản băm mã nối email nhận hóa đơn (/noihoadon)
  ke_toan_vat: '8', // % VAT tạm tính trên doanh thu (giá đã gồm VAT)
  ke_toan_chi_lon: '5000000', // khoản chi từ mức này → nhắc người còn lại xem lại
  ke_toan_bao_cao: '1', // 0 = tắt báo cáo tuần + nhắc VAT
  ke_toan_model: 'claude-haiku-5-5', // mô hình AI đọc tin / hóa đơn (rẻ nhất)
  telegram_consult_thread: '',
  telegram_error_thread: '',
  telegram_chat_thread: '',
  telegram_chat_chat_id: '', // nhóm riêng cho khách Fanpage cần gặp nhân viên (trống = nhóm đơn hàng)
  shop_tagline: 'Luxury Gifts & Hampers',
  shop_phone: '091 800 09 10',
  shop_email: 'lunarlucky.cskh@gmail.com',
  shop_hours: '8:00 – 21:00, tất cả các ngày',
  fanpage_url: 'https://www.facebook.com/Lunarlucky.vn',
  messenger_url: 'https://m.me/Lunarlucky.vn',
  zalo_url: 'https://zalo.me/0918000910',
  bank_id: 'VCB',
  bank_name: 'Vietcombank',
  bank_account: '0000000000',
  bank_holder: 'CONG TY LUNAR LUCKY',
  company_name: '',
  company_bank_id: '',
  company_bank_name: '',
  company_bank_account: '',
  company_bank_holder: '',
  vat_fee_percent: '11',
  payment_hold_hours: '24',
  cod_deposit_percent: '30',
  cod_deposit_min_total: '1000000',
  cod_deposit_min_qty: '2',
  cod_deposit_bulk_qty: '5',
  cod_deposit_bulk_percent: '50',
  shipping_fee: '50000',
  free_ship_threshold: '1500000',
  anh_chuan_hoa: '1', // ảnh sản phẩm mới tải lên (quản trị + đồng bộ Excel) → khung 4:5, rộng 1080–1600px
  min_delivery_days: '1',
  province_min_days: '3',
  // Đơn nhiều giỏ cần thời gian chuẩn bị
  bulk_min_qty: '5',
  bulk_min_days: '2',
  bulk_max_days: '3',
  bulk2_min_qty: '21',
  bulk2_min_days: '5',
  bulk2_max_days: '10',
  bulk3_min_qty: '100',
  daily_capacity: '0',
  ai_learn: '1',
  ai_busy_from: '150',
  ai_voucher_code: '',
  ai_learn_mark: '',
  ai_learn_last: '',
  ai_escalate_qty: '5',
  ai_b2b_bao_ngay: '1', // mùa đơn doanh nghiệp: biết số giỏ + ngân sách là báo người ngay
  // Catalogue Quà Tết doanh nghiệp (PDF) bot Fanpage gửi cho khách; sau N phút bot hỏi lại khách ưng mẫu nào (chủ shop 21/11/2026)
  catalogue_url: 'https://lunarlucky.vn/catalogue/lunar-lucky-catalogue-qua-tet-2027.pdf',
  catalogue_nhac_phut: '4',
  staff_from_hour: '8', // giờ có người trực Pancake (giờ VN)
  staff_to_hour: '24',
  ai_escalate_value: '20000000',
  meta_pixel_id: '',
  ga4_id: '',
  review_request: '1',
  review_delay_hours: '3',
  comment_bot_enabled: '1',
  comment_hide_alert: '1',
  comment_public_reply: 'Dạ Lunar Lucky đã nhắn tin riêng cho {ten} ạ, {ten} xem tin nhắn giúp em nhé 💌',
  ads_report: '1',
  ads_report_last: '',
  fb_token_check_last: '',
  // Ngày giao cuối cùng trước Tết (YYYY-MM-DD) + cách gọi theo âm lịch; để trống thì không hiện
  order_deadline: '2027-02-05',
  order_deadline_label: '29 tháng Chạp',
  // Nghỉ Tết: không nhận giao trong khoảng này (YYYY-MM-DD); để trống = không nghỉ (chủ shop tắt 24/10/2026)
  tet_closed_from: '',
  tet_closed_to: '',
  telegram_admin_only: '1',
  ops_digest: '1',
  // AI tư vấn bán hàng (cần ANTHROPIC_API_KEY trên Render)
  ai_chat_enabled: '1',
  messenger_ai_enabled: '1',
  messenger_le_tan: '1', // 1 = bot Fanpage chỉ làm lễ tân (hỏi nhu cầu, gửi ảnh báo giá, xin Zalo, chuyển nhân viên); 0 = tư vấn đầy đủ
  messenger_pause_hours: '12',
  messenger_daily_cap: '60',
  ai_model: 'claude-haiku-5-5',
  messenger_gather_seconds: '8',
  ai_daily_limit: '500',
  backup_email: '1',
  backup_last: '',
  ops_morning_hour: '7',
  ops_evening_hour: '21',
  ops_morning_last: '',
  ops_evening_last: '',
  announcement: 'Miễn phí giao hàng cho đơn từ 1.500.000₫ · Đặt trước Tết để chọn ngày giao',
  hero_eyebrow: 'LUNAR LUCKY · QUÀ TẾT 2027',
  hero_title: 'Trao quà tinh tế / Gửi trọn thịnh vượng',
  hero_subtitle:
    'Giỏ quà Tết cao cấp biếu gia đình, sếp, đối tác hay tặng nhân viên. Hà Nội giao đúng ngày bạn hẹn, tỉnh khác 2–4 ngày.',
};

let cache = null;
let cacheAt = 0;

async function all() {
  if (cache && Date.now() - cacheAt < 30_000) return cache;
  const rows = await db('settings').select('key', 'value');
  const out = { ...DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  cache = out;
  cacheAt = Date.now();
  return out;
}

async function save(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in DEFAULTS)) continue;
    const v = value == null ? '' : String(value);
    const exists = await db('settings').where({ key }).first();
    if (exists) await db('settings').where({ key }).update({ value: v });
    else await db('settings').insert({ key, value: v });
  }
  cache = null;
}

module.exports = { all, save, DEFAULTS };
