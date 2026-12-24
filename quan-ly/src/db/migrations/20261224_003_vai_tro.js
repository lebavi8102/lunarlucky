/** Vai trò từng người dùng: chu | nha (người nhà) | ketoan. xem_von: được xem giá vốn, lãi, báo cáo. */
exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => { t.string('vai', 10).notNullable().defaultTo('nha'); t.boolean('xem_von').notNullable().defaultTo(false); });
  const dau = await knex('users').orderBy('id').first('id'); if (!dau) return;
  await knex('users').update({ xem_von: true }); await knex('users').where({ id: dau.id }).update({ vai: 'chu' }); // tài khoản tạo đầu tiên là chủ
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => t.dropColumn('vai')); await knex.schema.alterTable('users', (t) => t.dropColumn('xem_von'));
};
