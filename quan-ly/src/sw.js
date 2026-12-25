// Chạy trên điện thoại kể cả khi không mở phần mềm: nhận thông báo, và giữ trang vừa xem để mở lại ngay.
// Trang giữ tối đa 30 phút, xóa hết khi đăng xuất hoặc vừa ghi gì; trang hiện ra xong luôn hỏi máy chủ xem số liệu còn mới không (js/nhanh.js).
const GIU = /*GIU*/; const LAU = 30 * 60000; const NHIEU = 40;
const dang = new Map(); let doi = 0; let vuaGhi = 0; let xoa = Promise.resolve();
const giuDuoc = (u) => u.origin === self.location.origin && GIU.test(u.pathname) && !/[?&](xuat|in|xong)=/.test(u.search);
const boHet = () => { doi++; dang.clear(); xoa = caches.delete('trang'); return xoa; };
const cat = async (href, res, lan) => {
  if (!res.ok || res.redirected || !res.headers.get('X-Ban') || lan !== doi) return;
  const h = new Headers(res.headers); h.set('X-Luc', Date.now()); const than = await res.blob(); if (lan !== doi) return;
  const c = await caches.open('trang'); await c.put(href, new Response(than, { status: 200, headers: h })); if (lan !== doi) { await c.delete(href); return; }
  const k = await c.keys(); for (const x of k.slice(0, Math.max(0, k.length - NHIEU))) await c.delete(x);
};
const tim = async (href) => {
  const r = await (await caches.open('trang')).match(href, { ignoreVary: true }); return r && Date.now() - Number(r.headers.get('X-Luc')) < LAU ? r : null;
};
/** Tải sẵn một trang; đang tải rồi thì dùng chung lượt đó. */
const layTruoc = (href) => {
  if (dang.has(href)) return dang.get(href); const lan = doi;
  const p = fetch(href, { headers: { 'X-San': '1' }, credentials: 'same-origin' }).then(async (r) => { const b = r.clone(); await cat(href, b, lan); return r.ok && !r.redirected && r.headers.get('X-Ban') ? r : null; }).catch(() => null).finally(() => { if (dang.get(href) === p) dang.delete(href); });
  dang.set(href, p); return p;
};
const moTrang = async (e) => {
  const { href } = new URL(e.request.url); await xoa; const lan = doi;
  if (e.request.cache === 'default' && Date.now() - vuaGhi > 3000) { // vừa ghi xong thì luôn hỏi máy chủ, để còn hiện câu báo "Đã lưu"
    const r = await tim(href) || await dang.get(href)?.then((x) => x && x.clone()); if (r && lan === doi) return r;
  }
  const r = await fetch(e.request); e.waitUntil(cat(href, r.clone(), lan).catch(() => {})); return r;
};
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== self.location.origin) return;
  if (e.request.method !== 'GET') { vuaGhi = Date.now(); e.waitUntil(boHet()); return; }
  if (e.request.mode === 'navigate' && giuDuoc(u)) e.respondWith(moTrang(e));
});
self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data?.lay)) return;
  e.waitUntil((async () => { await xoa; for (const x of e.data.lay.slice(0, 8)) { const u = new URL(x, self.location.origin); if (giuDuoc(u) && !(await tim(u.href))) await layTruoc(u.href); } })());
});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([boHet(), self.clients.claim()])));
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
