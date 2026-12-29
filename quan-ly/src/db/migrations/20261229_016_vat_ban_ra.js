/** VAT theo từng đơn: đơn có xuất hóa đơn hay không; món mua vào có hóa đơn thuế bao nhiêu; mỗi dòng hàng giữ sẵn tiền VAT mua vào và phần rượu bia trong 1 hộp để đơn đã giao không đổi số khi giá nhập đổi. */
const COT = [
  ['orders', 'xuat_vat', (t) => t.boolean('xuat_vat').notNullable().defaultTo(false)],
  ['products', 'vat_vao', (t) => t.integer('vat_vao').nullable()], // 0: mua không có hóa đơn; 5, 8, 10; null: chưa ghi
  ['order_items', 'vat_vao', (t) => t.integer('vat_vao').nullable()], // VAT mua vào được trừ của 1 hộp, đồng
  ['order_items', 'phan_ruou', (t) => t.double('phan_ruou').nullable()], // 0 → 1
];
exports.up = async function up(knex) { for (const [b, c, f] of COT) if (!(await knex.schema.hasColumn(b, c))) await knex.schema.alterTable(b, f); };
exports.down = async function down(knex) { for (const [b, c] of COT) await knex.raw(`ALTER TABLE ${b} DROP COLUMN ${c}`); };
