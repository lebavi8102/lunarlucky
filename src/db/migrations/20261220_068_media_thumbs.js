/**
 * 20/12/2026: lưu ảnh thu nhỏ vĩnh viễn trong database.
 * Trước đây chỉ giữ trong RAM → mỗi lần deploy / khởi động lại, ảnh đầu tiên mỗi cỡ mất ~2 giây để thu nhỏ lại (web chậm).
 * data rỗng = ảnh gốc đã đủ nhỏ, dùng ảnh gốc.
 */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  await knex.schema.createTable('media_thumbs', (t) => {
    if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.integer('media_id').unsigned().notNullable();
    t.string('k', 16).notNullable(); // "360:webp", "goc:webp", "480:jpg"…
    if (isMysql) t.specificType('data', 'MEDIUMBLOB').notNullable(); else t.binary('data').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.primary(['media_id', 'k']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('media_thumbs');
};
