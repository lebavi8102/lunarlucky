// Mở trang nhanh và luôn mới: tải sẵn các mục ở thanh dưới, trang đã mở thì hiện lại ngay rồi hỏi máy chủ xem số liệu còn mới không.
// Trang để yên thì 20 giây hỏi lại một lần; có số mới hoặc bản phần mềm mới thì tự tải lại, đang làm dở thì không động vào.
// Hỏng file này thì phần mềm vẫn mở trang như cũ.
(() => {
  const H = document.documentElement; const { theoBan: ban, soBan } = H.dataset; if (!ban) return; // trang hiện ra sau khi gửi form thì không có số bản: không tự tải lại
  const coSo = 'coSo' in H.dataset; const maCua = (b) => b.split('-')[0]; // trang đếm hàng, cài đặt...: chỉ theo dõi bản phần mềm
  const cuRoi = (b) => (coSo ? b !== ban : maCua(b) !== maCua(ban));
  const sw = soBan && window.caches ? navigator.serviceWorker : null; sw?.register('/sw.js').catch(() => {});
  const lay = (ds) => ds.length && sw?.controller?.postMessage({ lay: ds });
  const layMuc = () => lay([...new Set([...document.querySelectorAll('.day a[href]')].map((a) => a.pathname + a.search))].filter((u) => u !== location.pathname + location.search));

  // Những gì đang mở, đang gõ trên trang. Còn y như lúc chưa ai chạm thì tải lại không mất gì
  const dauVet = () => [...(document.querySelector('main') || document.body).querySelectorAll('input:not([data-bo-qua]),select:not([data-bo-qua]),textarea,details,.mo-ra,.dang-xem,[aria-pressed],[aria-selected],[aria-expanded]')]
    .map((x) => [x.tagName, x.value, x.checked, x.open, x.className, x.getAttribute('aria-pressed'), x.getAttribute('aria-selected'), x.getAttribute('aria-expanded')].join()).join('|');
  let goc = null; let luc = 0; const cham = () => { luc = Date.now(); if (goc === null) goc = dauVet(); };
  for (const k of ['pointerdown', 'keydown', 'click']) document.addEventListener(k, cham, true);
  document.addEventListener('input', () => { luc = Date.now(); if (goc === null) goc = 'đã gõ'; }, true);
  for (const k of ['scroll', 'touchmove']) document.addEventListener(k, () => { luc = Date.now(); }, { capture: true, passive: true });
  const tuGiu = document.querySelector('[data-tu-giu]'); // trang tự nhớ việc đang làm: chỉ chữ đang tìm là mất
  const dangDo = () => (tuGiu ? [...tuGiu.querySelectorAll('[type=search]')].some((x) => x.value) : goc !== null && goc !== dauVet());
  const dangBan = (yen) => {
    const nghi = Date.now() - luc; return nghi < yen || !!document.querySelector('dialog[open],[data-khung-chat]:not([hidden]),[data-xong]:disabled') || !!String(getSelection() || '')
      || (goc !== null && nghi < 60000 && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''));
  };
  const trangGhi = () => !!document.querySelector('form.lap,form.quay,form.ts'); // đang lập đơn, lập phiếu: khỏi nhắc giữa chừng, lúc lưu máy chủ tự kiểm lại
  const tuNhan = !!document.querySelector('form.lap[data-phieu=nhap]'); // phiếu nhập tự nhận món mới (js/quan-ly.js): không mời tải lại, kẻo mất các dòng đang ghi

  // Tải lại đúng trang này từ máy chủ; 5 giây một lần là nhiều nhất
  const taiLai = async (tu) => {
    const k = `tai-lai ${location.href}`; try { if (Date.now() - Number(sessionStorage.getItem(k) || 0) < 5000) return; sessionStorage.setItem(k, Date.now()); if (tu === true) sessionStorage.setItem('tu-tai', 1); } catch (_) { return; }
    await window.caches?.delete('trang'); const u = new URL(location.href); if (u.searchParams.has('mo')) { u.searchParams.delete('mo'); history.replaceState(null, '', u); } location.reload(); // mo=: hộp đã đóng thì đừng mở lại
  };
  const moiBao = () => {
    if (document.querySelector('.bao-noi:not(.tat)')) return; const d = document.createElement('div'); d.className = 'bao-noi'; d.setAttribute('role', 'status');
    const s = document.createElement('span'); s.textContent = 'Số liệu vừa thay đổi.'; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Tải lại'; b.addEventListener('click', taiLai); d.append(s, b); document.body.append(d);
  };
  let hen = 0;
  /** Trang đang xem đã cũ. nhip: hỏi theo giờ, không phải lúc vừa mở hay vừa quay lại. */
  const doi = (nhip) => {
    clearTimeout(hen); if (document.hidden) return; // quay lại thì hỏi lại từ đầu
    if (dangBan(nhip ? 5000 : 0)) { hen = setTimeout(doi, 3000, nhip); return; }
    if (!dangDo()) taiLai(nhip); else if (coSo && !tuNhan && !(nhip && trangGhi())) moiBao();
  };
  let dangHoi = false;
  const soat = async (nhip) => {
    if (dangHoi) return; dangHoi = true;
    try {
      const r = await fetch('/ban', { cache: 'no-store' }); if (r.status === 401) { if (nhip && (dangBan(5000) || dangDo())) return; await window.caches?.delete('trang'); location.reload(); return; }
      if (!r.ok) return; if (cuRoi((await r.json()).ban)) { doi(nhip); return; }
      if (nhip) return; let tu = null; try { tu = sessionStorage.getItem('tu-tai'); sessionStorage.removeItem('tu-tai'); } catch (_) { /* máy không cho lưu */ }
      if (tu) document.addEventListener('pointerdown', layMuc, { once: true, capture: true }); else layMuc(); // máy để không: có người chạm vào mới tải sẵn các mục
    } catch (_) { /* mất mạng: giữ trang đang xem */ } finally { dangHoi = false; }
  };
  if (soBan) { if (document.readyState === 'complete') soat(false); else addEventListener('load', () => soat(false), { once: true }); }
  setInterval(() => { if (!document.hidden && (soBan || !coSo || performance.now() > 60000)) soat(true); }, coSo ? 20000 : 60000); // vừa lưu xong thì để yên câu báo một phút
  let an = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) an = Date.now(); else if (Date.now() - an > 15000) soat(false); });

  // Vừa chạm vào link là tải luôn, nhấc tay lên thì trang gần xong; mục ở thanh dưới sáng lên ngay
  const linkCua = (e) => { const a = e.target.closest?.('a[href]'); return a && a.origin === location.origin && !a.target && !a.hasAttribute('download') ? a : null; };
  document.addEventListener('touchstart', (e) => { const a = linkCua(e); if (a) lay([a.pathname + a.search]); }, { passive: true });
  if (sw) document.addEventListener('click', (e) => {
    const a = linkCua(e); if (!a || e.defaultPrevented || !a.closest('.day') || a.hasAttribute('data-mo-tro-ly')) return;
    document.querySelectorAll('.day [aria-current]').forEach((x) => x.removeAttribute('aria-current')); a.setAttribute('aria-current', 'page');
  });
})();
