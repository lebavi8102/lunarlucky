/** Hóa đơn VAT mua hàng: hóa đơn điện tử nhận về (kèm file XML gốc), thư chỉ có đường link, phiếu nhập có lấy hóa đơn hay không. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  const bang = (ten, f) => knex.schema.createTable(ten, (t) => { if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); } f(t); });
  await knex.schema.alterTable('phieu_nhap', (t) => { t.boolean('lay_hd').notNullable().defaultTo(false); });
  await knex.schema.alterTable('nha_cung_cap', (t) => { t.string('mst', 20).nullable(); });
  await bang('hoa_don_vat', (t) => {
    t.increments('id');
    t.string('khoa', 80).notNullable().unique(); // mã số thuế bên bán | mẫu + ký hiệu | số
    t.string('ky_hieu', 20).notNullable(); // gồm cả mẫu số, VD 1C26TAA
    t.string('so', 20).notNullable();
    t.string('ngay', 10).notNullable();
    t.string('ten_ban', 300).notNullable();
    t.string('mst_ban', 20).notNullable();
    t.string('ten_mua', 300).nullable();
    t.string('mst_mua', 20).nullable();
    t.bigInteger('truoc_thue').notNullable().defaultTo(0); // hóa đơn điều chỉnh giảm thì số âm
    t.bigInteger('thue').notNullable().defaultTo(0);
    t.bigInteger('tong').notNullable();
    t.string('thue_suat', 60).nullable(); // "8%, 10%"
    t.string('lq_loai', 5).nullable(); // thay: thay thế hóa đơn khác | dc: điều chỉnh hóa đơn khác
    t.string('lq_khoa', 80).nullable().index();
    t.specificType('xml', isMysql ? 'mediumblob' : 'blob').notNullable(); // giữ nguyên từng chữ để không hỏng chữ ký số
    t.string('phieu', 20).nullable().index().references('phieu_nhap.phieu').onDelete('SET NULL');
    t.string('trang_thai', 4).notNullable().defaultTo(''); // '' | bo: không phải của mình | thay: đã bị hóa đơn khác thay thế
    t.text('khong_phai').nullable(); // các phiếu đã trả lời "Không phải"
    t.string('nguon', 5).notNullable().defaultTo('tay'); // gmail | tay
    t.string('created_by', 120).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await bang('thu_vat', (t) => {
    t.increments('id');
    t.string('khoa', 64).notNullable().unique();
    t.string('ma_thu', 400).nullable(); // Message-ID, để mở đúng thư trong Gmail
    t.string('tu_ten', 200).nullable();
    t.string('tu_mail', 200).nullable();
    t.string('tieu_de', 300).nullable();
    t.timestamp('luc').nullable();
    t.integer('ncc_id').unsigned().nullable().references('nha_cung_cap.id').onDelete('SET NULL');
    t.text('so_trong_thu').nullable(); // các số có trong thư, để tự đóng việc khi hóa đơn đó về
    t.string('trang_thai', 4).notNullable().defaultTo('cho'); // cho | xong | bo
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
};
exports.down = async function down(knex) {
  for (const b of ['thu_vat', 'hoa_don_vat']) await knex.schema.dropTableIfExists(b);
  await knex.schema.alterTable('nha_cung_cap', (t) => t.dropColumn('mst')); await knex.schema.alterTable('phieu_nhap', (t) => t.dropColumn('lay_hd'));
};
