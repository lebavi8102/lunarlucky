/** Lịch sử thao tác: ai làm gì, lúc nào, đổi số nào thành số nào. cu: bản chép của thứ vừa xóa để lấy lại được.
 *  Phiên đăng nhập có thêm tên máy, lần dùng gần nhất. Đơn hoàn tiền giữ ngày và số tiền đã trả lại khách. */
const COT = [
  ['sessions', 'user_id', (t) => t.integer('user_id').unsigned().nullable().index()], ['sessions', 'may_ten', (t) => t.string('may_ten', 80).nullable()],
  ['sessions', 'thay_luc', (t) => t.bigInteger('thay_luc').nullable()],
  ['orders', 'hoan_luc', (t) => t.timestamp('hoan_luc').nullable()], ['orders', 'hoan_tien', (t) => t.integer('hoan_tien').nullable()],
];
exports.up = async function up(knex) {
  const mysql = knex.client.config.client === 'mysql2';
  if (!(await knex.schema.hasTable('nhat_ky'))) await knex.schema.createTable('nhat_ky', (t) => {
    if (mysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.increments('id'); t.string('ngay', 10).notNullable().index(); // ngày giờ Việt Nam, để lọc
    t.string('nguoi', 80).nullable().index(); t.string('nhom', 10).notNullable(); t.string('ten', 200).nullable(); t.string('viec', 400).notNullable();
    t.string('href', 120).nullable(); t.text('doi').nullable(); // [[mục, trước, sau]]
    t.string('loai', 20).nullable().index(); if (mysql) t.specificType('cu', 'mediumtext').nullable(); else t.text('cu').nullable(); // loai: bảng của thứ bị xóa
    t.string('lai_boi', 80).nullable(); t.timestamp('lai_luc').nullable(); t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  for (const [b, c, f] of COT) if (!(await knex.schema.hasColumn(b, c))) await knex.schema.alterTable(b, f);
};
exports.down = async function down(knex) { await knex.schema.dropTableIfExists('nhat_ky'); for (const [b, c] of COT) await knex.schema.alterTable(b, (t) => t.dropColumn(c)); };
