/** Mỗi màu một mã: màu là một dòng hàng riêng, nằm dưới dòng tên chung (cha_id). Xem lib/mau.js. */
exports.up = (knex) => knex.schema.alterTable('products', (t) => { t.integer('cha_id').unsigned().nullable().index(); t.string('mau', 30).nullable(); });
exports.down = async (knex) => { await knex.schema.alterTable('products', (t) => t.dropIndex('cha_id')); for (const c of ['cha_id', 'mau']) await knex.raw(`ALTER TABLE products DROP COLUMN ${c}`); }; // lệnh thẳng: knex dựng lại cả bảng products là vướng khóa ngoại
