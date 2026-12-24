/**
 * nguoi_ung: người bỏ tiền riêng chi cho công ty (method rieng), hoặc người được công ty trả lại (loai hoan_ung).
 * ro_nguoi: đã chắc ai bỏ tiền. Khoản cũ của bot thì chưa, vì hồi đó bot tự điền là công ty.
 * sua_tay: người chi và loại đã chọn ở phần mềm, lần sau lấy từ bot không được đè lên.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('expenses', (t) => { t.string('nguoi_ung', 60).nullable(); t.boolean('ro_nguoi').notNullable().defaultTo(true); t.boolean('sua_tay').notNullable().defaultTo(false); });
  await knex('expenses').whereNotNull('web_id').update({ ro_nguoi: false });
};
exports.down = (knex) => knex.schema.alterTable('expenses', (t) => { t.dropColumn('nguoi_ung'); t.dropColumn('ro_nguoi'); t.dropColumn('sua_tay'); });
