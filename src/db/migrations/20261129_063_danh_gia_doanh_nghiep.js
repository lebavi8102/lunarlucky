/**
 * Đánh giá chuẩn bán hàng (29/11/2026):
 *  - testimonials.proof_note: ghi chú NỘI BỘ về nguồn lời khen (VD "Zalo chị Lan 28/11, đã xin phép đăng") — không bao giờ hiện ra web.
 *  - business_clients: "Doanh nghiệp đã tin chọn" ở trang Quà doanh nghiệp — chỉ hiện khi doanh nghiệp đồng ý (is_active).
 */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  if (!(await knex.schema.hasColumn('testimonials', 'proof_note'))) {
    await knex.schema.alterTable('testimonials', (t) => { t.string('proof_note', 300).nullable(); });
  }
  if (!(await knex.schema.hasTable('business_clients'))) {
    await knex.schema.createTable('business_clients', (t) => {
      if (isMysql) {
        t.engine('InnoDB');
        t.charset('utf8mb4');
        t.collate('utf8mb4_unicode_ci');
      }
      t.increments('id');
      t.string('name', 120).notNullable();          // tên doanh nghiệp hiển thị
      t.integer('logo_id').unsigned().nullable();   // logo (media)
      t.integer('baskets').unsigned().nullable();   // số giỏ đã đặt (không bắt buộc)
      t.string('quote', 300);                       // một câu nhận xét
      t.string('person', 120);                      // người nhận xét, VD "Chị Mai · Phòng Hành chính"
      t.integer('image_id').unsigned().nullable();  // ảnh giỏ đã giao (không bắt buộc)
      t.string('proof_note', 300);                  // ghi chú nội bộ: đồng ý đăng ở đâu, khi nào
      t.boolean('is_active').notNullable().defaultTo(false); // chỉ hiện khi doanh nghiệp đồng ý
      t.integer('sort').notNullable().defaultTo(0);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    });
  }
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('business_clients');
  if (await knex.schema.hasColumn('testimonials', 'proof_note')) {
    await knex.schema.alterTable('testimonials', (t) => { t.dropColumn('proof_note'); });
  }
};
