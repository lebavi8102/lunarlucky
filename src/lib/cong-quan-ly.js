/**
 * Phần mềm quản lý (thư mục quan-ly) chạy chung máy chủ với web, mở ở tên miền riêng QUAN_LY_HOST, số liệu ở database riêng.
 * Không đặt QUAN_LY_HOST thì không nạp gì. Phần mềm lỗi khi khởi động thì web vẫn chạy, cứ 1 phút thử lại.
 */
const host = String(process.env.QUAN_LY_HOST || '').trim().toLowerCase();
let phanMem = null;

function chia(web) {
  if (!host) return web;
  return (req, res) => {
    if (String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '') !== host) return web(req, res);
    if (phanMem) return phanMem(req, res);
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30', 'Cache-Control': 'no-store' });
    return res.end('Phần mềm đang khởi động, chờ một phút rồi tải lại trang.');
  };
}

async function batDau() {
  if (!host || phanMem) return;
  try {
    phanMem = await require('../../quan-ly/nhung')();
    console.log(`[quan-ly] phần mềm quản lý mở ở ${host}`);
  } catch (err) {
    console.error('[quan-ly] chưa khởi động được, 1 phút nữa thử lại:', err.message);
    setTimeout(batDau, 60000).unref();
  }
}

module.exports = { chia, batDau };
