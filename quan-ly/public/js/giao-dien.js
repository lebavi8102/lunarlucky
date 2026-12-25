// Phần nhìn: biểu đồ cột, bảng tài khoản tự đóng, chọn thời gian. Hỏng file này thì phần mềm vẫn dùng bình thường.
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)]; const v = (n) => Number(n || 0).toLocaleString('en-US');
  const SVG = (ten, tt = {}, ...con) => { const e = document.createElementNS('http://www.w3.org/2000/svg', ten); for (const k in tt) e.setAttribute(k, tt[k]); e.append(...con); return e; };
  document.addEventListener('click', (e) => $$('details[data-tu-dong][open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('details[data-tu-dong][open]').forEach((d) => { d.open = false; d.firstElementChild.focus(); }); });
  document.addEventListener('change', (e) => { if (e.target.matches('select[data-di]')) location.href = e.target.value; });

  // Biểu đồ doanh thu dạng cột: rê chuột hoặc chạm để xem từng ngày
  const tron = (m) => { const b = 10 ** Math.floor(Math.log10(m)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((x) => x * b).find((x) => x >= m); };
  const gon = (x) => (x >= 1e9 ? `${+(x / 1e9).toFixed(1)} tỷ` : x >= 1e6 ? `${+(x / 1e6).toFixed(1)} tr` : x >= 1e3 ? `${Math.round(x / 1e3)}k` : x);
  const ve = (e) => {
    const D = JSON.parse(e.dataset.bd); const W = e.clientWidth; const cao = e.clientHeight; if (!D.length || !W) return;
    const mx = tron(Math.max(...D.map((d) => d[1]), 1e6)); const nac = cao > 230 ? 5 : 4; const l = 48; const b = 22; const t = 8; const o = (W - l) / D.length;
    const X = (i) => l + o * (i + 0.5); const Y = (x) => t + (cao - t - b) * (1 - Math.max(0, x) / mx); const rong = Math.min(26, Math.max(3, o * 0.52));
    const s = SVG('svg', { viewBox: `0 0 ${W} ${cao}`, 'aria-hidden': 'true' }); const ke = SVG('g', { class: 'ke-ngang' });
    for (let k = 0; k <= nac; k++) { const x = mx * k / nac; ke.append(SVG('line', { x1: l, x2: W, y1: Y(x), y2: Y(x) }), SVG('text', { x: l - 8, y: Y(x) + 4, 'text-anchor': 'end' }, gon(x))); }
    const buoc = Math.max(1, Math.ceil(D.length / Math.floor((W - l) / 34))); const nhay = buoc > 1 && D.length > 14 ? Math.max(5, buoc) : buoc;
    D.forEach(([ng], i) => { if (i % nhay === 0) ke.append(SVG('text', { x: X(i), y: cao - 4, 'text-anchor': 'middle' }, ng.slice(0, 2))); });
    const cot = D.map(([, x], i) => { const h = Math.max(0, Y(0) - Y(x)); return SVG('rect', { class: 'cot-bd', x: X(i) - rong / 2, y: Y(0) - h, width: rong, height: h }); }); s.append(ke, ...cot);
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; e.replaceChildren(s, tip); let cu = -1;
    const xem = (i) => {
      if (i === cu) return; cot[cu]?.classList.remove('dang'); cu = i; tip.hidden = i < 0; if (i < 0) return; cot[i].classList.add('dang');
      const so = document.createElement('b'); so.textContent = v(D[i][1]); tip.replaceChildren(so, D[i][0]); tip.style.left = `${Math.max(56, Math.min(W - 56, X(i)))}px`; tip.style.top = `${Math.max(46, Y(D[i][1]))}px`;
    };
    e.onpointermove = e.onpointerdown = (ev) => { const x = ev.clientX - e.getBoundingClientRect().left - l; xem(x < 0 ? -1 : Math.min(D.length - 1, Math.floor(x / o))); }; e.onpointerleave = () => xem(-1);
  };
  $$('[data-bd]').forEach((e) => { let w = 0; new ResizeObserver(() => { if (e.clientWidth !== w) { w = e.clientWidth; ve(e); } }).observe(e); });
})();
