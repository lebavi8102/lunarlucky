/** 04/12/2026: đánh dấu khoản bot kế toán đã ghi sang Google Sheet "Thu chi Lunar Lucky" (để gửi lại khoản lỗi). */
exports.up = async function up(knex) {
  await knex.schema.alterTable('expenses', (t) => {
    t.boolean('sheet_ok').notNullable().defaultTo(false);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('expenses', (t) => {
    t.dropColumn('sheet_ok');
  });
};
