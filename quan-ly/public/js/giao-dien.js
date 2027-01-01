// Phần nhìn: biểu đồ cột, bảng tài khoản tự đóng, chọn thời gian. Hỏng file này thì phần mềm vẫn dùng bình thường.
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)]; const v = (n) => Number(n || 0).toLocaleString('en-US');
  const SVG = (ten, tt = {}, ...con) => { const e = document.createElementNS('http://www.w3.org/2000/svg', ten); for (const k in tt) e.setAttribute(k, tt[k]); e.append(...con); return e; };
  document.addEventListener('click', (e) => $$('details[data-tu-dong][open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('details[data-tu-dong][open]').forEach((d) => { d.open = false; d.firstElementChild.focus(); }); });
  document.addEventListener('change', (e) => { if (e.target.matches('select[data-di]')) location.href = e.target.value; });

  // Bấm mở trang mà máy chủ trả chậm thì có vạch vàng chạy trên đầu, khỏi bấm lại
  let choMo = 0; const H = document.documentElement; const thoi = () => { clearTimeout(choMo); H.classList.remove('dang-mo'); };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target || a.hasAttribute('download') || a.origin !== location.origin || /[?&]xuat=|\.xlsx|\/(tai|mau|file)\b/.test(a.href) || (a.hash && a.pathname === location.pathname)) return;
    thoi(); choMo = setTimeout(() => { H.classList.add('dang-mo'); choMo = setTimeout(thoi, 8000); }, 180);
  });
  addEventListener('pagehide', thoi); addEventListener('pageshow', thoi);

  // Biểu đồ doanh thu dạng cột: rê chuột hoặc chạm để xem từng ngày
  const tron = (m) => { const b = 10 ** Math.floor(Math.log10(m)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((x) => x * b).find((x) => x >= m); };
  const gon = (x) => (x >= 1e9 ? `${+(x / 1e9).toFixed(1)} tỷ` : x >= 1e6 ? `${+(x / 1e6).toFixed(1)} tr` : x >= 1e3 ? `${Math.round(x / 1e3)}k` : x);
  const ve = (e) => {
    const D = JSON.parse(e.dataset.bd); const W = e.clientWidth; const cao = e.clientHeight; if (!D.length || !W) return;
    const cao1 = Math.max(0, ...D.map((d) => d[1] || 0)); const mx = tron(Math.max(cao1 * (D.length > 1 ? 1.06 : 1), 1e6)); const nac = cao > 230 ? 5 : 4; const l = 48; const b = 22; const t = D.length > 1 ? 18 : 8; const o = (W - l) / D.length;
    const X = (i) => l + o * (i + 0.5); const Y = (x) => t + (cao - t - b) * (1 - Math.max(0, x) / mx); const rong = Math.min(26, Math.max(3, o * 0.52));
    const s = SVG('svg', { viewBox: `0 0 ${W} ${cao}`, 'aria-hidden': 'true' }); const ke = SVG('g', { class: 'ke-ngang' });
    for (let k = 0; k <= (cao1 ? nac : 0); k++) { const x = mx * k / nac; ke.append(SVG('line', { x1: l, x2: W, y1: Y(x), y2: Y(x) }), SVG('text', { x: l - 8, y: Y(x) + 4, 'text-anchor': 'end' }, gon(x))); }
    const buoc = Math.max(1, Math.ceil(D.length / Math.floor((W - l) / 34))); const nhay = buoc > 1 && D.length > 14 ? Math.max(5, buoc) : buoc;
    D.forEach(([ng], i) => { if (i % nhay === 0) ke.append(SVG('text', { x: X(i), y: cao - 4, 'text-anchor': 'middle' }, ng.slice(0, 2))); });
    const nhat = D.length > 1 && cao1 > 0 ? D.findIndex((d) => d[1] === cao1) : -1; // ngày bán cao nhất: cột vàng, ghi luôn số
    const cot = D.map(([, x], i) => { const h = Math.max(0, Y(0) - Y(x || 0)); const r = Math.min(4, rong / 2, h); const a = X(i) - rong / 2; const y = Y(0) - h; return SVG('path', { class: i === nhat ? 'cot-bd nhat' : 'cot-bd', style: `animation-delay:${Math.min(i * 12, 300)}ms`, d: h ? `M${a} ${Y(0)}V${y + r}Q${a} ${y} ${a + r} ${y}H${a + rong - r}Q${a + rong} ${y} ${a + rong} ${y + r}V${Y(0)}Z` : 'M0 0' }); }); s.append(ke, ...cot);
    if (nhat >= 0) s.append(SVG('text', { class: 'so-nhat', x: Math.max(l + 22, Math.min(W - 24, X(nhat))), y: Y(cao1) - 6, 'text-anchor': 'middle' }, gon(cao1)));
    if (!cao1) s.append(SVG('text', { class: 'chua-ban', x: l + (W - l) / 2, y: (cao - b) / 2 + 4, 'text-anchor': 'middle' }, 'Chưa có đơn giao xong'));
    if (!e.dataset.da) { e.dataset.da = 1; s.classList.add('moc'); } // chỉ mọc lên lúc mở trang, kéo cửa sổ thì vẽ lại luôn
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; e.replaceChildren(s, tip); let cu = -1;
    const xem = (i) => {
      if (i === cu) return; cot[cu]?.classList.remove('dang'); cu = i; tip.hidden = i < 0; if (i < 0) return; cot[i].classList.add('dang');
      const so = document.createElement('b'); so.textContent = v(D[i][1]); tip.replaceChildren(so, D[i][0]); tip.style.left = `${Math.max(56, Math.min(W - 56, X(i)))}px`; tip.style.top = `${Math.max(46, Y(D[i][1]))}px`;
    };
    e.onpointermove = e.onpointerdown = (ev) => { const x = ev.clientX - e.getBoundingClientRect().left - l; const i = x < 0 ? -1 : Math.min(D.length - 1, Math.floor(x / o)); xem(i >= 0 && D[i][1] === null ? -1 : i); }; e.onpointerleave = () => xem(-1);
  };
  $$('[data-bd]').forEach((e) => { let w = 0; new ResizeObserver(() => { if (e.clientWidth !== w) { w = e.clientWidth; ve(e); } }).observe(e); });
})();
