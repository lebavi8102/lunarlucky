/** Chạy chung máy chủ với web lunarlucky.vn (đặt QUAN_LY_HOST): web gọi file này để lấy phần mềm; số liệu nằm ở database riêng. */
module.exports = async () => {
  const { nhung, db: c } = require('./src/config');
  if (!nhung) throw new Error('Chưa đặt QUAN_LY_HOST.');
  if (c.client === 'mysql2') { // lần đầu: tạo database riêng cạnh database của web
    const { database, ...noi } = c.connection; const k = await require('mysql2/promise').createConnection(noi);
    try { await k.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]); } finally { await k.end(); }
  }
  const [, moi] = await require('./src/db').migrate.latest(); if (moi.length) console.log('[quan-ly] đã nâng cấp:', moi.join(', '));
  const app = require('./src/app'); require('./src/lib/web').batDau(); require('./src/lib/doc-thu').batDau(); require('./src/lib/bot-chi').batDau(); require('./src/lib/nhac').batDau(); require('./src/lib/tu-sao-luu').batDau(); return app;
};
