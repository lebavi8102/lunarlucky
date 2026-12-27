/**
 * Chủ shop xác nhận 27/12/2026: Xuân Thịnh có hộp bánh Ken Ju (có trong ảnh, danh sách món còn thiếu) → thêm vào thành phần.
 * Chỉ thêm khi chưa có, các món khác giữ nguyên. Lỗi ở đây không được làm web sập khi khởi động.
 */
exports.up = async function up(knex) {
  try {
    const rows = await knex('products').where({ slug: 'gio-xuan-thinh' }).select('id', 'contents');
    for (const r of rows) {
      const mon = String(r.contents || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (!mon.length || mon.some((x) => /ken\s*ju/i.test(x))) continue;
      mon.splice(1, 0, 'Bánh Ken Ju x 1'); // ngay sau chai vang
      await knex('products').where({ id: r.id }).update({ contents: mon.join('\n') });
    }
  } catch (err) {
    console.error('[migration 069] không thêm được bánh Ken Ju, giữ nguyên:', err.message);
  }
};

exports.down = async function down() {};
