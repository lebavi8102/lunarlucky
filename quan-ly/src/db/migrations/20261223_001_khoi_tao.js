/** Toàn bộ bảng của phần mềm quản lý. Tiền: số nguyên đồng. Ngày: chữ YYYY-MM-DD giờ Việt Nam. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const bang = (ten, f) => knex.schema.createTable(ten, (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } f(t); });
  const luc = (t, ten = 'created_at') => t.timestamp(ten).notNullable().defaultTo(knex.fn.now());

  await bang('users', (t) => {
    t.increments('id');
    t.string('ten', 80).notNullable();
    t.string('dang_nhap', 60).notNullable().unique();
    t.string('password_hash', 100).notNullable();
    t.integer('phien').unsigned().notNullable().defaultTo(1); // tăng lên = mọi máy đang đăng nhập phải đăng nhập lại
    luc(t);
  });
  await bang('sessions', (t) => { t.string('sid', 128).primary(); t.text('sess').notNullable(); t.bigInteger('expired').notNullable().index(); });
  await bang('settings', (t) => { t.string('key', 60).primary(); t.text('value'); });
  await bang('media', (t) => { t.increments('id'); t.string('mime', 40).notNullable(); t.specificType('data', isMysql ? 'mediumblob' : 'blob').notNullable(); luc(t); });
  await bang('products', (t) => {
    t.increments('id');
    t.integer('web_id').unsigned().nullable().unique(); // mã bên web lunarlucky.vn
    t.string('sku', 60).nullable().index();
    t.string('name', 200).notNullable();
    t.integer('price').unsigned().notNullable().defaultTo(0);
    t.integer('gia_10').unsigned().nullable(); // giá sỉ theo tổng số hộp của đơn
    t.integer('gia_50').unsigned().nullable();
    t.integer('gia_100').unsigned().nullable();
    t.integer('cost_price').unsigned().nullable(); // giá nhập lẻ
    t.integer('cost_price_si').unsigned().nullable();
    t.integer('image_id').unsigned().nullable().references('media.id').onDelete('SET NULL');
    t.boolean('is_active').notNullable().defaultTo(true);
    luc(t);
  });
  await bang('orders', (t) => {
    t.increments('id');
    t.string('code', 30).notNullable().unique();
    t.integer('web_id').unsigned().nullable().unique();
    t.boolean('theo_web').notNullable().defaultTo(false); // còn tự cập nhật theo web; sửa ở đây là thôi
    t.string('web_status', 20).nullable();
    t.string('web_payment', 20).nullable();
    t.string('web_ky', 40).nullable(); // dấu của bản nhận gần nhất, giống thì bỏ qua
    t.string('source', 20).notNullable().defaultTo('other');
    t.string('customer_name', 120).notNullable();
    t.string('phone', 30).nullable().index();
    t.string('address', 300).nullable();
    t.string('province', 60).nullable();
    t.string('nguoi_nhan', 600).nullable(); // đơn tặng: tên · số · địa chỉ người nhận
    t.string('loi_chuc', 1000).nullable();
    t.string('delivery_date', 10).nullable();
    t.string('delivery_slot', 10).nullable();
    t.text('note').nullable();
    t.string('payment_method', 10).notNullable().defaultTo('bank');
    t.string('payment_status', 10).notNullable().defaultTo('pending'); // pending | deposit | paid | refunded
    t.string('status', 12).notNullable().defaultTo('confirmed').index();
    t.integer('subtotal').notNullable();
    t.integer('discount').notNullable().defaultTo(0);
    t.integer('adjustment').notNullable().defaultTo(0);
    t.string('adjustment_note', 200).nullable();
    t.integer('shipping_fee').notNullable().defaultTo(0);
    t.integer('vat_fee').notNullable().defaultTo(0);
    t.decimal('vat_fee_percent', 5, 2).nullable();
    t.integer('total').notNullable();
    t.integer('deposit_amount').notNullable().defaultTo(0);
    t.timestamp('deposit_paid_at').nullable();
    t.timestamp('paid_at').nullable();
    t.timestamp('completed_at').nullable();
    t.text('handled_log').nullable();
    t.string('created_by', 120).nullable();
    luc(t); luc(t, 'updated_at');
  });
  await bang('order_items', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable().references('orders.id').onDelete('CASCADE');
    t.integer('product_id').unsigned().nullable().references('products.id').onDelete('SET NULL');
    t.string('name', 200).notNullable();
    t.integer('price').notNullable();
    t.integer('qty').notNullable();
    t.integer('line_total').notNullable();
    t.integer('unit_cost').unsigned().nullable(); // giá nhập khóa lúc đặt
  });
  await bang('kho_so', (t) => {
    t.increments('id');
    t.integer('product_id').unsigned().notNullable().references('products.id').onDelete('CASCADE');
    t.integer('order_id').unsigned().nullable().references('orders.id').onDelete('SET NULL');
    t.string('loai', 10).notNullable(); // nhap | xuat | kiem | don | tra | dau_ky
    t.integer('delta').notNullable();
    t.string('phieu', 20).nullable().index();
    t.integer('gia_nhap').unsigned().nullable();
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    luc(t);
    t.index(['order_id', 'product_id']);
  });
  await bang('thu_tien', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable().references('orders.id').onDelete('CASCADE');
    t.integer('amount').unsigned().notNullable();
    t.string('paid_on', 10).notNullable();
    t.string('method', 10).notNullable().defaultTo('bank'); // bank | cash
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    luc(t);
  });
  await bang('nha_cung_cap', (t) => {
    t.increments('id');
    t.string('ten', 120).notNullable();
    t.string('phone', 30).nullable();
    t.string('address', 300).nullable();
    t.string('note', 200).nullable();
    t.integer('no_dau').notNullable().defaultTo(0);
    t.string('created_by', 120).nullable();
    luc(t);
  });
  await bang('phieu_nhap', (t) => {
    t.increments('id');
    t.string('phieu', 20).notNullable().unique();
    t.integer('ncc_id').unsigned().nullable().references('nha_cung_cap.id').onDelete('RESTRICT');
    t.integer('tien_hang').unsigned().notNullable().defaultTo(0);
    t.integer('giam').unsigned().notNullable().defaultTo(0);
    t.boolean('da_huy').notNullable().defaultTo(false);
    luc(t);
  });
  await bang('tra_hang', (t) => {
    t.increments('id');
    t.string('ma', 20).notNullable().unique();
    t.integer('order_id').unsigned().notNullable().references('orders.id').onDelete('CASCADE');
    t.string('ngay', 10).notNullable();
    t.integer('tien_hang').unsigned().notNullable();
    t.integer('phi').unsigned().notNullable().defaultTo(0);
    t.integer('hoan').unsigned().notNullable().defaultTo(0);
    t.string('method', 10).notNullable().defaultTo('bank');
    t.boolean('nhap_kho').notNullable().defaultTo(true);
    t.boolean('da_huy').notNullable().defaultTo(false);
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    luc(t);
  });
  await bang('tra_hang_dong', (t) => {
    t.increments('id');
    t.integer('tra_hang_id').unsigned().notNullable().references('tra_hang.id').onDelete('CASCADE');
    t.integer('order_item_id').unsigned().notNullable().index();
    t.integer('qty').unsigned().notNullable();
  });
  await bang('expenses', (t) => {
    t.increments('id');
    t.string('spent_on', 10).notNullable().index();
    t.string('loai', 12).notNullable(); // chi_phi | nhap_hang | nop_thue | rut_tien | thu_khac | gop_von
    t.string('category', 60).notNullable();
    t.integer('amount').unsigned().notNullable();
    t.string('nguoi', 120).nullable();
    t.integer('ncc_id').unsigned().nullable().index();
    t.string('method', 10).notNullable().defaultTo('bank');
    t.string('note', 300).nullable();
    t.string('created_by', 120).nullable();
    luc(t);
  });
};

exports.down = async function down(knex) {
  for (const b of ['expenses', 'tra_hang_dong', 'tra_hang', 'phieu_nhap', 'nha_cung_cap', 'thu_tien', 'kho_so', 'order_items', 'orders', 'products', 'media', 'settings', 'sessions', 'users']) await knex.schema.dropTableIfExists(b);
};
