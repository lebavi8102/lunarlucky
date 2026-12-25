/** Một món có nhiều màu: màu nằm ngay trong nhãn lô (han_dung: 2027-10-31~Xanh, xem lib/lo.js), nên cột cần dài hơn và phân biệt đúng từng dấu. SQLite không giới hạn độ dài nên không phải đổi. */
const doi = async (knex, kieu) => { if (knex.client.config.client === 'mysql2') await knex.raw(`ALTER TABLE kho_so MODIFY han_dung ${kieu} NULL`); };
exports.up = (knex) => doi(knex, 'VARCHAR(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin');
exports.down = (knex) => doi(knex, 'VARCHAR(10)');
