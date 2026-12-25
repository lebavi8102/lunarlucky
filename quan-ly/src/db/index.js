const fs = require('fs');
const path = require('path');
const knex = require('knex');
const config = require('../config');

if (config.db.client !== 'mysql2') {
  fs.mkdirSync(path.dirname(path.resolve(config.db.connection.filename)), { recursive: true });
}

const db = knex({
  client: config.db.client,
  connection: config.db.connection,
  acquireConnectionTimeout: 15000,
  useNullAsDefault: config.db.client !== 'mysql2',
  pool:
    config.db.client === 'mysql2'
      ? // Giữ kết nối rảnh 10 phút để lần bấm sau khỏi nối lại (có keepAlive); MySQL tự đóng sau nhiều giờ nên không gặp "connection lost"
        { min: 0, max: config.nhung ? 5 : 8, idleTimeoutMillis: 600000, acquireTimeoutMillis: 15000 }
      : { afterCreate: (conn, done) => { conn.pragma('foreign_keys = ON'); conn.pragma('journal_mode = WAL'); done(); } },
  migrations: {
    directory: path.join(__dirname, 'migrations'),
    tableName: 'knex_migrations',
  },
});

db.isMysql = config.db.client === 'mysql2';
db.nho = process.env.NHO_SO_LIEU === 'tat' ? { ban: () => '', trong: (f) => f(), doi() {} } : require('./nho')(db);

module.exports = db;
