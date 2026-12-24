/** da_nhac: việc đã nhắc rồi thì không nhắc lại (sang:ngày, mai:ngày, het:mã hàng, han..., no:mã đơn). users.tb_tat: các nhóm người đó không muốn điện thoại báo. */
exports.up = async (knex) => {
  await knex.schema.createTable('da_nhac', (t) => {
    if (knex.client.config.client === 'mysql2') { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.increments('id'); t.string('khoa', 60).notNullable().unique(); t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.alterTable('users', (t) => t.string('tb_tat', 80).notNullable().defaultTo(''));
};
exports.down = async (knex) => { await knex.schema.alterTable('users', (t) => t.dropColumn('tb_tat')); await knex.schema.dropTableIfExists('da_nhac'); };
