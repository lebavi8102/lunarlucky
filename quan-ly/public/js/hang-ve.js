/** Hàng mới về bằng điện thoại: tìm món, ghi số lượng (và hạn, khi du.hanNhap bật), xong hết thì bấm một nút là vào kho. Danh sách đang ghi nằm trong máy,
 *  lỡ tắt trang vẫn còn. Mỗi lần ghi có một mã riêng (khoa): mạng rớt rồi bấm lại thì vẫn là phiếu cũ. */
(() => {
  const tr = document.querySelector('[data-hang-ve]'); if (!tr) return;
  const { $, $$, el, tien, bao, hinh, docNgay, hienNgay, dongLo, nutThem, cungNha, mauMoi, nutMau, hoaDau, thuNho, giong: monGiong, gui } = GhiMon;
  const du = JSON.parse($('#du-ve').textContent); let { hang, cho } = du; const csrf = tr.dataset.csrf;
  const mon = (id) => hang.find((h) => h.id === id); const hien = () => hang.filter((h) => !h.cho || gio.ds.some((d) => d.id === h.id)); /* màu chưa vào kho chỉ hiện khi nằm trong danh sách đang ghi */ const cong = (lo) => lo.reduce((t, l) => t + l.sl, 0);

  /* Danh sách đang ghi: { khoa, note, ds: [{ id, lo: [{ sl, han }] }], phieu, ban }. phieu: đang sửa lại phiếu đã ghi */
  const cat = `hang-ve:${du.uid}`; const maMoi = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-0`).toLowerCase(); const trang = () => ({ khoa: maMoi(), note: '', ds: [] });
  let gio = trang(); try { const g = JSON.parse(localStorage.getItem(cat)); if (g && Array.isArray(g.ds) && typeof g.khoa === 'string') gio = g; } catch (_) { /* máy không cho lưu */ }
  const giu = () => { try { if (gio.ds.length || gio.phieu) localStorage.setItem(cat, JSON.stringify(gio)); else localStorage.removeItem(cat); } catch (_) { /* máy không cho lưu */ } };
  /* Danh sách ghi dở từ trước khi mỗi màu một mã: dòng ghi "Đỏ" chuyển sang đúng mã Đỏ */
  const doiMau = () => { const ra = new Map(); const bo = (id, l) => ra.set(id, [...(ra.get(id) || []), l]); for (const d of gio.ds) for (const l of d.lo) { const m = l.mau && hang.find((x) => x.cha === d.id && x.mau.toLowerCase() === l.mau.toLowerCase()); if (m) bo(m.id, { ...l, mau: '' }); else bo(d.id, l); } gio.ds = [...ra].map(([id, lo]) => ({ id, lo })); };
  const loc = () => { doiMau(); const n = gio.ds.length; const mat = gio.ds.map((d) => !mon(d.id) && hang.find((x) => x.cha === d.id)?.chung).find(Boolean); gio.ds = gio.ds.filter((d) => mon(d.id)); if (gio.phieu && !cho.some((p) => p.phieu === gio.phieu)) { gio = trang(); loiTrang('Phiếu đang sửa đã có người điền giá nên không sửa ở đây được nữa. Cần sửa số thì báo chủ cửa hàng.'); } else if (gio.ds.length < n) loiTrang(mat ? `${mat} giờ chia từng màu. Tìm lại tên đó rồi ghi số của từng màu.` : 'Có món vừa bị xóa khỏi danh sách hàng nên đã bỏ ra.'); giu(); };
  const loiTrang = (s) => { const p = $('[data-loi-trang]'); p.textContent = s; p.hidden = !s; };

  const ds = $('[data-ds]'); const oTim = $('[data-tim]'); const nutXong = $('[data-xong]'); const oNote = $('[data-note]'); let ban = false;
  const dongMon = (h, lo) => { const b = el('button', { type: 'button', className: 'kh-mon' }, hinh(h), el('span', {}, el('b', { textContent: h.ten }), ...(lo?.some((l) => l.han || l.mau) ? lo.map((l) => `${[l.mau, l.han && `HSD ${hienNgay(l.han)}`].filter(Boolean).join(', ')}${lo.length > 1 ? `: ${tien(l.sl)}` : ''}`) : [[h.ma, h.nhom].filter(Boolean).join(' · ')]).map((x) => el('small', { textContent: x }))), el('span', { className: 'r' }, ...(lo ? [el('strong', { textContent: `${tien(cong(lo))} ${h.dvt}`.trim() })] : []))); b.dataset.mon = h.id; return b; };
  const ve = () => {
    const chu = oTim.value.trim(); const tim = !!chu; const r = tim ? TimHang.tao(hien())(chu) : { khop: [], gan: [] }; const co = (id) => gio.ds.find((d) => d.id === id)?.lo;
    const dong = tim ? [...r.khop, ...r.gan].map((h) => dongMon(h, co(h.id))) : gio.ds.map((d) => dongMon(mon(d.id), d.lo)); if (r.gan.length) dong.splice(r.khop.length, 0, el('p', { className: 'gan-giong', textContent: 'Gần giống' })); ds.replaceChildren(...dong);
    const n = gio.ds.length; const t = $('[data-trong]'); t.hidden = !!dong.length; t.textContent = tim ? 'Không thấy món này.' : gio.phieu ? 'Phiếu này không còn món nào.' : 'Gõ tên món vừa về để ghi số lượng.'; $('[data-o-them]').hidden = !tim || !!r.khop.length;
    $('[data-o-gio]').hidden = tim || !(n || gio.phieu); $('[data-tieu-gio]').textContent = gio.phieu ? `Sửa phiếu ${gio.phieu}` : 'Hàng vừa về'; $('[data-tong-gio]').textContent = `SL ${tien(gio.ds.reduce((s, d) => s + cong(d.lo), 0))}`;
    $('[data-o-xong]').hidden = tim || !(n || gio.phieu); $('[data-thoi]').hidden = !gio.phieu; nutXong.hidden = tim || !n; nutXong.textContent = ban ? 'Đang ghi…' : gio.phieu ? `Lưu lại, ${n} món` : `Xong, ${n} món`; nutXong.disabled = ban; if (oNote !== document.activeElement) oNote.value = gio.note;
    const x = cho.filter((p) => p.phieu !== gio.phieu); $('[data-o-cho]').hidden = tim || !x.length;
    $('[data-cho]').replaceChildren(...x.map((p) => { const b = el('button', { type: 'button', className: 'kh-mon hv-phieu' }, el('span', {}, el('b', { textContent: p.note || p.phieu }), el('small', { textContent: p.luc })), el('span', { className: 'r' }, el('b', { textContent: `${p.soMon} món` }), el('small', { textContent: `SL ${tien(p.sl)}` }))); b.dataset.phieu = p.phieu; return b; }));
  };
  const moPhieu = (p) => { const m = new Map(); p.dong.forEach((d) => m.set(d.id, [...(m.get(d.id) || []), { sl: d.sl, han: d.han || '', mau: d.mau || '' }])); gio = { ...trang(), note: p.note, phieu: p.phieu, ban: p.ban, ds: [...m].map(([id, lo]) => ({ id, lo })) }; loiTrang(''); loc(); ve(); scrollTo({ top: 0 }); };
  oTim.addEventListener('input', ve); oNote.addEventListener('input', () => { gio.note = oNote.value; giu(); });
  $('[data-cho]').addEventListener('click', (e) => {
    const p = cho.find((x) => x.phieu === e.target.closest('[data-phieu]')?.dataset.phieu); if (!p || ban) return; if (gio.ds.length) { loiTrang(gio.phieu ? `Lưu phiếu ${gio.phieu} trước, rồi mở phiếu này.` : 'Bấm Xong cho hàng đang ghi trước, rồi mở phiếu cũ.'); scrollTo({ top: 0 }); return; }
    moPhieu(p);
  });
  $('[data-thoi]').addEventListener('click', () => { if (ban) return; gio = trang(); giu(); loiTrang(''); ve(); });
  nutXong.addEventListener('click', async () => {
    if (ban || !gio.ds.length) return; ban = true; loiTrang(''); ve(); const n = gio.ds.length; const sua = !!gio.phieu;
    const body = { ds: JSON.stringify(gio.ds.flatMap((d) => d.lo.map((l) => ({ id: d.id, sl: l.sl, han: l.han || '', mau: l.mau || '' })))), note: gio.note, ...(sua ? { phieu: gio.phieu, ban: gio.ban } : { khoa: gio.khoa }) };
    try { const r = await gui(csrf, '/hang-moi-ve', body, sua ? 'Lưu lại' : 'Xong'); ({ hang, cho } = r); gio = trang(); giu(); bao(!sua ? `Đã ghi ${n} món vào kho` : r.giu ? `Đã sửa phiếu. ${r.giu} món đã đếm lại sau đó nên kho giữ theo số đếm.` : 'Đã sửa phiếu'); } catch (y) { loiTrang(y.message); scrollTo({ top: 0 }); } finally { ban = false; ve(); }
    if (sua && gio.phieu) { await capNhat(); const p = cho.find((x) => x.phieu === gio.phieu); if (p && p.ban !== gio.ban) { moPhieu(p); loiTrang('Phiếu này vừa được sửa ở máy khác. Đây là số mới nhất, xem lại rồi sửa tiếp.'); } }
  });

  /* Trang ghi một món */
  const to = $('#kh-mon'); const f = $('[data-f-mon]'); const q = (s) => $(`[data-${s}]`, f); let dang = null; let goc = null; let anhMoi = ''; let boQua = ''; let lanAnh = 0; let gui1 = false; let den = null;
  const loi = (s) => { const p = q('loi'); p.textContent = s; p.hidden = !s; };
  const soLo = () => { const m = $$('.kh-o', q('lo')); m.forEach((o) => { $('.kh-lo-chan', o).hidden = m.length < 2; }); q('them-lo').hidden = !dang.mon || !du.hanNhap; q('them-mau').hidden = !dang.mon || !(dang.id || dang.goc); };
  const themLo = (l = {}) => { const o = dongLo(l, { dvt: dang.dvt, mon: dang.mon && (du.hanNhap || !!l.han), nay: du.nay, bo: () => { soLo(); tinh(); } }); q('lo').append(o); return o; };
  const oTen = q('ten'); const tenGon = () => oTen.value.replace(/\s+/g, ' ').trim(); const caoTen = () => { oTen.style.height = 'auto'; oTen.style.height = `${oTen.scrollHeight}px`; };
  oTen.addEventListener('input', caoTen); addEventListener('resize', () => { if (to.open) caoTen(); }); oTen.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); oTen.blur(); } });
  const docLo = () => $$('.kh-o', q('lo')).map((o) => o.doc()); const doc = () => JSON.stringify([docLo(), anhMoi, dang.id ? '' : [tenGon(), q('dvt').value, q('nhom').value, hoaDau(q('mau').value)]]);
  const xemAnh = (src) => { const i = q('xem'); i.hidden = !src; if (src) i.src = src; else i.removeAttribute('src'); q('chu-hinh').textContent = src ? 'Đổi ảnh' : 'Chụp ảnh'; q('hinh').disabled = !!dang.khoaAnh; q('hinh').parentElement.classList.toggle('khoa', !!dang.khoaAnh); };
  const soO = (v) => Number(String(v).replace(/[.,\s]/g, '')) || 0;
  /* Trong kho đang có bao nhiêu, thêm hàng mới về thành bao nhiêu: ghi trùng là thấy ngay. Đang sửa phiếu cũ thì số cũ đã nằm trong kho rồi. */
  const tinh = () => { const co = dang.dem ? cong(dang.dem) : dang.ton ?? null; const cu = gio.phieu ? cho.find((p) => p.phieu === gio.phieu)?.dong.filter((d) => d.id === dang.id).reduce((t, d) => t + d.sl, 0) || 0 : 0; const sl = docLo().reduce((t, l) => t + soO(l.sl), 0); q('o-ton').hidden = co == null; q('chu-ton').textContent = sl ? 'Trong kho sẽ có' : 'Trong kho đang có'; q('ton').textContent = sl ? `${tien(co - cu)} + ${tien(sl)} = ${tien(co - cu + sl)}` : tien(co - cu); };
  /* Món mới: đang gõ tên mà trong máy có món giống thì hiện ra để bấm vào, khỏi tạo trùng */
  const giong = () => {
    const x = dang.id || dang.goc ? [] : monGiong(hien(), tenGon()); const nut = (h) => { const b = el('button', { type: 'button' }, hinh(h), el('b', { textContent: h.ten })); b.addEventListener('click', () => mo(h, { anh: anhMoi, lo: docLo().filter((l) => l.sl || l.han) })); return b; };
    q('giong').hidden = !x.length; q('giong').replaceChildren(...(x.length ? [el('p', { textContent: 'Có phải món này không?' }), ...x.map(nut)] : []));
  };
  const mo = (h, mang = null) => {
    const co = h.id ? gio.ds.find((d) => d.id === h.id) : null; dang = h; anhMoi = ''; boQua = ''; lanAnh++; den = null; loi(''); q('tieu').textContent = h.goc ? 'Thêm màu' : !h.id ? 'Món mới' : co ? 'Sửa số lượng' : 'Hàng mới về'; q('luu').textContent = co ? 'Lưu' : 'Thêm';
    oTen.value = h.chung || h.ten || ''; { const xem = !!(h.id || h.goc); oTen.readOnly = xem; oTen.tabIndex = xem ? -1 : 0; q('o-ten').classList.toggle('chi-xem', xem); const o = q('mau'); q('o-mau').hidden = !!h.id; o.value = ''; o.placeholder = h.goc ? 'đỏ' : 'không bắt buộc'; } nutMau(q('cac-mau'), cungNha(hien(), h), h, (x) => { const c = gio.ds.find((d) => d.id === x.id); return c ? cong(c.lo) : null; }, sangMau); q('ma').textContent = h.id ? [h.ma, h.nhom].filter(Boolean).join(' · ') : ''; q('phan-moi').hidden = !!(h.id || h.goc); if (!h.id) { q('dvt').value = ''; q('nhom').value = ''; }
    xemAnh(h.anh ? `/media/${h.anh}` : ''); q('lo').replaceChildren(); (co?.lo || [{}]).forEach(themLo); soLo(); q('bo').hidden = !co; q('dem-nay').hidden = !h.demNay || !!co; goc = doc();
    if (mang) { if (mang.anh && !h.khoaAnh) { anhMoi = mang.anh; xemAnh(anhMoi); } if (mang.lo.length && !co) { q('lo').replaceChildren(); mang.lo.forEach((l) => themLo({ ...l, han: docNgay(l.han) })); soLo(); } else if (mang.lo.length) loi('Món này đã ghi rồi. Số bên dưới là số đã ghi.'); }
    giong(); tinh(); if (!to.open) to.showModal(); caoTen(); q('than').scrollTop = 0; if (h.goc) q('mau').focus(); else if (matchMedia('(pointer: fine)').matches) (h.id ? $('[data-sl]', q('lo')) : oTen).focus();
  };
  /* Sang màu khác: đang ghi dở thì thêm vào danh sách trước rồi mới sang */
  const sangMau = (h) => { if (gui1) return; if (doc() === goc) { mo(h); return; } den = h; f.requestSubmit(); };
  q('them-mau').addEventListener('click', () => {
    if (gui1) return; const m = mauMoi(hang, dang); const lo = docLo().filter((l) => l.sl || l.han);
    if (dang.id && !dang.chung && (lo.length || anhMoi)) { m.thay = dang.id; mo(m, { anh: anhMoi, lo: lo.map((l) => ({ ...l, mau: '' })) }); } else sangMau(m); // số và ảnh vừa ghi là của màu đang thêm
  });
  const dong = () => { if (gui1) return; if (doc() !== goc && boQua !== 'dong') { boQua = 'dong'; loi('Chưa lưu. Bấm × lần nữa để bỏ phần vừa ghi.'); return; } to.close(); };
  to.addEventListener('cancel', (e) => { e.preventDefault(); dong(); }); q('dong').addEventListener('click', dong); to.addEventListener('click', (e) => { if (e.target === to) { e.stopPropagation(); dong(); } }); addEventListener('beforeunload', (e) => { if (to.open && doc() !== goc) e.preventDefault(); });
  f.addEventListener('input', () => { boQua = ''; loi(''); tinh(); }); oTen.addEventListener('input', giong); nutThem(q, themLo, soLo); q('dvt').addEventListener('input', () => { $$('em', q('lo')).forEach((x) => { x.textContent = q('dvt').value; }); });
  q('bo').addEventListener('click', () => { if (gui1) return; gio.ds = gio.ds.filter((d) => d.id !== dang.id); giu(); to.close(); ve(); });
  ds.addEventListener('click', (e) => { const b = e.target.closest('[data-mon]'); if (b && !ban) mo(mon(Number(b.dataset.mon))); });
  $$('[data-mon-moi]').forEach((b) => b.addEventListener('click', () => { if (!ban) mo({ id: 0, ten: oTim.value.trim() && !TimHang.tao(hien())(oTim.value.trim()).khop.length ? oTim.value.trim() : '', mon: true, dvt: '' }); }));

  const nhanAnh = async (t) => {
    if (!t || !to.open || gui1 || dang.khoaAnh) return; const n = ++lanAnh;
    try { const a = await thuNho(t); if (n !== lanAnh) return; anhMoi = a; xemAnh(a); loi(''); } catch (_) { loi('Không đọc được ảnh này. Chụp lại hoặc chọn ảnh khác.'); }
  };
  q('hinh').addEventListener('change', (e) => { nhanAnh(e.target.files[0]).finally(() => { e.target.value = ''; }); });
  document.addEventListener('paste', (e) => { const t = to.open && [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (t) { e.preventDefault(); nhanAnh(t); } });

  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (gui1) return; document.activeElement?.blur?.(); const ten = tenGon(); if (!ten) { loi('Ghi tên hàng.'); oTen.focus(); return; }
    const toi = den; den = null; const mauGo = hoaDau(q('mau').value); if (dang.goc && !mauGo) { loi('Ghi tên màu.'); q('mau').focus(); return; }
    const lo = docLo().filter((l) => l.sl || l.han).map((l) => ({ sl: l.sl.replace(/[.,\s]/g, ''), han: docNgay(l.han), mau: l.mau })); if (!lo.length || lo.some((l) => l.sl === '')) { loi('Ghi số lượng vừa về.'); return; }
    if (lo.some((l) => l.han === null)) { loi('Hạn sử dụng chưa đúng. Gõ 30/06/2027, hoặc 06/2027 nếu chỉ có tháng.'); return; } if (lo.some((l) => !/^\d{1,6}$/.test(l.sl) || Number(l.sl) < 1 || Number(l.sl) > 100000)) { loi('Số lượng chỉ ghi số, từ 1 trở lên.'); return; }
    const cu = new Set(gio.phieu ? cho.find((p) => p.phieu === gio.phieu)?.dong.filter((d) => d.id === dang.id).map((d) => d.han) : []); if (lo.some((l) => l.han && l.han < du.nay && !cu.has(l.han))) { loi('Hạn sử dụng này đã qua rồi. Xem lại ngày trên vỏ.'); return; }
    if (new Set(lo.map((l) => `${l.han}|${l.mau.toLowerCase()}`)).size !== lo.length) { loi(lo.some((l) => l.mau) ? 'Hai dòng cùng màu, cùng hạn, gộp lại thành một.' : 'Hai dòng cùng một hạn sử dụng, gộp lại thành một.'); return; } if (lo.length > 1 && lo.some((l) => !l.han) && lo.some((l) => l.han || !l.mau)) { loi('Có nhiều hạn thì ghi hạn cho từng dòng.'); return; }
    if (du.hanNhap && !lo[0].han && (dang.coHan || dang.han?.some((x) => x.han)) && boQua !== 'han') { boQua = 'han'; loi(`Chưa ghi hạn sử dụng. Món không có hạn thì bấm ${q('luu').textContent} lần nữa.`); return; }
    let h = dang; const body = { ...(h.id ? {} : h.goc ? { mau: mauGo, cho: '1' } : { ten, dvt: q('dvt').value, nhom: q('nhom').value, ...(mauGo && { mau: mauGo, cho: '1' }) }), ...(anhMoi ? { anh: anhMoi } : {}) };
    if (Object.keys(body).length) { // món mới và ảnh lưu ngay, để tắt trang cũng không mất
      gui1 = true; q('luu').disabled = true; loi('');
      try { const r = await gui(csrf, `/kiem-hang/mon${h.goc ? `/${h.goc}/mau` : h.id ? `/${h.id}` : ''}`, body, q('luu').textContent); if (r.mon) { const thay = h.thay; h = { ...(h.id ? h : {}), ...r.mon }; if (thay) gio.ds = gio.ds.filter((d) => d.id !== thay); const moi = r.hang || [h]; hang = hang.filter((y) => !moi.some((m) => m.id === y.id) && (!r.hang || gio.ds.some((d) => d.id === y.id))).concat(moi).sort((a, b) => a.ten.localeCompare(b.ten, 'vi')); } } catch (y) { loi(y.message); return; } finally { gui1 = false; q('luu').disabled = false; }
    }
    const x = { id: h.id, lo: lo.map((l) => ({ sl: Number(l.sl), han: l.han, mau: l.mau })) }; const i = gio.ds.findIndex((d) => d.id === h.id); if (i < 0) gio.ds.unshift(x); else gio.ds[i] = x; giu(); loiTrang(''); oTim.value = ''; ve(); const s = toi && (hang.find((y) => y.id === toi.id) || (toi.goc && toi)); if (s) mo(s); else to.close();
  });

  /* Máy khác vừa thêm món, hoặc chủ cửa hàng vừa điền giá xong thì trang tự đổi theo */
  const capNhat = async () => { if (document.hidden || ban || to.open) return; try { const r = await fetch('/hang-moi-ve/ds'); if (!r.ok || r.redirected) return; const m = await r.json(); if (ban || to.open || JSON.stringify([m.hang, m.cho]) === JSON.stringify([hang, cho])) return; ({ hang, cho } = m); loc(); ve(); } catch (_) { /* mất mạng: lần sau xem lại */ } };
  setInterval(capNhat, 20000); document.addEventListener('visibilitychange', capNhat); loc(); ve();
})();
