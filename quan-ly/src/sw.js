// Chạy trên điện thoại kể cả khi không mở phần mềm: nhận thông báo và mở đúng trang khi bấm vào. Không lưu trang nào để xem ngoại tuyến.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let t = {}; try { t = e.data.json(); } catch (_) { /* không đọc được thì vẫn báo có việc mới */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(t.ten || 'Lunar Lucky', { body: t.chu || 'Có thông báo mới.', icon: '/img/apple-touch-icon.png', data: t.href || '/thong-bao' });
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('thong-bao');
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const u = new URL(e.notification.data || '/', self.location.origin); if (u.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const [c] = await self.clients.matchAll({ type: 'window' });
    if (c) try { await c.focus(); await c.navigate(u.href); return; } catch (_) { /* trang cũ không điều khiển được thì mở trang mới */ }
    await self.clients.openWindow(u.href);
  })());
});
