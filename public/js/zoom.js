/**
 * Trang sản phẩm: chạm / bấm ảnh chính → xem ảnh toàn màn hình.
 * Vuốt ngang đổi ảnh · chụm 2 ngón hoặc chạm đúp để phóng to · kéo để xem từng góc · nút quay lại của máy chỉ đóng ảnh.
 * Tự viết, không dùng thư viện (CSP chỉ cho script của chính web).
 */
(() => {
  const gallery = document.querySelector('[data-gallery]');
  const main = gallery && gallery.querySelector('[data-gallery-main]');
  if (!main) return;
  const frame = main.parentElement;
  const thumbs = [...gallery.querySelectorAll('.thumbs [data-src]')];
  const list = () => (thumbs.length ? thumbs.map((t) => t.dataset.src) : [main.getAttribute('src')]);
  const mouse = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
  const MAX = 4;
  const DOUBLE = 2.5;
  const el = (tag, cls, attrs = {}) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };
  const icon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  const opener = el('button', 'gallery-zoom', { type: 'button', 'aria-label': 'Xem ảnh to' });
  opener.innerHTML = `<span class="gallery-zoom-hint">${icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4M8 11h6M11 8v6')}</span>`;
  frame.appendChild(opener);

  let box, track, counter, closeBtn, srcs = [], index = 0, scale = 1, x = 0, y = 0, lastFocus = null;
  const pointers = new Map();
  let start = null; // trạng thái lúc bắt đầu thao tác
  let lastTap = { t: 0, x: 0, y: 0 };

  const img = () => track.children[index].firstElementChild;
  const load = (i) => {
    const slide = track.children[i];
    if (slide && !slide.firstElementChild.src) slide.firstElementChild.src = `${srcs[i]}?f=webp&v=2`;
  };
  // Không cho kéo ảnh trôi khỏi màn hình
  const clamp = () => {
    const im = img();
    const stage = track.parentElement.getBoundingClientRect();
    const mx = Math.max(0, (im.offsetWidth * scale - stage.width) / 2);
    const my = Math.max(0, (im.offsetHeight * scale - stage.height) / 2);
    x = Math.min(mx, Math.max(-mx, x));
    y = Math.min(my, Math.max(-my, y));
  };
  const apply = (smooth) => {
    const im = img();
    im.style.transition = smooth ? 'transform .2s ease' : 'none';
    im.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    box.classList.toggle('is-zoomed', scale > 1);
  };
  const slideTo = (offset, smooth) => {
    track.style.transition = smooth ? 'transform .25s ease' : 'none';
    track.style.transform = `translateX(calc(${-index * 100}% + ${offset}px))`;
  };
  const reset = (smooth) => { scale = 1; x = 0; y = 0; apply(smooth); };
  const go = (i, smooth = true) => {
    if (i < 0 || i >= srcs.length) return slideTo(0, true);
    reset(false);
    index = i;
    [i - 1, i, i + 1].forEach(load);
    slideTo(0, smooth);
    counter.textContent = `${i + 1}/${srcs.length}`;
    box.querySelector('.zoom-prev').disabled = i === 0;
    box.querySelector('.zoom-next').disabled = i === srcs.length - 1;
  };
  // Phóng quanh điểm (cx, cy) trên màn hình
  const zoomAt = (next, cx, cy, smooth) => {
    const stage = track.parentElement.getBoundingClientRect();
    const px = cx - (stage.left + stage.width / 2);
    const py = cy - (stage.top + stage.height / 2);
    const s = Math.min(MAX, Math.max(1, next));
    x = px - ((px - x) * s) / scale;
    y = py - ((py - y) * s) / scale;
    scale = s;
    if (s === 1) { x = 0; y = 0; }
    clamp();
    apply(smooth);
  };

  const spread = () => { const [a, b] = [...pointers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; };

  function down(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* con trỏ đã nhả */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { start = { ...spread(), scale, pinch: true }; slideTo(0, false); }
    else if (pointers.size === 1) start = { px: e.clientX, py: e.clientY, x, y, moved: 0, pinch: false };
  }
  function move(e) {
    if (!pointers.has(e.pointerId) || !start) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (start.pinch) {
      if (pointers.size < 2) return;
      const now = spread();
      zoomAt(scale * (now.d / start.d), now.cx, now.cy, false);
      x += now.cx - start.cx;
      y += now.cy - start.cy;
      clamp();
      apply(false);
      start = { ...now, pinch: true };
      return;
    }
    const dx = e.clientX - start.px;
    const dy = e.clientY - start.py;
    start.moved = Math.max(start.moved, Math.hypot(dx, dy));
    if (scale > 1) { x = start.x + dx; y = start.y + dy; clamp(); apply(false); }
    else {
      const edge = (index === 0 && dx > 0) || (index === srcs.length - 1 && dx < 0);
      slideTo(edge ? dx / 3 : dx, false);
    }
  }
  function up(e) {
    if (!pointers.delete(e.pointerId) || !start) return;
    if (start.pinch) {
      // Nhấc 1 ngón sau khi chụm: ngón còn lại chỉ dùng để kéo, không tính là vuốt / chạm
      if (pointers.size === 1) { const [p] = pointers.values(); start = { px: p.x, py: p.y, x, y, moved: 99, pinch: false }; }
      else if (!pointers.size) { if (scale < 1.05) reset(true); start = null; }
      return;
    }
    const dx = e.clientX - start.px;
    const tap = start.moved < 8 && e.type === 'pointerup';
    start = null;
    if (scale === 1 && !tap) return go(Math.abs(dx) > 50 ? index + (dx < 0 ? 1 : -1) : index);
    if (!tap) return;
    const double = Date.now() - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
    lastTap = { t: double ? 0 : Date.now(), x: e.clientX, y: e.clientY };
    // Máy tính: bấm 1 lần là phóng / thu; điện thoại: chạm đúp
    if (e.pointerType === 'mouse' ? e.target.tagName === 'IMG' : double) zoomAt(scale > 1 ? 1 : DOUBLE, e.clientX, e.clientY, true);
  }

  function build() {
    box = el('div', 'zoom', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Xem ảnh sản phẩm' });
    box.innerHTML = `<div class="zoom-top"><span class="zoom-count" aria-live="polite"></span><button type="button" class="zoom-btn zoom-close" aria-label="Đóng ảnh">${icon('M6 6l12 12M18 6 6 18')}</button></div>
      <div class="zoom-stage"><div class="zoom-track"></div></div>
      <button type="button" class="zoom-btn zoom-prev" aria-label="Ảnh trước">${icon('M15 5l-7 7 7 7')}</button>
      <button type="button" class="zoom-btn zoom-next" aria-label="Ảnh sau">${icon('M9 5l7 7-7 7')}</button>
      <p class="zoom-tip">${mouse() ? 'Bấm vào ảnh để phóng to' : 'Chụm hai ngón hoặc chạm đúp để phóng to'}</p>`;
    track = box.querySelector('.zoom-track');
    counter = box.querySelector('.zoom-count');
    closeBtn = box.querySelector('.zoom-close');
    const stage = box.querySelector('.zoom-stage');
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY, false); }, { passive: false });
    // iPhone: chặn trang tự phóng to khi chụm trong khung ảnh
    ['gesturestart', 'gesturechange'].forEach((t) => box.addEventListener(t, (e) => e.preventDefault()));
    closeBtn.addEventListener('click', () => history.back());
    box.querySelector('.zoom-prev').addEventListener('click', () => go(index - 1));
    box.querySelector('.zoom-next').addEventListener('click', () => go(index + 1));
    document.body.appendChild(box);
  }

  const onKey = (e) => {
    if (e.key === 'Escape') history.back();
    else if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === 'ArrowRight') go(index + 1);
    else if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button:not(:disabled)')];
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true;
    pointers.clear();
    start = null;
    document.documentElement.classList.remove('zoom-open');
    document.removeEventListener('keydown', onKey);
    removeEventListener('popstate', close);
    lastFocus?.focus({ preventScroll: true });
  }
  function open() {
    if (!box) build();
    srcs = list();
    track.replaceChildren(...srcs.map((_, i) => {
      const slide = el('div', 'zoom-slide');
      slide.appendChild(el('img', '', { alt: `${main.alt} — ảnh ${i + 1}`, draggable: 'false' }));
      return slide;
    }));
    box.hidden = false;
    box.classList.toggle('is-single', srcs.length < 2);
    lastFocus = document.activeElement;
    document.documentElement.classList.add('zoom-open');
    const current = thumbs.findIndex((t) => t.getAttribute('aria-current') === 'true');
    index = 0;
    go(Math.max(0, current), false);
    history.pushState({ zoom: true }, '');
    addEventListener('popstate', close);
    document.addEventListener('keydown', onKey);
    closeBtn.focus({ preventScroll: true });
  }
  opener.addEventListener('click', open);
})();
