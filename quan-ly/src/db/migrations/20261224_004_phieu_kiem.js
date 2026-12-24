/** Phiếu kiểm kho lưu tạm được, nhóm hàng. Phiếu kiểm cũ (chỉ có dòng trong sổ kho) được chép sang bảng mới. */
exports.up = async function up(knex) {
  const isMysql = knex.client.config.client === 'mysql2';
  await knex.schema.alterTable('products', (t) => { t.string('nhom', 60).nullable(); });
  await knex.schema.createTable('phieu_kiem', (t) => {
    if (isMysql) { t.engine('InnoDB'); t.charset('utf8mb4'); t.collate('utf8mb4_unicode_ci'); }
    t.increments('id');
    t.string('phieu', 40).notNullable().unique();
    t.string('trang_thai', 5).notNullable().defaultTo('tam'); // tam | xong (đã cân bằng kho) | huy
    t.text('ds', 'mediumtext').notNullable(); // [{ id, han, nsx, sl (null: chưa đếm), ton, gia }]; ton, gia: lúc cân bằng
    t.string('note', 200).nullable();
    t.string('created_by', 120).nullable();
    t.string('xong_by', 120).nullable();
    t.timestamp('xong_luc').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  const cu = await knex('kho_so').where({ loai: 'kiem' }).whereNotNull('phieu').orderBy('id'); const gom = new Map();
  for (const k of cu) {
    const ton = Number((await knex('kho_so').where({ product_id: k.product_id }).andWhere('id', '<', k.id).where((q) => (k.han_dung ? q.where({ han_dung: k.han_dung }) : q.whereNull('han_dung'))).sum({ n: 'delta' }).first()).n) || 0;
    const p = gom.get(k.phieu) || { phieu: k.phieu, trang_thai: 'xong', ds: [], note: k.note, created_by: k.created_by, xong_by: k.created_by, xong_luc: k.created_at, created_at: k.created_at };
    p.ds.push({ id: k.product_id, han: k.han_dung || null, sl: ton + k.delta, ton }); gom.set(k.phieu, p);
  }
  for (const p of gom.values()) await knex('phieu_kiem').insert({ ...p, ds: JSON.stringify(p.ds) });
};
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('phieu_kiem');
  await knex.raw('ALTER TABLE products DROP COLUMN nhom'); // knex dựng lại cả bảng trên SQLite, vướng khóa ngoại
};
