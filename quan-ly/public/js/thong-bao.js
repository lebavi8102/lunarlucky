// Chuông: số chưa xem, và bật thông báo trên máy đang dùng.
(() => {
  const nut = document.querySelector('[data-chuong]'); if (!nut) return; const { csrf, may } = nut.dataset;
  const hien = (n) => { const b = nut.querySelector('b'); b.hidden = !n; b.textContent = n > 99 ? '99+' : n; nut.setAttribute('aria-label', n ? `Thông báo, ${n} chưa xem` : 'Thông báo'); };
  const demLai = async () => { try { const r = await fetch('/thong-bao/moi', { redirect: 'error' }); if (r.ok) hien((await r.json()).n); } catch (_) { /* mất mạng thì giữ số cũ */ } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) demLai(); });
  const gui = async (viec, o = {}) => { let r; try { r = await fetch(`/thong-bao/${viec}`, { method: 'POST', redirect: 'error', headers: { 'x-csrf-token': csrf }, body: new URLSearchParams(o) }); } catch (_) { throw new Error('Mất mạng, thử lại.'); } const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Tải lại trang rồi thử lại.'); return d; };

  const duoc = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (duoc) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'thong-bao') demLai(); });
  const dangNhan = async () => { const r = duoc && Notification.permission === 'granted' && await navigator.serviceWorker.getRegistration('/'); return r ? r.pushManager.getSubscription() : null; };
  // Đăng nhập lại hoặc đổi mật khẩu thì ghi lại máy này cho người đang dùng
  const noi = dangNhan().then(async (d) => { if (d && !may) await gui('may', { may: JSON.stringify(d) }); return d; }).catch(() => null);

  // Chọn việc cần báo: riêng từng người, máy nào của người đó cũng theo
  for (const b of document.querySelectorAll('[data-nhom]')) b.addEventListener('click', async () => {
    const loi = document.querySelector('[data-loi-nhom]'); const bat = b.getAttribute('aria-checked') !== 'true'; const dat = (x) => { b.setAttribute('aria-checked', x); const ds = [...document.querySelectorAll('[data-nhom]')]; document.querySelector('[data-dem-nhom]').textContent = `${ds.filter((y) => y.getAttribute('aria-checked') === 'true').length}/${ds.length} bật`; };
    loi.textContent = ''; b.disabled = true; dat(bat); try { await gui('loai', { ma: b.dataset.nhom, bat: bat ? 1 : 0 }); } catch (x) { dat(!bat); loi.textContent = x.message; } b.disabled = false;
  });

  const o = document.querySelector('[data-bat-tb]'); if (!o) return;
  const $ = (s) => o.querySelector(s); const chu = $('[data-chu]'); const loi = $('[data-loi]'); const cho = (k, x) => { $(`[data-${k}]`).hidden = !x; };
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ve = (d) => {
    const chan = duoc && Notification.permission === 'denied'; const dat = !!d; o.classList.toggle('bat', dat); cho('bat', duoc && !chan && !dat); cho('thu', dat); cho('tat', dat); cho('ip', !duoc && iphone && window.isSecureContext); 
    chu.textContent = dat ? 'Máy này đang nhận thông báo.' : chan ? 'Máy đang chặn thông báo. Vào Cài đặt của máy, tìm Lunar Lucky và cho phép thông báo.'
      : duoc ? 'Có phiếu nhập hoặc đơn mới là máy này báo ngay.' : !window.isSecureContext ? 'Bản thử trong Wi-Fi chưa bật được. Bản trên web mới bật được.' : iphone ? 'iPhone cần thêm phần mềm ra màn hình chính trước:' : 'Trình duyệt này không nhận được thông báo. Mở bằng Chrome hoặc Safari.';
  };
  const lam = (k, viec) => $(`[data-${k}]`).addEventListener('click', async (e) => { const b = e.currentTarget; loi.textContent = ''; b.disabled = true; try { await viec(); } catch (x) { loi.textContent = x.message; } b.disabled = false; });
  noi.then(ve);
  lam('bat', async () => {
    if (await Notification.requestPermission() !== 'granted') { ve(null); if (Notification.permission !== 'denied') loi.textContent = 'Chưa cho phép thông báo.'; return; }
    await navigator.serviceWorker.register('/sw.js'); const { pushManager } = await navigator.serviceWorker.ready;
    const c = atob(o.dataset.khoa.replace(/-/g, '+').replace(/_/g, '/')); const xin = { userVisibleOnly: true, applicationServerKey: Uint8Array.from(c, (x) => x.charCodeAt(0)) };
    let d; try { d = await pushManager.subscribe(xin); } catch (_) { try { await (await pushManager.getSubscription())?.unsubscribe(); d = await pushManager.subscribe(xin); } catch (x) { throw new Error('Máy chưa bật được thông báo, thử lại sau ít phút.'); } }
    try { await gui('may', { may: JSON.stringify(d) }); } catch (x) { await d.unsubscribe(); throw x; } ve(d);
  });
  lam('tat', async () => { await gui('tat'); await (await dangNhan())?.unsubscribe(); ve(null); });
  lam('thu', async () => { const { kq } = await gui('thu'); if (kq === 'mat') { await (await dangNhan())?.unsubscribe(); ve(null); } if (kq !== 'ok') throw new Error(kq === 'mat' ? 'Máy này đã thôi nhận, bấm Bật thông báo lại.' : 'Chưa gửi được, thử lại sau ít phút.'); });
})();
