// Đặt Tối/Sáng và Chuyển động trước khi trang hiện ra, nhớ riêng từng máy
(() => {
  const h = document.documentElement; const doc = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  h.dataset.nen = doc('nen') === 'sang' ? 'sang' : 'toi'; h.dataset.cd = doc('chuyen-dong') === 'tat' ? 'tat' : 'bat';
  addEventListener('gesturestart', (e) => e.preventDefault()); // iPhone: chụm hai ngón không phóng màn hình
})();
