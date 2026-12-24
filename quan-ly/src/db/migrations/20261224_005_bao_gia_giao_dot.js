/** Báo giá (chốt thì thành đơn) và các đợt giao của một đơn. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const bang = (ten, f) => knex.schema.createTable(ten, (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } f(t); });
  await bang('bao_gia', (t) => {
    t.increments('id');
    t.string('code', 30).notNullable().unique();
    t.string('trang_thai', 5).notNullable().defaultTo('mo'); // mo (chờ khách) | chot (đã thành đơn) | huy
    t.string('khach', 120).nullable(); // trống thì bản in có dòng chấm để điền tay
    t.string('phone', 30).nullable();
    t.string('address', 300).nullable();
    t.string('province', 60).nullable();
    t.string('ngay', 10).notNullable();
    t.integer('hieu_luc').unsigned().notNullable().defaultTo(10); // số ngày
    t.string('phu_de', 80).nullable();
    t.string('don_vi', 20).notNullable().defaultTo('Hộp');
    t.string('kieu', 4).notNullable().defaultTo('gop'); // gop: mua cả các mẫu, có tổng tiền | chon: khách chọn trong các mẫu
    t.boolean('gom_vat').notNullable().defaultTo(true);
    t.text('hang', 'mediumtext').notNullable(); // [{ id (null: hàng khác), ten, sl (null: chưa rõ số lượng), gia, tp }]
    t.string('kem_theo', 500).nullable();
    t.text('quy_cach').nullable();
    t.text('dieu_khoan').nullable();
    t.string('note', 500).nullable(); // ghi chú trong nhà, không in
    t.integer('order_id').unsigned().nullable().references('orders.id').onDelete('SET NULL');
    t.string('created_by', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await bang('giao_dot', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable().references('orders.id').onDelete('CASCADE');
    t.integer('stt').unsigned().notNullable();
    t.string('ngay', 10).notNullable();
    t.string('dia_chi', 300).nullable(); // trống: giao tới địa chỉ của đơn
    t.string('nguoi_nhan', 120).nullable();
    t.string('dt', 30).nullable();
    t.string('note', 200).nullable();
    t.boolean('da_giao').notNullable().defaultTo(false);
    t.timestamp('giao_luc').nullable();
    t.string('giao_by', 120).nullable();
    t.string('created_by', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['order_id', 'stt']);
  });
  await bang('giao_dot_dong', (t) => {
    t.increments('id');
    t.integer('giao_dot_id').unsigned().notNullable().references('giao_dot.id').onDelete('CASCADE');
    t.integer('order_item_id').unsigned().notNullable().index();
    t.integer('qty').unsigned().notNullable();
  });
};
exports.down = async function down(knex) { for (const b of ['giao_dot_dong', 'giao_dot', 'bao_gia']) await knex.schema.dropTableIfExists(b); };
