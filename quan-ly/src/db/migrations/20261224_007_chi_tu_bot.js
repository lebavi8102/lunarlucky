/** Khoản thu chi do bot kế toán Telegram ghi: web_id là mã khoản bên web, để lấy về nhiều lần không bị trùng. */
exports.up = (knex) => knex.schema.alterTable('expenses', (t) => { t.integer('web_id').unsigned().nullable().unique(); });
exports.down = (knex) => knex.schema.alterTable('expenses', (t) => { t.dropUnique(['web_id']); t.dropColumn('web_id'); });
