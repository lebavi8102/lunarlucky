/** Kiểm hàng bằng điện thoại. Mỗi món lưu riêng, chỉ gửi phần vừa sửa để hai người cùng ghi không đè nhau.
 *  Không dùng confirm(): trình duyệt trong Zalo có thể không hiện hộp hỏi. */
(() => {
  const tr = document.querySelector('[data-kiem-hang]'); if (!tr) return;
  const { $, $$, el, tien, bao, hinh, docNgay, dongLo, nutThem, cungNha, mauMoi, nutMau, hoaDau, thuNho, gui } = GhiMon;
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
  const theoMau = (h) => { const m = new Map(); (h.dem || []).forEach((l) => l.mau && m.set(l.mau, (m.get(l.mau) || 0) + l.sl)); return [...m].map(([t, n]) => `${t} ${tien(n)}`).join(', '); };
  const ve = () => {
    const r = xem(); const x = [...r.khop, ...r.gan]; const tim = !!oTim.value.trim(); const dong = x.map((h) => { const b = el('button', { type: 'button', className: 'kh-mon' }, hinh(h), el('span', {}, el('b', { textContent: h.ten }), el('small', { textContent: [h.ma, h.nhom].filter(Boolean).join(' · ') }), ...(theoMau(h) ? [el('small', { className: 'kh-cac-mau', textContent: theoMau(h) })] : [])), el('span', { className: 'r' }, ...('gia' in h ? [el('b', { textContent: chuGia(h), className: /\d/.test(chuGia(h)) ? '' : 'chua' })] : []), el('strong', { className: h.dem ? '' : 'chua', textContent: `Tồn: ${tien(h.ton ?? (h.dem || []).reduce((t, l) => t + l.sl, 0))}` }))); b.dataset.mon = h.id; return b; });
    if (r.gan.length) dong.splice(r.khop.length, 0, el('p', { className: 'gan-giong', textContent: 'Gần giống' })); ds.replaceChildren(...dong);
    $$('[data-loc]').forEach((b) => { b.setAttribute('aria-pressed', !tim && b.dataset.loc === loc); $('b', b).textContent = hang.filter(hop[b.dataset.loc]).length; }); $('[data-da-dem]').textContent = `${hang.filter((h) => h.dem).length}/${hang.length} hàng hóa`;
    const t = $('[data-trong]'); t.hidden = !!x.length; t.textContent = tim ? 'Không thấy món này.' : het[loc]; $('[data-o-them]').hidden = !tim || !!r.khop.length;
    const o = $('[data-o-tong]'); if (o) { const co = hang.filter((h) => h.tien); o.hidden = !co.length; $('[data-tong]').textContent = tien(co.reduce((s, h) => s + h.tien, 0)); }
  };
  oTim.addEventListener('input', ve); $$('[data-loc]').forEach((b) => b.addEventListener('click', () => { loc = b.dataset.loc; oTim.value = ''; try { sessionStorage.setItem('kiem-loc', loc); } catch (_) { /* máy không cho lưu */ } ve(); hienTab(); }));

  /* Trang ghi một món */
  const to = $('#kh-mon'); const f = $('[data-f-mon]'); const q = (s) => $(`[data-${s}]`, f); let dang = null; let goc = null; let anhMoi = ''; let hangCho = []; let ban = false; let boQua = ''; let lanAnh = 0; let den = null;
  const loi = (s) => { const p = q('loi'); p.textContent = s; p.hidden = !s; };
  const soLo = () => { const m = $$('.kh-o', q('lo')); m.forEach((o) => { $('.kh-lo-chan', o).hidden = m.length < 2; }); q('them-lo').hidden = !dang.mon; q('them-mau').hidden = !dang.mon || !(dang.id || dang.goc); };
  const themLo = (l = {}) => { const o = dongLo(l, { dvt: dang.dvt, mon: dang.mon, nay: du.nay, bo: () => { soLo(); tinh(); } }); q('lo').append(o); return o; };
  const oTen = q('ten'); const tenGon = () => oTen.value.replace(/\s+/g, ' ').trim(); const caoTen = () => { oTen.style.height = 'auto'; oTen.style.height = `${oTen.scrollHeight}px`; };
  oTen.addEventListener('input', caoTen); addEventListener('resize', () => { if (to.open) caoTen(); }); oTen.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); oTen.blur(); } });
  const docLo = () => $$('.kh-o', q('lo')).map((o) => o.doc());
  const doc = () => ({ lo: JSON.stringify(docLo()), gia: q('gia')?.value ?? '', nhap: q('gia-nhap')?.value ?? '', anh: anhMoi, moi: dang.id ? '' : JSON.stringify([q('dvt').value, q('nhom').value]), ten: tenGon(), mau: hoaDau(q('mau').value) });
  const daSua = () => { const x = doc(); return Object.keys(x).some((k) => x[k] !== goc[k]); };
  const xemAnh = (src) => { const i = q('xem'); i.hidden = !src; if (src) i.src = src; else i.removeAttribute('src'); q('chu-hinh').textContent = src ? 'Đổi ảnh' : 'Chụp ảnh'; q('hinh').disabled = !!dang.khoaAnh; q('hinh').parentElement.classList.toggle('khoa', !!dang.khoaAnh); };
  const keTiep = () => { const i = hangCho.indexOf(dang.id); return hangCho.slice(i + 1).map((id) => hang.find((h) => h.id === id)).find((h) => h && hop[loc](h)); };
  /* Món mới: đang gõ tên mà trong máy có món giống thì hiện ra để bấm vào, khỏi tạo trùng. Ảnh vừa chụp mang theo. */
  const giong = () => {
    const x = dang.id || dang.goc ? [] : GhiMon.giong(hang, tenGon());
    const nut = (h) => { const b = el('button', { type: 'button' }, hinh(h), el('b', { textContent: h.ten })); b.addEventListener('click', () => mo(h, [], { anh: anhMoi, lo: docLo().filter((l) => l.sl || l.han) })); return b; };
    q('giong').hidden = !x.length; q('giong').replaceChildren(...(x.length ? [el('p', { textContent: 'Có phải món này không?' }), ...x.map(nut)] : []));
  };
  const soO = (v) => Number(String(v).replace(/[.,\s]/g, '')) || 0;
  const tinh = () => { const o = q('o-tien'); if (!o) return; const sl = docLo().reduce((t, l) => t + soO(l.sl), 0); const g = dang.khoaVon ? 0 : soO(q('gia-nhap').value); o.hidden = !(sl && g); q('thanh-tien').textContent = `${tien(sl)} × ${tien(g)} = ${tien(sl * g)}`; };
  const mo = (h, cho = [], mang = null) => {
    dang = h; hangCho = cho; anhMoi = ''; boQua = ''; lanAnh++; den = null; loi(''); q('tieu').textContent = h.id ? 'Kiểm hàng' : h.goc ? 'Thêm màu' : 'Món mới'; oTen.value = h.chung || h.ten || ''; { const xem = !!h.goc || (!!du.chiDem && !!h.id); oTen.readOnly = xem; oTen.tabIndex = xem ? -1 : 0; q('o-ten').classList.toggle('chi-xem', xem); } q('ma').textContent = h.id ? h.ma : h.goc ? 'Mã tự đặt theo màu' : 'Mã tự đặt theo tên'; q('phan-moi').hidden = !!(h.id || h.goc); { const o = q('mau'); q('o-mau').hidden = !!h.id; o.value = ''; o.placeholder = h.goc ? 'đỏ' : 'không bắt buộc'; } nutMau(q('cac-mau'), cungNha(hang, h), h, (x) => (x.dem || []).reduce((t, l) => t + l.sl, x.dem ? 0 : x.ton || 0), sangMau); q('xoa-mau').hidden = !h.cha; q('dvt').value = ''; q('nhom').value = '';
    xemAnh(h.anh ? `/media/${h.anh}` : ''); q('lo').replaceChildren(); (h.dem || (h.han?.length ? h.han : [{}])).forEach(themLo); soLo(); if (q('gia')) q('gia').value = tien(h.gia);
    if (q('gia-nhap')) { q('gia-nhap').value = tien(h.giaNhap); q('o-nhap').hidden = !!h.khoaVon; q('khoa-nhap').hidden = !h.khoaVon; $('b', q('khoa-nhap')).textContent = h.giaNhap == null ? 'Theo từng món' : tien(h.giaNhap); }
    { const n = keTiep() ? hangCho.slice(hangCho.indexOf(h.id)).filter((id) => hang.some((y) => y.id === id && hop[loc](y))).length : 0; q('con-lai').textContent = n ? `Còn ${n} món` : ''; } goc = doc();
    if (mang) { if (mang.anh && !h.khoaAnh) { anhMoi = mang.anh; xemAnh(anhMoi); } if (mang.lo.length && h.dem) loi('Món này đã đếm rồi. Số bên dưới là số đã đếm.'); else if (mang.lo.length) { q('lo').replaceChildren(); mang.lo.forEach((l) => themLo({ ...l, han: docNgay(l.han) })); soLo(); } }
    giong(); tinh(); if (!to.open) to.showModal(); caoTen(); q('than').scrollTop = 0; if (h.goc) q('mau').focus(); else if (matchMedia('(pointer: fine)').matches) (h.id ? $('[data-sl]', q('lo')) : oTen).focus();
  };
  /* Sang màu khác: đang ghi dở thì lưu trước rồi mới sang */
  const sangMau = (h) => { if (ban) return; if (!daSua()) { mo(h, hangCho); return; } den = h; f.requestSubmit(); };
  q('them-mau').addEventListener('click', () => {
    if (ban) return; const m = mauMoi(hang, dang); const x = doc(); const chiSo = dang.id && !dang.chung && !dang.dem && x.ten === goc.ten && x.gia === goc.gia && x.nhap === goc.nhap;
    if (chiSo && daSua()) mo(m, hangCho, { anh: anhMoi, lo: docLo().filter((l) => l.sl || l.han) }); else sangMau(m); // số và ảnh vừa ghi là của màu đang thêm
  });
  q('xoa-mau').addEventListener('click', async () => {
    if (ban) return; const h = dang; const n = (h.dem || []).reduce((t, l) => t + l.sl, h.dem ? 0 : h.ton || 0); if (boQua !== 'xoa') { boQua = 'xoa'; loi(`Xóa màu ${h.mau}${n ? `, bỏ luôn ${tien(n)} ${h.dvt}`.trimEnd() : ''}? Bấm Xóa màu này lần nữa.`); q('than').scrollTop = 0; return; }
    ban = true; loi(''); try { const r = await gui(tr.dataset.csrf, `/kiem-hang/mon/${h.id}/xoa-mau`, {}, 'Xóa màu này'); hang = r.hang; ve(); bao(`Đã xóa màu ${h.mau}`); goc = doc(); to.close(); } catch (y) { boQua = ''; loi(y.message); } finally { ban = false; }
  });
  const dong = () => { if (ban) return; if (daSua() && boQua !== 'dong') { boQua = 'dong'; loi('Chưa lưu. Bấm × lần nữa để bỏ phần vừa ghi.'); return; } goc = doc(); to.close(); };
  to.addEventListener('cancel', (e) => { e.preventDefault(); dong(); }); q('dong').addEventListener('click', dong); to.addEventListener('click', (e) => { if (e.target === to) { e.stopPropagation(); dong(); } }); addEventListener('beforeunload', (e) => { if (to.open && daSua()) e.preventDefault(); });
  f.addEventListener('input', () => { boQua = ''; loi(''); tinh(); }); oTen.addEventListener('input', giong); nutThem(q, themLo, soLo);
  ds.addEventListener('click', (e) => { const b = e.target.closest('[data-mon]'); if (b) mo(hang.find((h) => h.id === Number(b.dataset.mon)), oTim.value.trim() || loc === 'het' ? [] : xem().khop.map((h) => h.id)); });
  $$('[data-mon-moi]').forEach((b) => b.addEventListener('click', () => mo({ id: 0, ten: xem().khop.length ? '' : oTim.value.trim(), mon: true, dvt: '', han: [] }))); q('dvt').addEventListener('input', () => { $$('em', q('lo')).forEach((x) => { x.textContent = q('dvt').value; }); });

  const nhanAnh = async (t) => {
    if (!t || !to.open || ban || dang.khoaAnh) return; const n = ++lanAnh;
    try {
      const a = await thuNho(t); if (n !== lanAnh) return; anhMoi = a; xemAnh(a); loi('');
    } catch (_) { loi('Không đọc được ảnh này. Chụp lại hoặc chọn ảnh khác.'); }
  };
  q('hinh').addEventListener('change', (e) => { nhanAnh(e.target.files[0]).finally(() => { e.target.value = ''; }); });
  document.addEventListener('paste', (e) => { const t = to.open && [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (t) { e.preventDefault(); nhanAnh(t); } });

  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (ban) return; document.activeElement?.blur?.(); const x = doc(); const h = dang; const body = {}; const toi = den; den = null;
    if (!x.ten) { loi('Ghi tên hàng.'); oTen.focus(); return; } if (h.id && x.ten !== goc.ten) body.ten = x.ten;
    if (h.goc && !x.mau) { loi('Ghi tên màu.'); q('mau').focus(); return; } if (x.mau) body.mau = x.mau;
    if (!h.id && !h.goc) { Object.assign(body, { ten: x.ten, dvt: q('dvt').value, nhom: q('nhom').value }); }
    if (x.lo !== goc.lo) {
      const co = docLo().filter((l) => l.sl || l.han);
      if (co.length) {
        const lo = co.map((l) => ({ sl: l.sl.replace(/[.,\s]/g, ''), han: docNgay(l.han), mau: l.mau })); if (lo.some((l) => l.han === null)) { loi('Hạn sử dụng chưa đúng. Gõ 30/06/2027, hoặc 06/2027 nếu chỉ có tháng.'); return; }
        if (lo.some((l) => l.sl === '')) { loi('Có dòng chưa ghi số lượng. Không còn cái nào thì ghi 0.'); return; } if (lo.some((l) => !/^\d+$/.test(l.sl))) { loi('Số lượng chỉ ghi số.'); return; }
        if (h.mon && lo.every((l) => !l.han) && lo.some((l) => Number(l.sl)) && ((h.goc && h.coHan) || h.han?.some((x) => x.han)) && boQua !== 'han') { boQua = 'han'; loi('Chưa ghi hạn sử dụng. Món không có hạn thì bấm Lưu lần nữa.'); return; }
        body.ds = JSON.stringify(lo);
      } else if (h.dem) { loi('Ghi số lượng. Không còn cái nào thì ghi 0.'); return; }
    }
    if (x.mau && !docLo().some((l) => soO(l.sl))) { loi(`Ghi số lượng của màu ${x.mau}.`); $('[data-sl]', q('lo')).focus(); return; }
    if (x.gia !== goc.gia) body.gia = x.gia; if (x.nhap !== goc.nhap && !h.khoaVon) body.gia_nhap = x.nhap; if (anhMoi) body.anh = anhMoi;
    const sang = () => { const s = toi ? hang.find((y) => y.id === toi.id) || (toi.goc && toi) : keTiep(); if (s) mo(s, hangCho); else to.close(); }; if (!Object.keys(body).length) { sang(); return; }
    ban = true; q('luu').disabled = true; loi('');
    try { const r = await gui(tr.dataset.csrf, `/kiem-hang/mon${h.goc ? `/${h.goc}/mau` : h.id ? `/${h.id}` : ''}`, body); if (r.hang) hang = r.hang; else if (r.mon) { hang = hang.filter((y) => y.id !== r.mon.id).concat(r.mon).sort((a, b) => a.ten.localeCompare(b.ten, 'vi')); } if (!h.id) oTim.value = ''; ve(); bao(`Đã lưu ${r.mon?.ten || h.ten}`); goc = doc(); sang(); } catch (y) { loi(y.message); } finally { ban = false; q('luu').disabled = false; }
  });

  /* Thấy việc điện thoại kia vừa làm; món đang mở thì để yên */
  const capNhat = async () => { if (document.hidden || ban || to.open) return; try { const r = await fetch('/kiem-hang/ds'); if (!r.ok || r.redirected) return; const moi = await r.json(); if (ban || to.open || JSON.stringify(moi) === JSON.stringify(hang)) return; hang = moi; ve(); } catch (_) { /* mất mạng: lần sau xem lại */ } };
  setInterval(capNhat, 20000); document.addEventListener('visibilitychange', capNhat); ve(); hienTab();
  /* Từ trang chi tiết hàng bấm "+ Thêm màu" thì mở sẵn ô ghi màu */
  const maMau = Number(new URLSearchParams(location.search).get('mau')); const nhaMau = maMau && hang.find((h) => h.mon && (h.id === maMau || h.cha === maMau)); if (nhaMau) { history.replaceState(null, '', location.pathname); mo(mauMoi(hang, nhaMau)); }
})();
