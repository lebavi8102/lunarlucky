/**
 * Chủ shop chốt 29/11/2026: toàn web chỉ dùng một mốc "Phản hồi trong 15 phút (giờ hành chính)".
 * Sửa câu hứa "phương án trong 24 giờ" nằm trong bài cẩm nang lưu ở CSDL.
 */
exports.up = async function up(knex) {
  const rows = await knex('posts').select('id', 'content').where('content', 'like', '%phương án trong 24 giờ%');
  for (const r of rows) {
    await knex('posts').where({ id: r.id }).update({
      content: String(r.content).replace(/để nhận phương án trong 24 giờ\./g, 'để nhận phương án. Phản hồi trong 15 phút (giờ hành chính).'),
    });
  }
};

exports.down = async function down() {};
