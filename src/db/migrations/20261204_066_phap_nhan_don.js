/**
 * Pháp nhân bán từng đơn (04/12/2026): trước khi Công ty TNHH TM Lunar Lucky có MST + hóa đơn,
 * hợp đồng doanh nghiệp ký qua Thành Anh Gift → đơn đó KHÔNG phải doanh thu công ty Lunar.
 * orders.phap_nhan: 'lunar' | 'thanh_anh' | null (null = tự xác định theo quy tắc trong lib/phap-nhan.js)
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('orders', (t) => {
    t.string('phap_nhan', 20).nullable();
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('orders', (t) => {
    t.dropColumn('phap_nhan');
  });
};
