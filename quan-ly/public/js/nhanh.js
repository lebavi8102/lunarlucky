// Mở trang nhanh: tải sẵn các mục ở thanh dưới, trang đã mở thì hiện lại ngay rồi hỏi máy chủ xem số liệu còn mới không.
// Hỏng file này thì phần mềm vẫn mở trang như cũ.
(() => {
  const H = document.documentElement; const ban = H.dataset.soBan; if (!ban || !('serviceWorker' in navigator) || !window.caches) return;
  const sw = navigator.serviceWorker; sw.register('/sw.js').catch(() => {});
  const gui = (o) => sw.controller?.postMessage(o); const lay = (ds) => ds.length && gui({ lay: ds });
  let dangNhap = false; for (const k of ['input', 'click']) document.addEventListener(k, (e) => { if (!e.target.closest?.('a[href]')) dangNhap = true; }, true); // đang làm dở thì không tự tải lại
  const dangDo = () => dangNhap || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

  // Tải lại đúng trang này từ máy chủ; 5 giây một lần là nhiều nhất
  const taiLai = async () => {
    const k = `tai-lai ${location.href}`; try { if (Date.now() - Number(sessionStorage.getItem(k) || 0) < 5000) return; sessionStorage.setItem(k, Date.now()); } catch (_) { return; }
    await caches.delete('trang'); location.reload();
  };
  const moiBao = () => {
    if (document.querySelector('.bao-noi')) return; const d = document.createElement('div'); d.className = 'bao-noi'; d.setAttribute('role', 'status');
    const s = document.createElement('span'); s.textContent = 'Số liệu vừa thay đổi.'; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Tải lại'; b.addEventListener('click', taiLai); d.append(s, b); document.body.append(d);
  };
  let dangHoi = false;
  const soat = async () => {
    if (dangHoi) return; dangHoi = true;
    try {
      const r = await fetch('/ban', { cache: 'no-store' }); if (r.status === 401) { await caches.delete('trang'); location.reload(); return; }
      if (r.ok && (await r.json()).ban !== ban) { if (dangDo()) moiBao(); else await taiLai(); return; }
      if (r.ok) lay([...new Set([...document.querySelectorAll('.day a[href]')].map((a) => a.pathname + a.search))].filter((u) => u !== location.pathname + location.search));
    } catch (_) { /* mất mạng: giữ trang đang xem */ } finally { dangHoi = false; }
  };
  const batDau = () => soat(); if (document.readyState === 'complete') batDau(); else addEventListener('load', batDau, { once: true });
  let an = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) an = Date.now(); else if (Date.now() - an > 15000) soat(); });

  // Vừa chạm vào link là tải luôn, nhấc tay lên thì trang gần xong; mục ở thanh dưới sáng lên ngay
  const linkCua = (e) => { const a = e.target.closest?.('a[href]'); return a && a.origin === location.origin && !a.target && !a.hasAttribute('download') ? a : null; };
  document.addEventListener('touchstart', (e) => { const a = linkCua(e); if (a) lay([a.pathname + a.search]); }, { passive: true });
  document.addEventListener('click', (e) => {
    const a = linkCua(e); if (!a || e.defaultPrevented || !a.closest('.day') || a.hasAttribute('data-mo-tro-ly')) return;
    document.querySelectorAll('.day [aria-current]').forEach((x) => x.removeAttribute('aria-current')); a.setAttribute('aria-current', 'page');
  });
})();
