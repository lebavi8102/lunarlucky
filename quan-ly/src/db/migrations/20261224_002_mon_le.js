/** Món lẻ, công thức hộp, hạn sử dụng theo lô, phiếu đóng hộp. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const bang = (ten, f) => knex.schema.createTable(ten, (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } f(t); });
  await knex.schema.alterTable('products', (t) => {
    t.string('loai', 4).notNullable().defaultTo('hop'); // hop = hộp bán cho khách | mon = món lẻ để đóng hộp
    t.string('don_vi', 20).nullable();
    t.boolean('co_han').notNullable().defaultTo(false); // món phải ghi hạn sử dụng khi nhập
    t.integer('cong_dong').unsigned().notNullable().defaultTo(0); // tiền công đóng 1 hộp
  });
  await knex.schema.alterTable('kho_so', (t) => { t.string('han_dung', 10).nullable(); }); // lô = món + hạn sử dụng
  await bang('cong_thuc', (t) => {
    t.increments('id');
    t.integer('product_id').unsigned().notNullable().references('products.id').onDelete('CASCADE');
    t.integer('mon_id').unsigned().notNullable().references('products.id').onDelete('RESTRICT');
    t.integer('qty').unsigned().notNullable();
    t.unique(['product_id', 'mon_id']);
  });
  // Công thức riêng của 1 đơn (khách đổi món). Theo đơn + mẫu, không theo dòng, vì đơn web có thể ghi lại dòng hàng
  await bang('cong_thuc_don', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable().references('orders.id').onDelete('CASCADE');
    t.integer('product_id').unsigned().notNullable().references('products.id').onDelete('CASCADE');
    t.integer('cong_dong').unsigned().notNullable().defaultTo(0);
    t.text('ds').notNullable(); // [{ id, sl }]
    t.unique(['order_id', 'product_id']);
  });
  await bang('phieu_dong', (t) => {
    t.increments('id');
    t.string('phieu', 20).notNullable().unique();
    t.integer('product_id').unsigned().notNullable().references('products.id').onDelete('RESTRICT');
    t.integer('order_id').unsigned().nullable().references('orders.id').onDelete('SET NULL');
    t.integer('qty').unsigned().notNullable();
    t.integer('gia_von').unsigned().notNullable(); // giá vốn thật 1 hộp, gồm công đóng
    t.integer('cong_dong').unsigned().notNullable().defaultTo(0);
    t.string('han_som', 10).nullable(); // hạn gần nhất trong hộp
    t.boolean('da_huy').notNullable().defaultTo(false);
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function down(knex) {
  for (const b of ['phieu_dong', 'cong_thuc_don', 'cong_thuc']) await knex.schema.dropTableIfExists(b);
  await knex.schema.alterTable('kho_so', (t) => t.dropColumn('han_dung'));
  await knex.schema.alterTable('products', (t) => t.dropColumns('loai', 'don_vi', 'co_han', 'cong_dong'));
};
