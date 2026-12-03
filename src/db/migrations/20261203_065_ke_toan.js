/**
 * Bot kế toán (03/12/2026): sổ thu chi ghi qua Telegram (chủ đề KẾ TOÁN), đọc ảnh hóa đơn bằng AI.
 * - expenses thêm loại khoản: chi_phi (trừ vào lãi) · nhap_hang (giá vốn đã tính theo đơn → KHÔNG trừ lãi lần 2)
 *   · nop_thue · gop_von · rut_tien · thu_khac; kèm thông tin hóa đơn VAT, người chi, tài khoản, ảnh chứng từ.
 * - ke_toan_chung_tu: ảnh hóa đơn (không phục vụ công khai, chỉ xuất cho kế toán).
 * - ke_toan_nhap: bản nháp chờ người bấm "Lưu" trong Telegram.
 */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const utf8 = (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } };
  await knex.schema.alterTable('expenses', (t) => {
    t.string('loai', 20).notNullable().defaultTo('chi_phi');
    t.boolean('has_invoice').notNullable().defaultTo(false);
    t.integer('vat_rate').nullable();          // 0 / 8 / 10 (%)
    t.integer('vat_amount').unsigned().nullable(); // tiền VAT nằm trong số tiền (đầu vào; với thu_khac là đầu ra)
    t.string('supplier', 120).nullable();      // nhà cung cấp / người nhận / người góp
    t.string('invoice_no', 60).nullable();
    t.string('paid_by', 40).nullable();        // ai chi / ai nhận
    t.string('account', 40).nullable();        // TK công ty / Tiền mặt / ...
    t.integer('receipt_id').unsigned().nullable();
    t.string('source', 20).nullable();         // admin | telegram
    t.string('created_by', 80).nullable();
  });
  await knex.schema.createTable('ke_toan_chung_tu', (t) => {
    utf8(t);
    t.increments('id');
    t.string('mime', 30).notNullable();
    if (isMysql) t.specificType('data', 'MEDIUMBLOB').notNullable(); else t.binary('data').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('ke_toan_nhap', (t) => {
    utf8(t);
    t.increments('id');
    t.text('data').notNullable();              // JSON khoản đọc được
    t.integer('receipt_id').unsigned().nullable();
    t.string('created_by', 80).nullable();
    t.string('status', 10).notNullable().defaultTo('cho'); // cho | luu | bo
    t.integer('expense_id').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('ke_toan_nhap');
  await knex.schema.dropTable('ke_toan_chung_tu');
  await knex.schema.alterTable('expenses', (t) => {
    for (const c of ['loai', 'has_invoice', 'vat_rate', 'vat_amount', 'supplier', 'invoice_no', 'paid_by', 'account', 'receipt_id', 'source', 'created_by']) t.dropColumn(c);
  });
};
