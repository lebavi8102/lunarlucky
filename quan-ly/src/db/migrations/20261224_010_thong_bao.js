/** Chuông thông báo và các máy nhận thông báo đẩy. users.tb_doc: thông báo mới nhất người đó đã xem. */
exports.up = async (knex) => {
  const bang = (ten, lam) => knex.schema.createTable(ten, (t) => {
    if (knex.client.config.client === 'mysql2') { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.increments('id'); lam(t); t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await bang('thong_bao', (t) => {
    t.string('loai', 10).notNullable(); t.string('ten', 200).notNullable(); t.string('chu', 300).nullable();
    t.string('tien', 200).nullable(); // phần có giá nhập, chỉ người được xem mới thấy
    t.string('href', 120).nullable(); t.string('nguoi', 80).nullable();
  });
  await bang('may_nhan', (t) => {
    t.string('khoa', 64).notNullable().unique(); // mã băm của địa chỉ nhận
    t.integer('user_id').unsigned().notNullable().index(); t.integer('phien').notNullable();
    t.text('noi').notNullable(); t.string('p256dh', 120).notNullable(); t.string('auth', 40).notNullable();
  });
  await knex.schema.alterTable('users', (t) => t.integer('tb_doc').unsigned().notNullable().defaultTo(0));
};
exports.down = async (knex) => { await knex.schema.alterTable('users', (t) => t.dropColumn('tb_doc')); await knex.schema.dropTableIfExists('may_nhan'); await knex.schema.dropTableIfExists('thong_bao'); };
