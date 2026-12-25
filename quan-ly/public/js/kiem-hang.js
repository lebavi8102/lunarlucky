/** Kiểm hàng bằng điện thoại. Mỗi món lưu riêng, chỉ gửi phần vừa sửa để hai người cùng ghi không đè nhau.
 *  Không dùng confirm(): trình duyệt trong Zalo có thể không hiện hộp hỏi. */
(() => {
  const tr = document.querySelector('[data-kiem-hang]'); if (!tr) return;
  const fmt = new Intl.NumberFormat('en-US'); const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, props = {}, ...con) => { const e = Object.assign(document.createElement(tag), props); e.append(...con); return e; };
  const tien = (n) => (n == null ? '' : fmt.format(n));
  let hen; const bao = (chu) => { const b = $('[data-bao]'); b.textContent = chu; b.classList.add('hien'); clearTimeout(hen); hen = setTimeout(() => b.classList.remove('hien'), 2200); };
  const du = JSON.parse($('#du-kiem').textContent); let hang = du.hang;

  /* Danh sách */
  const thieuNhap = (h) => 'giaNhap' in h && !h.giaNhap && !h.khoaVon;
  const hop = { dem: (h) => !h.dem, anh: (h) => !h.anh, gia: (h) => !h.gia || thieuNhap(h), het: () => true }; const het = { dem: 'Đã đếm hết.', anh: 'Món nào cũng có ảnh rồi.', gia: 'Món nào cũng có giá rồi.', het: 'Chưa có món nào.' };
  // Nhân viên đếm xong thì người điền giá mở ra là thấy ngay món đang chờ giá
  const dau = hang.some((h) => h.dem && thieuNhap(h)) ? 'gia' : 'dem'; let loc = dau; try { loc = sessionStorage.getItem('kiem-loc') || dau; } catch (_) { /* máy không cho lưu */ } if (!hop[loc] || !$(`[data-loc=${loc}]`)) loc = 'dem';
  const hienTab = () => { const b = $(`[data-loc=${loc}]`); const t = b.parentElement; t.scrollLeft = b.offsetLeft - t.offsetLeft - (t.clientWidth - b.offsetWidth) / 2; };
  const ds = $('[data-ds]'); const oTim = $('[data-tim]');
  // Thiếu giá: món đã đếm lên trước, vì biết chắc còn hàng
  const xem = () => { const q = oTim.value.trim(); if (q) return TimHang.tao(hang)(q); const khop = hang.filter(hop[loc]); return { khop: loc === 'gia' ? [...khop.filter((h) => h.dem), ...khop.filter((h) => !h.dem)] : khop, gan: [] }; };
  const chuGia = (h) => (oTim.value.trim() || loc !== 'gia' ? (h.gia ? tien(h.gia) : 'Chưa có giá') : !thieuNhap(h) ? 'Thiếu giá lẻ' : h.gia ? 'Thiếu giá nhập' : 'Chưa có giá');
  const hinh = (h) => (h.anh ? el('img', { src: `/media/${h.anh}`, alt: '', loading: 'lazy', width: 52, height: 52 }) : el('i', { innerHTML: '<svg class="ic" aria-hidden="true"><use href="#i-may-anh"/></svg>' }));
  const ve = () => {
    const r = xem(); const x = [...r.khop, ...r.gan]; const tim = !!oTim.value.trim(); const dong = x.map((h) => { const b = el('button', { type: 'button', className: 'kh-mon' }, hinh(h), el('span', {}, el('b', { textContent: h.ten }), el('small', { textContent: [h.ma, h.nhom].filter(Boolean).join(' · ') })), el('span', { className: 'r' }, ...('gia' in h ? [el('b', { textContent: chuGia(h), className: /\d/.test(chuGia(h)) ? '' : 'chua' })] : []), el('strong', { className: h.dem ? '' : 'chua', textContent: `Tồn: ${tien((h.dem || []).reduce((t, l) => t + l.sl, 0))}` }))); b.dataset.mon = h.id; return b; });
    if (r.gan.length) dong.splice(r.khop.length, 0, el('p', { className: 'gan-giong', textContent: 'Gần giống' })); ds.replaceChildren(...dong);
    $$('[data-loc]').forEach((b) => { b.setAttribute('aria-pressed', !tim && b.dataset.loc === loc); $('b', b).textContent = hang.filter(hop[b.dataset.loc]).length; }); $('[data-da-dem]').textContent = `${hang.filter((h) => h.dem).length}/${hang.length} hàng hóa`;
    const t = $('[data-trong]'); t.hidden = !!x.length; t.textContent = tim ? 'Không thấy món này.' : het[loc]; $('[data-o-them]').hidden = !tim || !!r.khop.length;
    const o = $('[data-o-tong]'); if (o) { const co = hang.filter((h) => h.tien); o.hidden = !co.length; $('[data-tong]').textContent = tien(co.reduce((s, h) => s + h.tien, 0)); }
  };
  oTim.addEventListener('input', ve); $$('[data-loc]').forEach((b) => b.addEventListener('click', () => { loc = b.dataset.loc; oTim.value = ''; try { sessionStorage.setItem('kiem-loc', loc); } catch (_) { /* máy không cho lưu */ } ve(); hienTab(); }));

  /* Ngày gõ bằng số: 300627, 30/06/2027 hoặc 062027 (chỉ có tháng → ngày cuối tháng) */
  const docNgay = (s) => {
    const d = s.replace(/\D/g, ''); if (!d) return ''; let n; let t; let y;
    if (d.length === 8) [n, t, y] = [d.slice(0, 2), d.slice(2, 4), d.slice(4)]; else if (d.length === 6 && d.slice(2, 4) === '20') { [t, y] = [d.slice(0, 2), d.slice(2)]; n = String(new Date(Date.UTC(Number(y), Number(t), 0)).getUTCDate()); } else if (d.length === 6) [n, t, y] = [d.slice(0, 2), d.slice(2, 4), `20${d.slice(4)}`]; else return null;
    const iso = `${y}-${t}-${n}`; const x = new Date(`${iso}T00:00:00Z`); return Number.isNaN(x.getTime()) || x.toISOString().slice(0, 10) !== iso || y < '2015' || y > '2059' ? null : iso;
  };
  const hienNgay = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

  /* Trang ghi một món */
  const to = $('#kh-mon'); const f = $('[data-f-mon]'); const q = (s) => $(`[data-${s}]`, f); let dang = null; let goc = null; let anhMoi = ''; let hangCho = []; let ban = false; let boQua = ''; let lanAnh = 0;
  const loi = (s) => { const p = q('loi'); p.textContent = s; p.hidden = !s; };
  const soLo = () => { const m = $$('.kh-o', q('lo')); m.forEach((o) => { $('.kh-lo-chan', o).hidden = m.length < 2; }); q('them-lo').hidden = !dang.mon; };
  const themLo = (l = {}) => {
    const sl = el('input', { inputMode: 'numeric', value: l.sl ?? '', placeholder: '0' }); const han = el('input', { inputMode: 'numeric', value: hienNgay(l.han), placeholder: '30/06/2027', maxLength: 10 }); const x = el('button', { type: 'button', className: 'kh-nut', textContent: '×', ariaLabel: 'Bỏ hạn này' });
    const mau = () => han.classList.toggle('het', !!docNgay(han.value) && docNgay(han.value) < du.nay);
    han.addEventListener('input', (e) => { if (/^delete/.test(e.inputType || '')) return; const d = han.value.replace(/\D/g, '').slice(0, 8); han.value = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'); mau(); }); han.addEventListener('blur', () => { const n = docNgay(han.value); if (n) han.value = hienNgay(n); mau(); }); mau();
    const o = el('div', { className: 'kh-o' }, el('label', {}, 'Số lượng', sl, el('em', { textContent: dang.dvt })), ...(dang.mon ? [el('label', {}, 'Hạn sử dụng', han)] : []), el('div', { className: 'kh-lo-chan' }, x)); x.addEventListener('click', () => { o.remove(); soLo(); tinh(); }); q('lo').append(o); o.doc = () => ({ sl: sl.value.trim(), han: han.value.trim() }); return o;
  };
  const oTen = q('ten'); const tenGon = () => oTen.value.replace(/\s+/g, ' ').trim(); const caoTen = () => { oTen.style.height = 'auto'; oTen.style.height = `${oTen.scrollHeight}px`; };
  oTen.addEventListener('input', caoTen); addEventListener('resize', () => { if (to.open) caoTen(); }); oTen.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); oTen.blur(); } });
  const docLo = () => $$('.kh-o', q('lo')).map((o) => o.doc());
  const doc = () => ({ lo: JSON.stringify(docLo()), gia: q('gia')?.value ?? '', nhap: q('gia-nhap')?.value ?? '', anh: anhMoi, moi: dang.id ? '' : JSON.stringify([q('dvt').value, q('nhom').value]), ten: tenGon() });
  const daSua = () => { const x = doc(); return Object.keys(x).some((k) => x[k] !== goc[k]); };
  const xemAnh = (src) => { const i = q('xem'); i.hidden = !src; if (src) i.src = src; else i.removeAttribute('src'); q('chu-hinh').textContent = src ? 'Đổi ảnh' : 'Chụp ảnh'; q('hinh').disabled = !!dang.khoaAnh; q('hinh').parentElement.classList.toggle('khoa', !!dang.khoaAnh); };
  const keTiep = () => { const i = hangCho.indexOf(dang.id); return hangCho.slice(i + 1).map((id) => hang.find((h) => h.id === id)).find((h) => h && hop[loc](h)); };
  /* Món mới: đang gõ tên mà trong máy có món giống thì hiện ra để bấm vào, khỏi tạo trùng. Ảnh vừa chụp mang theo. */
  const giong = () => {
    let x = []; const t = tenGon(); if (!dang.id && t.length > 2) { const r = TimHang.tao(hang)(t); x = r.khop.length ? (r.khop.length < 7 ? r.khop : []) : r.gan.length < 4 ? r.gan : []; } // trúng quá nhiều món là tên còn chung chung
    const nut = (h) => { const b = el('button', { type: 'button' }, hinh(h), el('b', { textContent: h.ten })); b.addEventListener('click', () => mo(h, [], { anh: anhMoi, lo: docLo().filter((l) => l.sl || l.han) })); return b; };
    q('giong').hidden = !x.length; q('giong').replaceChildren(...(x.length ? [el('p', { textContent: 'Có phải món này không?' }), ...x.slice(0, 3).map(nut)] : []));
  };
  const soO = (v) => Number(String(v).replace(/[.,\s]/g, '')) || 0;
  const tinh = () => { const o = q('o-tien'); if (!o) return; const sl = docLo().reduce((t, l) => t + soO(l.sl), 0); const g = dang.khoaVon ? 0 : soO(q('gia-nhap').value); o.hidden = !(sl && g); q('thanh-tien').textContent = `${tien(sl)} × ${tien(g)} = ${tien(sl * g)}`; };
  const mo = (h, cho = [], mang = null) => {
    dang = h; hangCho = cho; anhMoi = ''; boQua = ''; lanAnh++; loi(''); q('tieu').textContent = h.id ? 'Kiểm hàng' : 'Món mới'; oTen.value = h.ten || ''; { const xem = !!du.chiDem && !!h.id; oTen.readOnly = xem; oTen.tabIndex = xem ? -1 : 0; q('o-ten').classList.toggle('chi-xem', xem); } q('ma').textContent = h.id ? h.ma : 'Mã tự đặt theo tên'; q('phan-moi').hidden = !!h.id; q('dvt').value = ''; q('nhom').value = '';
    xemAnh(h.anh ? `/media/${h.anh}` : ''); q('lo').replaceChildren(); (h.dem || (h.han?.length ? h.han.map((x) => ({ han: x })) : [{}])).forEach(themLo); soLo(); if (q('gia')) q('gia').value = tien(h.gia);
    if (q('gia-nhap')) { q('gia-nhap').value = tien(h.giaNhap); q('o-nhap').hidden = !!h.khoaVon; q('khoa-nhap').hidden = !h.khoaVon; $('b', q('khoa-nhap')).textContent = h.giaNhap == null ? 'Theo từng món' : tien(h.giaNhap); }
    { const n = keTiep() ? hangCho.slice(hangCho.indexOf(h.id)).filter((id) => hang.some((y) => y.id === id && hop[loc](y))).length : 0; q('con-lai').textContent = n ? `Còn ${n} món` : ''; } goc = doc();
    if (mang) { if (mang.anh && !h.khoaAnh) { anhMoi = mang.anh; xemAnh(anhMoi); } if (mang.lo.length && h.dem) loi('Món này đã đếm rồi. Số bên dưới là số đã đếm.'); else if (mang.lo.length) { q('lo').replaceChildren(); mang.lo.forEach((l) => themLo({ sl: l.sl, han: docNgay(l.han) })); soLo(); } }
    giong(); tinh(); if (!to.open) to.showModal(); caoTen(); q('than').scrollTop = 0; if (matchMedia('(pointer: fine)').matches) (h.id ? $('input', q('lo')) : oTen).focus();
  };
  const dong = () => { if (ban) return; if (daSua() && boQua !== 'dong') { boQua = 'dong'; loi('Chưa lưu. Bấm × lần nữa để bỏ phần vừa ghi.'); return; } goc = doc(); to.close(); };
  to.addEventListener('cancel', (e) => { e.preventDefault(); dong(); }); q('dong').addEventListener('click', dong); to.addEventListener('click', (e) => { if (e.target === to) { e.stopPropagation(); dong(); } }); addEventListener('beforeunload', (e) => { if (to.open && daSua()) e.preventDefault(); });
  f.addEventListener('input', () => { boQua = ''; loi(''); tinh(); }); oTen.addEventListener('input', giong); q('them-lo').addEventListener('click', () => { const o = themLo(); soLo(); $('input', o).focus(); });
  ds.addEventListener('click', (e) => { const b = e.target.closest('[data-mon]'); if (b) mo(hang.find((h) => h.id === Number(b.dataset.mon)), oTim.value.trim() || loc === 'het' ? [] : xem().khop.map((h) => h.id)); });
  $$('[data-mon-moi]').forEach((b) => b.addEventListener('click', () => mo({ id: 0, ten: xem().khop.length ? '' : oTim.value.trim(), mon: true, dvt: '', han: [] }))); q('dvt').addEventListener('input', () => { $$('em', q('lo')).forEach((x) => { x.textContent = q('dvt').value; }); });

  const nhanAnh = async (t) => {
    if (!t || !to.open || ban || dang.khoaAnh) return; const n = ++lanAnh;
    try {
      const b = await createImageBitmap(t); const k = Math.min(1, 800 / Math.max(b.width, b.height)); const c = el('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) });
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close(); if (n !== lanAnh) return; anhMoi = c.toDataURL('image/jpeg', 0.85); xemAnh(anhMoi); loi('');
    } catch (_) { loi('Không đọc được ảnh này. Chụp lại hoặc chọn ảnh khác.'); }
  };
  q('hinh').addEventListener('change', (e) => { nhanAnh(e.target.files[0]).finally(() => { e.target.value = ''; }); });
  document.addEventListener('paste', (e) => { const t = to.open && [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (t) { e.preventDefault(); nhanAnh(t); } });

  const gui = async (u, body) => {
    let r; try { r = await fetch(u, { method: 'POST', headers: { 'x-csrf-token': tr.dataset.csrf }, body: new URLSearchParams(body) }); } catch (_) { throw new Error('Mất mạng, chưa lưu được. Bấm Lưu lại khi có mạng.'); }
    if (r.redirected || !/json/.test(r.headers.get('content-type') || '')) throw new Error('Chưa lưu được. Tải lại trang, đăng nhập rồi ghi lại món này.'); const j = await r.json(); if (j.error) throw new Error(j.error); return j;
  };
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (ban) return; document.activeElement?.blur?.(); const x = doc(); const h = dang; const body = {};
    if (!x.ten) { loi('Ghi tên hàng.'); oTen.focus(); return; } if (h.id && x.ten !== goc.ten) body.ten = x.ten;
    if (!h.id) { Object.assign(body, { ten: x.ten, dvt: q('dvt').value, nhom: q('nhom').value }); }
    if (x.lo !== goc.lo) {
      const co = docLo().filter((l) => l.sl || l.han);
      if (co.length) {
        const lo = co.map((l) => ({ sl: l.sl.replace(/[.,\s]/g, ''), han: docNgay(l.han) })); if (lo.some((l) => l.han === null)) { loi('Hạn sử dụng chưa đúng. Gõ 30/06/2027, hoặc 06/2027 nếu chỉ có tháng.'); return; }
        if (lo.some((l) => l.sl === '')) { loi('Có hạn chưa ghi số lượng. Không còn cái nào thì ghi 0.'); return; } if (lo.some((l) => !/^\d+$/.test(l.sl))) { loi('Số lượng chỉ ghi số.'); return; }
        if (lo.length === 1 && h.mon && !lo[0].han && Number(lo[0].sl) && h.han?.length && boQua !== 'han') { boQua = 'han'; loi('Chưa ghi hạn sử dụng. Món không có hạn thì bấm Lưu lần nữa.'); return; }
        body.ds = JSON.stringify(lo);
      } else if (h.dem) { loi('Ghi số lượng. Không còn cái nào thì ghi 0.'); return; }
    }
    if (x.gia !== goc.gia) body.gia = x.gia; if (x.nhap !== goc.nhap && !h.khoaVon) body.gia_nhap = x.nhap; if (anhMoi) body.anh = anhMoi;
    const sang = () => { const s = keTiep(); if (s) mo(s, hangCho); else to.close(); }; if (!Object.keys(body).length) { sang(); return; }
    ban = true; q('luu').disabled = true; loi('');
    try { const r = await gui(`/kiem-hang/mon${h.id ? `/${h.id}` : ''}`, body); const s = keTiep(); if (r.mon) { hang = hang.filter((y) => y.id !== r.mon.id).concat(r.mon).sort((a, b) => a.ten.localeCompare(b.ten, 'vi')); } if (!h.id) oTim.value = ''; ve(); bao(`Đã lưu ${r.mon?.ten || h.ten}`); goc = doc(); if (s) mo(s, hangCho); else to.close(); } catch (y) { loi(y.message); } finally { ban = false; q('luu').disabled = false; }
  });

  /* Thấy việc điện thoại kia vừa làm; món đang mở thì để yên */
  const capNhat = async () => { if (document.hidden || ban || to.open) return; try { const r = await fetch('/kiem-hang/ds'); if (!r.ok || r.redirected) return; const moi = await r.json(); if (ban || to.open || JSON.stringify(moi) === JSON.stringify(hang)) return; hang = moi; ve(); } catch (_) { /* mất mạng: lần sau xem lại */ } };
  setInterval(capNhat, 20000); document.addEventListener('visibilitychange', capNhat); ve(); hienTab();
})();
