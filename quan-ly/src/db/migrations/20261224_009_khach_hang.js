/** Sổ khách hàng: khách tạo tay hoặc sửa thông tin. Khách chỉ có trong đơn thì vẫn gom từ đơn; khoa (số điện thoại viết gọn) nối hai bên. */
exports.up = (knex) => knex.schema.createTable('khach_hang', (t) => {
  if (knex.client.config.client === 'mysql2') { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
  t.increments('id');
  t.string('khoa', 30).notNullable().unique();
  t.string('ten', 120).notNullable();
  t.string('phone', 30).notNullable();
  t.string('address', 300).nullable();
  t.string('province', 80).nullable();
  t.string('mst', 20).nullable();
  t.string('note', 300).nullable();
  t.string('created_by', 120).nullable();
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
});
exports.down = (knex) => knex.schema.dropTableIfExists('khach_hang');
