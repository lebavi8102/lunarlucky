/** 28/12/2026: hóa đơn VAT nhà cung cấp gửi về email → khớp với khoản đã chuyển tiền trong sổ (lib/hoa-don.js). */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const utf8 = (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } };
  await knex.schema.createTable('ke_toan_hoa_don', (t) => {
    utf8(t);
    t.increments('id');
    t.string('khoa', 120).notNullable().unique(); // MST bán + ký hiệu + số; thư không có XML: mail:<mã thư>
    t.string('ben_ban', 200).nullable();
    t.string('mst_ban', 20).nullable();
    t.string('mst_mua', 20).nullable();
    t.string('ky_hieu', 20).nullable();
    t.string('so', 20).nullable();
    t.string('ngay', 10).nullable();
    t.bigInteger('tong').notNullable().defaultTo(0);
    t.bigInteger('thue').notNullable().defaultTo(0);
    t.integer('thue_suat').nullable();           // trống nếu hóa đơn có nhiều thuế suất
    t.string('mat_hang', 300).nullable();
    t.string('link', 300).nullable();            // file trên Drive của email nhận hóa đơn
    t.string('canh_bao', 200).nullable();
    t.text('chon').nullable();                   // JSON: khoản đang tích trên thẻ
    t.string('status', 10).notNullable().defaultTo('cho'); // cho | khop | bo | thu (thư không có XML)
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('ke_toan_hoa_don_khoan', (t) => {
    utf8(t);
    t.increments('id');
    t.integer('hoa_don_id').unsigned().notNullable().index();
    t.integer('expense_id').unsigned().notNullable().index();
    t.text('truoc').nullable();                  // JSON: thông tin hóa đơn của khoản trước khi khớp, để gỡ thì trả lại
    t.unique(['hoa_don_id', 'expense_id']);
  });
  await knex.schema.alterTable('expenses', (t) => { t.boolean('hoa_don_sheet_ok').notNullable().defaultTo(true); });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('expenses', (t) => { t.dropColumn('hoa_don_sheet_ok'); });
  await knex.schema.dropTable('ke_toan_hoa_don_khoan');
  await knex.schema.dropTable('ke_toan_hoa_don');
};
