/** Số đã đếm và đã nhập theo từng màu chuyển sang mã của màu đó. Tách khỏi 013 để hỏng giữa chừng thì chạy lại được. */
exports.up = (knex) => require('../../lib/mau').tachLo(knex);
exports.down = async () => {};
