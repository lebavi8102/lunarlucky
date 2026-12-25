// Phần nhìn: nền Tối/Sáng, chuyển động, bầu sao, biểu đồ, số chạy, mắt trợ lý. Hỏng file này thì phần mềm vẫn dùng bình thường.
(() => {
  const H = document.documentElement; const $$ = (s, r = document) => [...r.querySelectorAll(s)]; const v = (n) => Number(n || 0).toLocaleString('en-US'); const DONG = () => H.dataset.cd !== 'tat';
  const luu = (k, x) => { try { localStorage.setItem(k, x); } catch (_) { /* máy không cho lưu */ } };
  const SVG = (ten, tt = {}, ...con) => { const e = document.createElementNS('http://www.w3.org/2000/svg', ten); for (const k in tt) e.setAttribute(k, tt[k]); e.append(...con); return e; };

  // Nút chọn nền và chuyển động
  const hien = () => {
    $$('[data-chon-nen]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.chonNen === H.dataset.nen)); $$('[data-chon-cd]').forEach((b) => b.setAttribute('aria-checked', DONG()));
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', H.dataset.nen === 'sang' ? '#f6f9ff' : '#0b1a3a');
  };
  const datNen = (n) => { H.dataset.nen = n; luu('nen', n); hien(); };
  document.addEventListener('click', (e) => {
    const n = e.target.closest('[data-chon-nen]'); if (n) datNen(n.dataset.chonNen); if (e.target.closest('[data-doi-nen]')) datNen(H.dataset.nen === 'sang' ? 'toi' : 'sang');
    if (e.target.closest('[data-chon-cd]')) { H.dataset.cd = DONG() ? 'tat' : 'bat'; luu('chuyen-dong', H.dataset.cd); hien(); }
    $$('details[data-tu-dong][open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('details[data-tu-dong][open]').forEach((d) => { d.open = false; d.firstElementChild.focus(); }); });
  addEventListener('storage', (e) => { if (e.key === 'nen' && e.newValue) { H.dataset.nen = e.newValue; hien(); } }); hien();

  // Bầu sao: vị trí cố định, trang nào cũng giống nhau
  let r = 7; const n = () => (r = (r * 16807) % 2147483647) / 2147483647;
  $$('[data-sao] g').forEach((g, i) => { for (let k = 0; k < [46, 34, 12][i]; k++) g.append(SVG('circle', { cx: `${(n() * 100).toFixed(1)}%`, cy: `${(n() * 100).toFixed(1)}%`, r: (0.6 + n() * 1.1).toFixed(1) })); });

  // Số chạy lên lúc mở trang; điện thoại hiện luôn số cho nhanh
  if (!matchMedia('(max-width: 900px)').matches) $$('[data-dem]').forEach((e) => {
    const chu = e.textContent; const to = Number(chu.replace(/[^\d-]/g, '')); if (!DONG() || !to) return; const t0 = performance.now(); let xong = false;
    const b = (t) => { if (xong) return; const p = Math.min(1, Math.max(0, (t - t0) / 900)); e.textContent = v(Math.round(to * (1 - (1 - p) ** 4))); if (p < 1) requestAnimationFrame(b); else e.textContent = chu; }; b(t0);
    setTimeout(() => { xong = true; e.textContent = chu; }, 1200);
  });

  // Biểu đồ doanh thu: rê chuột hoặc chạm để xem từng ngày
  const tron = (m) => { const b = 10 ** Math.floor(Math.log10(m)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((x) => x * b).find((x) => x >= m); };
  const gon = (x) => (x >= 1e9 ? `${+(x / 1e9).toFixed(1)} tỷ` : x >= 1e6 ? `${+(x / 1e6).toFixed(1)} tr` : x >= 1e3 ? `${Math.round(x / 1e3)}k` : x);
  const ve = (e) => {
    const D = JSON.parse(e.dataset.bd); const W = e.clientWidth; const cao = e.clientHeight; if (!D.length || !W) return; const cuoi = D.length - 1; const mx = tron(Math.max(...D.map((d) => d[1]), 1e6));
    const l = 52; const p = 10; const b = 26; const t = 10; const X = (i) => l + (cuoi ? (W - l - p) * i / cuoi : (W - l - p) / 2); const Y = (x) => t + (cao - t - b) * (1 - Math.max(0, x) / mx);
    const d = D.map(([, x], i) => { if (!i) return `M${X(0)},${Y(x)}`; const a = X(i - 1); const c = (X(i) - a) / 2; return `C${a + c},${Y(D[i - 1][1])} ${a + c},${Y(x)} ${X(i)},${Y(x)}`; }).join('');
    const s = SVG('svg', { viewBox: `0 0 ${W} ${cao}`, 'aria-hidden': 'true' }); const ke = SVG('g', { class: 'ke-ngang' });
    for (const x of [0, mx / 2, mx]) { ke.append(SVG('line', { x1: l, x2: W - p, y1: Y(x), y2: Y(x) }), SVG('text', { x: l - 10, y: Y(x) + 4, 'text-anchor': 'end' }, gon(x))); }
    const buoc = Math.ceil(D.length / Math.max(2, Math.floor((W - l) / 62))); D.forEach(([ng], i) => { if (i % buoc === 0) ke.append(SVG('text', { x: X(i), y: cao - 5, 'text-anchor': 'middle' }, ng.slice(0, 5))); });
    s.append(SVG('defs', {}, SVG('linearGradient', { id: 'bd-to', x1: 0, y1: 0, x2: 0, y2: 1 }, SVG('stop', { class: 'to', offset: 0, 'stop-opacity': 0.42 }), SVG('stop', { class: 'to', offset: 1, 'stop-opacity': 0 }))), ke);
    if (cuoi) { s.append(SVG('path', { d: `${d}L${X(cuoi)},${Y(0)}L${X(0)},${Y(0)}Z`, fill: 'url(#bd-to)' }), SVG('path', { class: 've', pathLength: 1, d })); const c = SVG('circle', { class: 'chay', r: 4 }); c.style.offsetPath = `path('${d}')`; s.append(c); }
    const k = SVG('line', { class: 'ke-doc', y1: t, y2: cao - b, visibility: 'hidden' }); const dau = { cx: X(cuoi), cy: Y(D[cuoi][1]), r: 6 }; const cham = SVG('circle', { class: 'cuoi-d', ...dau }); s.append(k, SVG('circle', { class: 'nhip', ...dau }), cham);
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; e.replaceChildren(s, tip);
    e.onpointermove = (ev) => {
      const i = cuoi ? Math.max(0, Math.min(cuoi, Math.round((ev.clientX - e.getBoundingClientRect().left - l) / (W - l - p) * cuoi))) : 0; const so = document.createElement('b'); so.textContent = v(D[i][1]);
      tip.replaceChildren(so, D[i][0]); tip.hidden = false; tip.style.left = `${Math.max(64, Math.min(W - 64, X(i)))}px`; tip.style.top = `${Math.max(48, Y(D[i][1]))}px`; k.setAttribute('x1', X(i)); k.setAttribute('x2', X(i)); k.setAttribute('visibility', 'visible'); cham.setAttribute('cx', X(i)); cham.setAttribute('cy', Y(D[i][1]));
    };
    e.onpointerleave = () => { tip.hidden = true; k.setAttribute('visibility', 'hidden'); cham.setAttribute('cx', dau.cx); cham.setAttribute('cy', dau.cy); };
  };
  $$('[data-bd]').forEach((e) => { let w = 0; new ResizeObserver(() => { if (e.clientWidth !== w) { w = e.clientWidth; ve(e); } }).observe(e); });

  // Ánh sáng theo chuột trên khung và mắt trợ lý nhìn theo chuột, mỗi khung hình tính một lần
  let cho = null;
  if (matchMedia('(hover: hover)').matches) document.addEventListener('pointermove', (e) => {
    if (!DONG()) return; if (!cho) requestAnimationFrame(() => {
      const ev = cho; cho = null; const c = ev.target.closest?.('.tq .the, .the-hang, .viec-lon a'); if (c) { const k = c.getBoundingClientRect(); c.style.setProperty('--mx', `${ev.clientX - k.left}px`); c.style.setProperty('--my', `${ev.clientY - k.top}px`); }
      $$('.tl-ai').forEach((x) => { const k = x.getBoundingClientRect(); if (!k.width) return; const dx = ev.clientX - k.left - k.width / 2; const dy = ev.clientY - k.top - k.height / 3; const d = Math.hypot(dx, dy) || 1; const m = Math.min(1, d / 160); x.style.setProperty('--ex', `${(dx / d * 7 * m).toFixed(1)}px`); x.style.setProperty('--ey', `${(dy / d * 5 * m).toFixed(1)}px`); });
    }); cho = e;
  }, { passive: true });
})();
