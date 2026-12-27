/** Phiếu nhập lưu tạm (kho và tiền chưa đổi), và số tiền giảm của từng dòng hàng trên phiếu nhập. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  if (!(await knex.schema.hasTable('phieu_nhap_tam'))) await knex.schema.createTable('phieu_nhap_tam', (t) => {
    if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.increments('id');
    t.text('ds', 'mediumtext').notNullable(); // [{ id, han, nsx, sl, gia (đơn giá), giam }]
    t.integer('ncc_id').unsigned().nullable().references('nha_cung_cap.id').onDelete('SET NULL');
    t.integer('giam').notNullable().defaultTo(0);
    t.integer('tra').notNullable().defaultTo(0);
    t.string('cach', 10).nullable();
    t.boolean('lay_hd').notNullable().defaultTo(true);
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  // gia_nhap vẫn là giá sau giảm nên giá vốn tính như cũ; giam_dong chỉ để hiện lại Đơn giá và Giảm giá
  if (!(await knex.schema.hasColumn('kho_so', 'giam_dong'))) await knex.schema.alterTable('kho_so', (t) => { t.integer('giam_dong').nullable(); });
};
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('phieu_nhap_tam');
  await knex.raw('ALTER TABLE kho_so DROP COLUMN giam_dong');
};
