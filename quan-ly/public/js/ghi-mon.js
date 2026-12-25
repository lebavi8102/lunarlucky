/** Phần dùng chung của hai trang ghi hàng bằng điện thoại: Kiểm hàng và Hàng mới về. */
globalThis.GhiMon = (() => {
  const fmt = new Intl.NumberFormat('en-US'); const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, props = {}, ...con) => { const e = Object.assign(document.createElement(tag), props); e.append(...con); return e; };
  const tien = (n) => (n == null ? '' : fmt.format(n));
  let hen; const bao = (chu) => { const b = $('[data-bao]'); b.textContent = chu; b.classList.add('hien'); clearTimeout(hen); hen = setTimeout(() => b.classList.remove('hien'), 2200); };
  const hinh = (h) => (h.anh ? el('img', { src: `/media/${h.anh}`, alt: '', loading: 'lazy', width: 52, height: 52 }) : el('i', { innerHTML: '<svg class="ic" aria-hidden="true"><use href="#i-may-anh"/></svg>' }));

  /* Ngày gõ bằng số: 300627, 30/06/2027 hoặc 062027 (chỉ có tháng → ngày cuối tháng) */
  const docNgay = (s) => {
    const d = s.replace(/\D/g, ''); if (!d) return ''; let n; let t; let y;
    if (d.length === 8) [n, t, y] = [d.slice(0, 2), d.slice(2, 4), d.slice(4)]; else if (d.length === 6 && d.slice(2, 4) === '20') { [t, y] = [d.slice(0, 2), d.slice(2)]; n = String(new Date(Date.UTC(Number(y), Number(t), 0)).getUTCDate()); } else if (d.length === 6) [n, t, y] = [d.slice(0, 2), d.slice(2, 4), `20${d.slice(4)}`]; else return null;
    const iso = `${y}-${t}-${n}`; const x = new Date(`${iso}T00:00:00Z`); return Number.isNaN(x.getTime()) || x.toISOString().slice(0, 10) !== iso || y < '2015' || y > '2059' ? null : iso;
  };
  const hienNgay = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
  /** Một dòng số lượng và hạn sử dụng, kèm nút × bỏ dòng. Hạn đã qua thì chữ đỏ. Món nhiều màu thì mở thêm ô Màu (moMau). .doc() → { sl, han, mau } đúng như đang gõ */
  const dongLo = (l, { dvt, mon, nay, bo }) => {
    const sl = el('input', { inputMode: 'numeric', value: l.sl ?? '', placeholder: '0' }); const han = el('input', { inputMode: 'numeric', value: hienNgay(l.han), placeholder: '30/06/2027', maxLength: 10 }); const x = el('button', { type: 'button', className: 'kh-nut', textContent: '×', ariaLabel: 'Bỏ dòng này' }); sl.dataset.sl = '';
    const oMau = el('input', { value: l.mau || '', placeholder: 'đỏ, xanh, vàng', maxLength: 30 }); const oM = el('label', { className: 'kh-mau', hidden: !l.mau }, 'Màu', oMau);
    const mau = () => han.classList.toggle('het', !!docNgay(han.value) && docNgay(han.value) < nay);
    han.addEventListener('input', (e) => { if (/^delete/.test(e.inputType || '')) return; const d = han.value.replace(/\D/g, '').slice(0, 8); han.value = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'); mau(); }); han.addEventListener('blur', () => { const n = docNgay(han.value); if (n) han.value = hienNgay(n); mau(); }); mau();
    const o = el('div', { className: 'kh-o' }, ...(mon ? [oM] : []), el('label', {}, 'Số lượng', sl, el('em', { textContent: dvt })), ...(mon ? [el('label', {}, 'Hạn sử dụng', han)] : []), el('div', { className: 'kh-lo-chan' }, x)); x.addEventListener('click', () => { o.remove(); bo(); }); o.doc = () => ({ sl: sl.value.trim(), han: han.value.trim(), mau: oM.hidden ? '' : oMau.value.trim().replace(/^./, (c) => c.toUpperCase()) }); o.coMau = () => mon && !oM.hidden; o.moMau = () => { oM.hidden = false; }; return o;
  };
  /** Hai nút thêm dòng: thêm hạn khác, thêm màu. Một dòng có màu thì dòng nào cũng có ô Màu (soLo của từng trang lo). */
  const nutThem = (q, them, xep) => {
    const cac = () => $$('.kh-o', q('lo')); q('them-lo').addEventListener('click', () => { const c = cac().at(-1); const o = them(c?.coMau() ? { mau: c.doc().mau } : {}); xep(); $('[data-sl]', o).focus(); });
    q('them-mau').addEventListener('click', () => { const ds = cac(); const o = ds.length && !ds.some((x) => x.coMau()) ? ds[0] : them(); o.moMau(); xep(); $('.kh-mau input', o).focus(); });
  };
  /** Thu nhỏ ảnh vừa chụp còn 800px để gửi nhanh → data URL. Không đọc được thì ném lỗi. */
  const thuNho = async (t) => {
    const b = await createImageBitmap(t); const k = Math.min(1, 800 / Math.max(b.width, b.height)); const c = el('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) });
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.toDataURL('image/jpeg', 0.85);
  };
  /** Món mới: đang gõ tên mà trong máy có món giống. Trúng quá nhiều món là tên còn chung chung, không hỏi. */
  const giong = (hang, ten) => { if (ten.length < 3) return []; const r = TimHang.tao(hang)(ten); return (r.khop.length ? (r.khop.length < 7 ? r.khop : []) : r.gan.length < 4 ? r.gan : []).slice(0, 3); };
  /** Gửi lên máy chủ; hỏng thì ném câu báo đọc được. nut: tên nút để bấm lại. */
  const gui = async (csrf, u, body, nut = 'Lưu') => {
    let r; try { r = await fetch(u, { method: 'POST', headers: { 'x-csrf-token': csrf }, body: new URLSearchParams(body) }); } catch (_) { throw new Error(`Mất mạng, chưa lưu được. Bấm ${nut} lại khi có mạng.`); }
    if (r.redirected || !/json/.test(r.headers.get('content-type') || '')) throw new Error('Chưa lưu được. Tải lại trang, đăng nhập rồi ghi lại.'); const j = await r.json(); if (j.error) throw new Error(j.error); return j;
  };
  return { $, $$, el, tien, bao, hinh, docNgay, hienNgay, dongLo, nutThem, thuNho, giong, gui };
})();
