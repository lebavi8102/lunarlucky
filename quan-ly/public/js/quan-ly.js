(() => {
  const fmt = new Intl.NumberFormat('en-US');
  const so = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0;
  const tien = (n) => fmt.format(n);
  const bo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, props = {}, ...con) => { const e = Object.assign(document.createElement(tag), props); e.append(...con); return e; };
  const du = $('#du-lieu') ? JSON.parse($('#du-lieu').textContent) : null;

  /** Hỏi lại trước khi làm việc khó quay lại. "Câu hỏi? Giải thích thêm." Trả về true nếu đồng ý. */
  const hoiLai = (cau, nut = 'Đồng ý') => new Promise((xong) => {
    const i = cau.indexOf('?') + 1; const con = cau.slice(i).trim(); const nguy = /^(Xóa|Hủy|Ngắt|Tắt|Bỏ)/.test(nut);
    const khong = el('button', { type: 'button', className: 'nut xam', textContent: 'Không' }); const co = el('button', { type: 'button', className: `nut${nguy ? ' do' : ''}`, textContent: nut });
    const h = el('dialog', { className: 'hoi-lai' }, el('b', { textContent: cau.slice(0, i) }), ...(con ? [el('p', { textContent: con })] : []), el('div', {}, khong, co));
    khong.addEventListener('click', () => h.close()); co.addEventListener('click', () => h.close('co')); h.addEventListener('close', () => { h.remove(); xong(h.returnValue === 'co'); });
    document.body.append(h); h.showModal(); if (!nguy) co.focus();
  });
  // Bàn phím điện thoại mở lên thì hộp nhập nằm ngay trên bàn phím, nút Lưu không bị che
  const khungNhin = window.visualViewport;
  if (khungNhin && matchMedia('(max-width: 900px)').matches) {
    const dat = () => { const cao = khungNhin.scale > 1.05 ? 0 : innerHeight - khungNhin.height - khungNhin.offsetTop; document.documentElement.style.setProperty('--ban-phim', `${cao > 90 ? Math.round(cao) : 0}px`); };
    khungNhin.addEventListener('resize', dat); khungNhin.addEventListener('scroll', dat);
  }
  // Điện thoại không có phím F3, F4
  if (matchMedia('(max-width: 900px)').matches) document.querySelectorAll('input[placeholder*="(F"]').forEach((i) => { i.placeholder = i.placeholder.replace(/ \(F\d\)/, ''); });
  // Nút quay lại ở đầu trang: vừa từ trang khác sang thì lùi về đúng chỗ đang xem, không thì lên trang cha
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lui]'); if (!a || e.ctrlKey || e.metaKey || history.length < 2) return; let tu; try { tu = new URL(document.referrer); } catch (_) { return; }
    if (tu.origin !== location.origin || tu.pathname === location.pathname || /\/(tao|moi|sua|gia|cong-thuc)$|^\/(ban-hang|tao-set|dang-nhap)/.test(tu.pathname)) return; e.preventDefault(); history.back();
  });

  // Ô tiền: gõ tới đâu chấm hàng nghìn tới đó
  document.addEventListener('input', (e) => { if (e.target.matches('[data-tien-o]')) { const v = e.target.value.replace(/\D/g, ''); e.target.value = v ? fmt.format(Number(v)) : ''; } }, true);
  // Mã QR đi theo ô Số tiền trong cùng hộp Thu tiền
  let choQr; document.addEventListener('input', (e) => {
    const h = e.target.matches('[name=amount]') && e.target.form?.querySelector('img[data-qr]'); if (!h) return; clearTimeout(choQr);
    choQr = setTimeout(() => { const n = so(e.target.value); if (n > 0 && n <= Number(h.dataset.max)) h.src = `${h.dataset.qr}?tien=${n}`; }, 350);
  });
  document.addEventListener('change', (e) => { if (!e.target.matches('[data-chon-ai]')) return; const m = $('[data-moi]', e.target.form); m.hidden = e.target.value !== 'moi'; const i = $('input', m); i.required = !m.hidden; if (!m.hidden) i.focus(); });
  document.addEventListener('change', (e) => { if (e.target.name !== 'vai') return; const o = $('[data-xem-von]', e.target.form); if (o) o.hidden = e.target.value === 'nvkho'; }); // nhân viên kho không có phần xem giá vốn
  document.querySelectorAll('form[data-mot-lan]').forEach((f) => f.addEventListener('submit', (e) => { if (e.defaultPrevented) return; const b = $('[type=submit]:not([hidden])', f); b.disabled = true; if (f.dataset.dang) b.textContent = f.dataset.dang; }));
  // Điện thoại: nút tìm, nút thao tác khác ở đầu trang; nút mắt ẩn số tiền
  document.querySelectorAll('[data-bat]').forEach((b) => b.addEventListener('click', () => { const t = b.closest('.trang'); const mo = t.classList.toggle(b.dataset.bat); b.setAttribute('aria-expanded', mo); if (mo && b.dataset.bat === 'mo-tim') $('.o-tim input', t).focus(); }));
  document.querySelectorAll('[data-huy-tim]').forEach((b) => b.addEventListener('click', () => {
    const t = b.closest('.trang'); const u = new URL(location.href); if (u.searchParams.has('q')) { u.searchParams.delete('q'); location.replace(u); return; }
    const i = $('.o-tim input', t); if (i.value) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } t.classList.remove('mo-tim'); const n = $('[data-bat=mo-tim]', t); n.setAttribute('aria-expanded', false); n.focus();
  }));
  // Bộ lọc trên điện thoại: đưa cột lọc của máy tính vào một trang riêng, đóng lại thì trả về chỗ cũ
  document.querySelectorAll('[data-mo-loc]').forEach((b) => b.addEventListener('click', () => {
    const l = $('.loc', b.closest('.trang')); const f = $('#loc'); if (!l || !f || $('dialog.bo-loc')) return; const cho = document.createComment('loc'); l.before(cho);
    const nut = (c, t, lam) => { const n = el('button', { type: 'button', className: c, textContent: t }); n.addEventListener('click', lam); return n; }; const d = el('dialog', { className: 'bo-loc', ariaLabel: 'Bộ lọc', tabIndex: -1, autofocus: true });
    const lui = nut('dt-nut', '', () => d.close()); lui.setAttribute('aria-label', 'Quay lại'); lui.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-lui"/></svg>';
    // Ô xổ xuống thành từng dòng có dấu chọn như app Kiot
    const dong = [...l.querySelectorAll('select')].map((s, i) => { const o = el('div', { className: 'chon-dong' }, ...[...s.options].map((x) => { const r = el('input', { type: 'radio', name: `dong-${i}`, checked: x.selected }); r.addEventListener('change', () => { s.value = x.value; }); return el('label', { className: 'chon' }, r, x.textContent); })); s.hidden = true; s.after(o); return [s, o]; }); const noi = [...l.querySelectorAll('.o-noi')]; noi.forEach((x) => { x.hidden = false; x.removeAttribute('style'); });
    d.append(el('header', {}, lui, el('b', { textContent: 'Bộ lọc' })), l, el('footer', {}, nut('nut vien', 'Đặt lại', () => { location.href = location.pathname; }), nut('nut', 'Áp dụng', () => f.submit())));
    d.addEventListener('close', () => { dong.forEach(([s, o]) => { o.remove(); s.hidden = false; }); noi.forEach((x) => { x.hidden = true; }); f.reset(); cho.replaceWith(l); d.remove(); }); document.body.append(d); d.showModal(); d.focus();
  }));
  // Nút ba chấm ở trang danh sách: gom các nút của trang thành bảng chọn trượt từ dưới lên, trừ việc đã có ở dấu +
  const cham = $('[data-them-viec]'); if (cham) {
    const cong = $('.dt-cong'); const ds = [...document.querySelectorAll('.ds-trang > .thanh > div:last-child > :is(a, button)')].filter((x) => !x.matches('.an-dt') && !(cong && (x.dataset.mo ? x.dataset.mo === cong.dataset.mo : x.href === cong.href))); cham.hidden = !ds.length;
    cham.addEventListener('click', () => {
      const d = el('dialog', { className: 'tam', tabIndex: -1, autofocus: true }, el('div', {}, el('h2', { textContent: 'Thao tác khác' }), ...ds.map((x) => { const c = x.cloneNode(true); c.className = ''; c.textContent = c.textContent.replace(/^\+ /, ''); c.addEventListener('click', () => d.close()); return c; })));
      d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); d.focus();
    });
  }
  const mat = $('[data-an-tien]'); if (mat) { const ve = (an) => { mat.closest('.dt-kq').classList.toggle('an-so', an); mat.setAttribute('aria-pressed', an); }; ve(localStorage.getItem('an-tien') !== '0'); mat.addEventListener('click', () => { const an = !mat.closest('.dt-kq').classList.contains('an-so'); localStorage.setItem('an-tien', an ? '1' : '0'); ve(an); }); }
  // Hộp nhập (phiếu thu, phiếu chi, nhà cung cấp) và câu hỏi trước khi xóa/hủy; nghe ở document để dùng được cả trong dòng mở ra
  document.addEventListener('click', (e) => {
    const dc = e.target.closest('[data-doi-chi]');
    if (dc) {
      const h = $('#doi-chi'); const f = $('form', h); const v = dc.dataset; f.action = `${f.dataset.goc}${v.doiChi}/nguoi-chi`;
      for (const k of ['ma', 'tt', 'note']) $(`[data-${k}]`, f).textContent = v[k];
      const co = (s, x) => [...s.options].some((o) => o.value === x); f.elements.ai.value = co(f.elements.ai, v.ai) ? v.ai : ''; f.elements.moi.value = '';
      const n = f.elements.nhom; n.querySelector('[data-cu]')?.remove(); if (!co(n, v.nhom)) { const o = new Option(`Giữ nguyên: ${v.nhom.split('|').at(-1)}`, v.nhom); o.dataset.cu = ''; n.prepend(o); } n.value = v.nhom;
      f.elements.ai.dispatchEvent(new Event('change', { bubbles: true })); h.showModal();
    }
    const viec = e.target.closest('[data-mo-viec]'); if (viec) { // các việc ít dùng: điện thoại là bảng trượt lên, máy tính là bảng thả dưới nút
      const b = viec.parentElement.querySelector('dialog.viec-phu'); b.showModal(); if (matchMedia('(max-width: 900px)').matches) { b.tabIndex = -1; b.focus(); } const r = viec.getBoundingClientRect(); b.style.setProperty('--phai', `${Math.max(12, document.documentElement.clientWidth - r.right)}px`); b.style.setProperty('--tren', `${Math.max(12, Math.min(r.bottom + 6, innerHeight - b.offsetHeight - 12))}px`);
    }
    const phu = e.target.closest('dialog:is(.viec-phu, .tam)[open]'); if (phu && e.target.closest('a, button:not([type=submit])')) phu.close();
    const xem = e.target.closest('[data-xem]'); if (xem) { const t = document.getElementById(xem.getAttribute('aria-controls')); t.hidden = !t.hidden; xem.setAttribute('aria-expanded', !t.hidden); xem.dataset.xem ||= xem.textContent; xem.textContent = t.hidden ? xem.dataset.xem : 'Thu gọn'; }
    const mo = e.target.closest('[data-mo]'); if (mo) { const h = document.getElementById(mo.dataset.mo); h?.showModal(); if (h?.matches('.tam')) h.focus(); }
    const gui = e.target.closest('[data-gui-hd]'); if (gui && !gui.disabled) { gui.disabled = true; gui.setAttribute('aria-busy', 'true'); import(gui.dataset.js).then((m) => m.default(gui.dataset.guiHd, baoNoi)).catch(() => baoNoi('Chưa tạo được ảnh, kiểm tra mạng rồi bấm lại.')).finally(() => { gui.disabled = false; gui.removeAttribute('aria-busy'); }); }
    if (e.target.closest('[data-dong-hop]') || e.target.matches('dialog:not(.hop-hang)')) e.target.closest('dialog')?.close();
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!f.dataset.hoi) return; const b = e.submitter || $('[type=submit]', f);
    if (f.dataset.dongY) { delete f.dataset.dongY; setTimeout(() => { b.disabled = true; }); return; }
    e.preventDefault(); f.closest('dialog.viec-phu[open]')?.close(); if (!await hoiLai(f.dataset.hoi, b.textContent.trim() || b.getAttribute('aria-label'))) return;
    f.dataset.dongY = '1'; f.requestSubmit(b);
  });
  if (/^#p\d+$/.test(location.hash)) $(`[data-p="${location.hash.slice(2)}"]`)?.scrollIntoView({ block: 'center' }); // vừa sửa một dòng Sổ quỹ thì về đúng dòng đó
  // Mở sẵn hộp nhập khi vào từ nút ở trang đầu, VD /so-quy?mo=phieu-chi
  const moSan = document.getElementById(new URLSearchParams(location.search).get('mo') || ''); if (moSan?.matches('dialog')) moSan.showModal();
  $('dialog[data-mo-san]')?.showModal(); // vừa gửi bị báo lỗi thì mở lại đúng hộp đó
  // Số ở thanh đáy trên điện thoại chép theo số đang tính trong trang; mục gập lại thì máy tính mở sẵn
  document.querySelectorAll('[data-nhu]').forEach((b) => { const g = document.querySelector(b.dataset.nhu); if (!g) return; const chep = () => { b.textContent = g.textContent; }; chep(); new MutationObserver(chep).observe(g, { childList: true, characterData: true, subtree: true }); });
  if (matchMedia('(min-width: 901px)').matches) document.querySelectorAll('details[data-mo-rong]').forEach((d) => { d.open = true; });
  // Hỏi số liệu: trả lời hiện nối tiếp dưới câu trước, không tải lại trang
  const luuChat = () => { const k = $('[data-khung-chat]'); const ds = k && [...k.querySelectorAll('.luot')].slice(-10); try { if (k) sessionStorage.setItem('hoi', JSON.stringify({ u: k.dataset.khungChat, h: ds.map((x) => x.outerHTML).join('') })); } catch (_) { /* máy không cho lưu */ } };
  const thaiTl = (x) => { const k = $('[data-khung-chat]'); if (k) k.dataset.tt = x; };
  const goChu = async (ds) => {
    const p = ds[0]?.closest('.khung-chat') && $('.dap', ds[0]); if (!p || matchMedia('(prefers-reduced-motion: reduce)').matches) { thaiTl(''); return; }
    thaiTl('noi'); const chu = p.textContent; p.style.minHeight = `${p.offsetHeight}px`; p.setAttribute('aria-label', chu); p.classList.add('go-chu'); p.textContent = '';
    for (const t of chu.split(/(?<= )/)) { p.textContent += t; await new Promise((x) => setTimeout(x, Math.min(55, 1600 / chu.length * 5))); }
    p.textContent = chu; p.classList.remove('go-chu'); p.removeAttribute('style'); p.removeAttribute('aria-label'); thaiTl('');
  };
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!f.matches('form[data-hoi-ai]')) return;
    e.preventDefault(); const box = $('[data-chuoi]', f.closest('.khung-chat, .hoi')); if (box.dataset.cho) return;
    const body = new URLSearchParams(new FormData(f)); const nut = e.submitter; if (nut?.name) body.set(nut.name, nut.value);
    const cho = el('article', { className: 'luot' }, el('p', { className: 'cau-hoi', textContent: nut?.name ? nut.textContent : f.elements.cau.value }), el('p', { className: 'mo', textContent: 'Đang tra…' }));
    thaiTl('nghi'); box.dataset.cho = '1'; box.append(cho); cho.scrollIntoView({ block: 'center' });
    try {
      const r = await fetch(f.action, { method: 'POST', body }); const ds = new DOMParser().parseFromString(await r.text(), 'text/html').querySelectorAll('.luot');
      if (!ds.length) { location.href = '/hoi'; return; } // hết phiên đăng nhập
      if (cho.isConnected) { cho.replaceWith(...ds); ds[0].scrollIntoView({ block: 'start' }); luuChat(); goChu(ds); } else thaiTl(''); if (f.elements.cau) f.elements.cau.value = '';
    } catch (_) { cho.lastChild.replaceWith(el('div', { className: 'flash error', textContent: 'Mất mạng, thử lại.' })); thaiTl(''); }
    delete box.dataset.cho;
  });
  // Nút trợ lý nổi: mở khung chat ngay trên trang đang xem; sang trang khác vẫn giữ câu cũ, đăng xuất thì xóa
  if ($('[name=dang_nhap][autocomplete=username]')) try { sessionStorage.removeItem('hoi'); } catch (_) { /* bỏ qua */ }
  const chat = $('[data-khung-chat]');
  if (chat) {
    const nutMo = $('[data-tro-ly]'); let tuNut = null; document.querySelectorAll('[data-mo-tro-ly]').forEach((n) => n.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); tuNut = n; nutMo.click(); })); const than = $('[data-chat-than]', chat); let dang = false;
    const cu = () => { try { const x = JSON.parse(sessionStorage.getItem('hoi')); return x?.u === chat.dataset.khungChat ? x.h : ''; } catch (_) { return ''; } };
    const nap = async (moi) => {
      if (dang) return; dang = true; if (moi) try { sessionStorage.removeItem('hoi'); } catch (_) { /* bỏ qua */ }
      const h = cu(); than.replaceChildren(el('p', { className: 'trong', textContent: 'Đang mở…' })); $('.hoi-o', chat)?.remove();
      try {
        const r = await fetch(nutMo.href + (h ? '?khung=tiep' : '')); const t = $('.hoi', new DOMParser().parseFromString(await r.text(), 'text/html')); if (!t) { location.href = '/hoi'; return; }
        $('h1', t).remove(); const o = $('.hoi-o', t); if (o) chat.append(o); const g = new Date().getHours(); const chao = el('div', { className: 'dt chao-tl' }, $('.hinh', chat).cloneNode(true), el('p', {}, `Chào buổi ${g < 11 ? 'sáng' : g < 14 ? 'trưa' : g < 18 ? 'chiều' : 'tối'},`, el('b', { textContent: chat.dataset.ten })), el('small', { textContent: 'Anh chị cần xem số liệu gì?' })); than.replaceChildren(chao, ...t.children); if (h) $('[data-chuoi]', than).innerHTML = h;
        than.scrollTop = h ? than.scrollHeight : 0; if (matchMedia('(min-width: 901px)').matches) o?.elements.cau.focus();
      } catch (_) { than.replaceChildren(el('div', { className: 'flash error', textContent: 'Mất mạng, đóng rồi mở lại.' })); }
      dang = false;
    };
    const dong = () => { chat.hidden = true; nutMo.hidden = false; (tuNut || nutMo).focus(); };
    nutMo.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); chat.hidden = false; nutMo.hidden = true; if ($('[data-chuoi]', than)) $('.hoi-o', chat)?.elements.cau.focus(); else nap(); });
    $('[data-chat-dong]', chat).addEventListener('click', dong); $('[data-chat-moi]', chat).addEventListener('click', () => nap(true));
    chat.addEventListener('keydown', (e) => { if (e.key === 'Escape') dong(); });
  }
  // Đổi bộ lọc là lọc luôn
  document.querySelectorAll('form[data-tu-gui]').forEach((f) => [...f.elements].forEach((e) => e.type !== 'search' && e.addEventListener('change', () => { if (!e.closest('.bo-loc, [data-cho]')) f.submit(); })));
  // Nút × xóa chữ trong ô tìm hàng
  document.querySelectorAll('[data-tim], [data-tim-hang]').forEach((o) => { o.setAttribute('enterkeyhint', 'search'); const x = el('button', { type: 'button', className: 'tim-xoa', textContent: '×', ariaLabel: 'Xóa chữ đang tìm' }); x.addEventListener('mousedown', (e) => e.preventDefault()); x.addEventListener('click', () => { o.value = ''; o.dispatchEvent(new Event('input', { bubbles: true })); o.focus(); }); o.after(x); });
  // Trang Hàng hóa: gõ tới đâu lọc tới đó, hàng gần giống xếp dưới
  const duTim = $('#du-tim');
  if (duTim) {
    const g = JSON.parse(duTim.textContent); const o = $('[data-tim-hang]'); const lay = ([, ten, ma, nhom]) => ({ ten, ma, nhom }); const tim = TimHang.tao(g.ds, lay); const timKhac = TimHang.tao(g.khac, lay); let hen;
    const noi = [$('.dt-hang'), $('[data-canh] tbody')].map((hop) => ({ hop, dong: new Map([...hop.querySelectorAll('[data-h]')].map((e) => [Number(e.dataset.h), e])), gan: $('[data-gan]', hop) }));
    const dat = (s, n) => document.querySelectorAll(s).forEach((e) => { e.textContent = fmt.format(n); });
    const loc = () => {
      const q = o.value.trim(); const r = q ? tim(q) : { khop: g.ds, gan: [] }; const hien = [...r.khop, ...r.gan]; const co = new Set(hien);
      document.querySelectorAll('[data-canh] .dong-ct').forEach((e) => e.remove()); document.querySelectorAll('[data-canh] .mo-ra').forEach((e) => e.classList.remove('mo-ra'));
      for (const { hop, dong, gan } of noi) { gan.hidden = !r.gan.length; for (const x of g.ds) dong.get(x[0]).hidden = !co.has(x); hop.append(...r.khop.map((x) => dong.get(x[0])), gan, ...r.gan.map((x) => dong.get(x[0]))); }
      const cong = (i) => r.khop.reduce((t, x) => t + x[i], 0); dat('[data-so-hang]', r.khop.length); dat('[data-tong-ton]', cong(4)); dat('[data-tong-giu]', cong(5));
      $('[data-canh]').dispatchEvent(new CustomEvent('doi-dong', { detail: { n: r.khop.length, ma: cong(6) } }));
      $('[data-trong-hang]').hidden = !!hien.length; const n = q ? timKhac(q).khop.length : 0; const k = $('[data-ben-kia]'); k.hidden = !n; $('b', k).textContent = fmt.format(n);
      clearTimeout(hen); hen = setTimeout(() => { // đổi sắp xếp, xuất file, quay lại trang vẫn giữ chữ đang tìm
        const dan = (u) => { const x = new URL(u, location.href); if (q) x.searchParams.set('q', q); else x.searchParams.delete('q'); return x.pathname + x.search; };
        history.replaceState(null, '', dan(location.href)); document.querySelectorAll('.trang a[href*="/hang-hoa?"]').forEach((a) => { a.href = dan(a.href); });
      }, 400);
    };
    o.addEventListener('input', loc); o.form.addEventListener('submit', (e) => { e.preventDefault(); o.blur(); }); // phím Tìm: chỉ cất bàn phím
  }
  // Bấm 1 dòng → mở chi tiết ngay dưới dòng đó; lỗi mạng hoặc Ctrl+bấm thì mở trang riêng
  document.querySelectorAll('table[data-xo]').forEach((t) => t.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-href]');
    if (!tr || e.ctrlKey || e.metaKey || e.target.closest('.ct, [data-doi-chi], [data-chon-o]')) return;
    e.preventDefault();
    const dangMo = tr.classList.contains('mo-ra');
    t.querySelectorAll('.mo-ra').forEach((x) => { x.classList.remove('mo-ra'); if (x.nextElementSibling?.matches('.dong-ct')) x.nextElementSibling.remove(); });
    if (dangMo) return;
    tr.classList.add('mo-ra');
    try {
      const r = await fetch(tr.dataset.href); const ct = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('[data-chi-tiet]');
      if (!r.ok || !ct) throw new Error('không có chi tiết');
      if (!tr.classList.contains('mo-ra')) return;
      const td = el('td', { className: 'ct', colSpan: tr.cells.length }, ct); tr.after(el('tr', { className: 'dong-ct' }, td));
      ganForm(td); td.dispatchEvent(new CustomEvent('mo-chi-tiet', { bubbles: true }));
      td.querySelectorAll('form[data-mot-lan]:not([data-form-hang])').forEach((f) => f.addEventListener('submit', () => { $('[type=submit]', f).disabled = true; }));
    } catch (_) { location.href = tr.dataset.href; }
  }));
  // Chi tiết hàng: bấm thẻ Thông tin, Thẻ kho… để đổi phần đang xem
  document.addEventListener('click', (e) => {
    const n = e.target.closest?.('[data-the]'); if (!n) return; const goc = n.closest('[data-mo-the]'); goc.dataset.moThe = n.dataset.the;
    goc.querySelectorAll('[data-the]').forEach((x) => x.setAttribute('aria-selected', x === n));
  });
  /** Gắn mã tự điền, ảnh, màu, hàng thành phần cho các ô nhập hàng trong goc (cả trang, dòng vừa mở ra, hộp vừa tải về). */
  const nhanAnh = [];
  function ganForm(goc) {
    // Món mới: mã tự điền theo tên. Gõ tay vào ô mã thì giữ mã đó, xóa trống thì tự điền lại
    const oMa = $('[data-ma-tu]', goc);
    if (oMa) {
      const f = oMa.form.elements; let hen; let lan = 0; if (!oMa.value) f.ma_tu.value = '1';
      const dien = async () => {
        const ten = f.name.value.trim(); const n = ++lan; if (!ten) { oMa.value = ''; return; }
        try { const r = await fetch(`/hang-hoa/ma-goi-y?ten=${encodeURIComponent(ten)}`); const { ma } = await r.json(); if (n === lan && f.ma_tu.value) oMa.value = ma || ''; } catch (_) { /* mất mạng: máy chủ tự đặt mã lúc lưu */ }
      };
      f.name.addEventListener('input', () => { if (!f.ma_tu.value) return; clearTimeout(hen); hen = setTimeout(dien, 250); });
      oMa.addEventListener('input', () => { f.ma_tu.value = oMa.value.trim() ? '' : '1'; });
      oMa.addEventListener('blur', () => { if (f.ma_tu.value) dien(); }); if (f.name.value.trim() && !oMa.value) dien();
    }
    // Ảnh mẫu hàng: chọn file hoặc dán, thu nhỏ ngay trên máy rồi mới gửi
    const oAnh = $('[data-anh]', goc);
    if (oAnh) {
      const o = oAnh.form; const xem = $('[data-xem-anh]', o); const loiAnh = $('[data-loi-anh]', o); const noi = (x) => { loiAnh.textContent = x; loiAnh.hidden = !x; };
      const nhan = async (t) => {
        const b = await createImageBitmap(t); const k = Math.min(1, 640 / Math.max(b.width, b.height)); const c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) });
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
        const u = c.toDataURL('image/jpeg', 0.85); o.elements.anh.value = u; o.elements.bo_anh.value = ''; xem.src = u; xem.hidden = false;
      };
      if (o.classList.contains('fh')) $('.o-anh', o).addEventListener('click', (e) => { if (!e.target.closest('button') && mayTinh()) oAnh.click(); });
      // Dấu ×: bỏ ảnh đang hiện; ảnh đã lưu chỉ mất khi bấm Lưu
      $('[data-bo-anh]', o).addEventListener('click', () => { o.elements.anh.value = ''; o.elements.bo_anh.value = '1'; if (o.elements.chep_anh) o.elements.chep_anh.value = ''; oAnh.value = ''; xem.hidden = true; xem.removeAttribute('src'); noi(''); oAnh.focus(); });
      const dan = async (t) => { try { await nhan(t); oAnh.value = ''; noi(''); } catch (_) { noi('Không đọc được ảnh vừa dán. Thử chép lại ảnh.'); } };
      oAnh.addEventListener('change', async () => {
        const t = oAnh.files[0]; if (!t) return;
        try { await nhan(t); noi(''); } catch (_) { oAnh.value = ''; noi('Không đọc được ảnh này. Chọn ảnh JPG hoặc PNG.'); }
      });
      nhanAnh.push({ o, dan }); const nutDan = $('[data-dan-anh]', o);
      if (!navigator.clipboard?.read) nutDan.hidden = true;
      nutDan.addEventListener('click', async () => {
        let muc; try { muc = await navigator.clipboard.read(); } catch (e) { noi(matchMedia('(pointer: coarse)').matches ? 'Điện thoại chưa cho dán. Bấm lại và chọn Dán, hoặc dùng Chọn tệp.' : 'Trình duyệt chưa cho dán bằng nút. Bấm Ctrl+V là được.'); return; }
        const m = muc.find((x) => x.types.some((k) => k.startsWith('image/'))); if (!m) { noi('Chưa có ảnh nào được chép. Chép ảnh rồi dán lại.'); return; }
        dan(await m.getType(m.types.find((k) => k.startsWith('image/'))));
      });
    }
    ganMau(goc); ganThanhPhan(goc);
  }
  // Ctrl+V ở bất cứ đâu trên trang; đang gõ trong ô mà thứ chép có chữ thì để dán chữ như thường
  document.addEventListener('paste', (e) => {
    const hop = [...document.querySelectorAll('dialog[open]')].at(-1); const x = nhanAnh.filter((y) => y.o.isConnected && (hop ? hop.contains(y.o) : !y.o.closest('dialog'))).at(-1); if (!x) return;
    const d = e.clipboardData; const t = d && [...d.files].find((y) => y.type.startsWith('image/')); if (!t) return;
    if (e.target.closest?.('input:not([type=file]), textarea') && d.getData('text/plain').trim()) return;
    e.preventDefault(); x.dan(t);
  });
  /** Màu của món: gõ màu, Enter là thêm; mỗi màu một dòng để ghi luôn số tồn, bỏ trống cũng lưu được. */
  function ganMau(goc) {
    const o = $('[data-them-chip]', goc); if (!o) return; const h = o.closest('[data-cac-mau]'); const f = o.form; const hop = $('[data-o-chip]', h); const bang = $('[data-bang-mau]', h); const than = $('tbody', bang); const ra = f.elements.mau_ds; const oTon = $('[data-o-ton]', f); const ds = new Map(); const khoa = (x) => bo(x).trim();
    const ghi = () => { ra.value = ds.size ? JSON.stringify([...ds.values()].map((x) => ({ mau: x.mau, ton: x.ton.value }))) : ''; bang.hidden = !ds.size; if (oTon) { oTon.hidden = ds.size > 0; } };
    const them = (chu, ton = '') => {
      const mau = chu.replace(/\s+/g, ' ').trim(); if (!mau) return; const k = khoa(mau); if (ds.has(k) || [...hop.querySelectorAll('[data-co]')].some((x) => khoa(x.dataset.co) === k)) return;
      const ten = mau[0].toUpperCase() + mau.slice(1).toLowerCase(); const so1 = el('input', { inputMode: 'numeric', placeholder: '0', value: ton || '', ariaLabel: `Tồn kho màu ${ten}` }); so1.dataset.tienO = ''; const xoa = () => { ds.delete(k); chip.remove(); tr.remove(); ghi(); };
      const nutX = () => { const b = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ màu ${ten}` }); b.addEventListener('click', xoa); return b; };
      const chip = el('span', { className: 'chip-mau' }, ten, nutX()); const tr = el('tr', {}, el('td', { textContent: ten }), el('td', { className: 'r' }, so1), el('td', {}, nutX())); o.before(chip); than.append(tr); ds.set(k, { mau: ten, ton: so1 }); ghi();
    };
    const nhan = () => { o.value.split(/[,;/+]/).forEach((x) => them(x)); o.value = ''; }; o.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); nhan(); } }); $('[data-nut-chip]', h).addEventListener('click', () => { nhan(); o.focus(); });
    f.addEventListener('submit', () => { nhan(); ghi(); }, true); than.addEventListener('input', ghi); try { JSON.parse(ra.value || '[]').forEach((x) => them(x.mau, x.ton || '')); } catch (_) { /* không có màu nào đang ghi dở */ } ghi();
  }
  /** Hàng thành phần của hộp quà: tìm món, ghi số lượng một hộp, tổng giá vốn tự cộng. */
  function ganThanhPhan(goc) {
    const h = $('[data-ct]', goc); if (!h) return; const d = JSON.parse($('[data-du-ct]', h).textContent); const than = $('[data-dong-ct]', h); const o = $('[data-tim-ct]', h); const f = o.form; const dong = new Map(); const coGia = !!$('[data-von-ct]', h);
    const tinh = () => {
      let t = so(f.elements.cong?.value); let thieu = false; let i = 0; for (const x of dong.values()) { x.stt.textContent = ++i; const n = so(x.sl.value); if (x.m.gia == null) thieu = true; if (coGia) x.tt.textContent = x.m.gia == null ? '--' : tien(n * x.m.gia); t += n * (x.m.gia || 0); }
      if (coGia) $('[data-von-ct]', h).textContent = thieu ? 'thiếu giá nhập' : tien(t); $('[data-trong-ct]', h).hidden = dong.size > 0; const tay = $('[data-von-tay]', f); if (tay) tay.hidden = dong.size > 0; f.elements.ct.value = JSON.stringify([...dong].map(([id, x]) => ({ id, sl: x.sl.value })));
    };
    const them = (m, n) => {
      const co = dong.get(m.id); if (co) { co.sl.focus(); co.sl.select(); return; } const sl = el('input', { inputMode: 'numeric', value: n || 1, ariaLabel: `Số lượng ${m.ten} trong 1 hộp` }); const stt = el('td', { className: 'stt' }); const tt = el('td', { className: 'r' }); const xoa = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ ${m.ten}` });
      const tr = el('tr', {}, stt, el('td', { className: 'ma', textContent: m.ma }), el('td', { className: 'ten', textContent: m.ten }), el('td', { className: 'r' }, sl), ...(coGia ? [el('td', { className: 'r gv', textContent: m.gia == null ? 'chưa có' : tien(m.gia) }), tt] : []), el('td', {}, xoa));
      than.append(tr); dong.set(m.id, { m, sl, tt, stt }); xoa.addEventListener('click', () => { dong.delete(m.id); tr.remove(); tinh(); }); if (!n) { sl.focus(); sl.select(); } tinh();
    };
    d.ds.forEach((x) => { const m = d.mon.find((y) => y.id === x.id); if (m) them(m, x.sl); }); tinh(); h.addEventListener('input', tinh);
    goiY(o, $('[data-goi-ct]', h), timHang(d.mon), (m) => dongHang(m, m.gia == null ? '' : tien(m.gia), m.dv), (m) => { o.value = ''; them(m); });
    than.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); o.focus(); } });
    f.addEventListener('submit', (e) => { const xau = [...dong.values()].find((x) => !so(x.sl.value) || so(x.sl.value) > 1000); if (xau) { e.preventDefault(); e.stopImmediatePropagation(); baoLoi(xau.sl, 'Ghi số lượng từ 1 đến 1000.'); return; } tinh(); }, true);
  }
  // Bấm Quay lại sau khi gửi: trình duyệt giữ nút đang khóa → mở lại
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

  /** Ô tìm có gợi ý: gõ, mũi tên, Enter (máy quét mã vạch gửi Enter → khớp đúng mã thì thêm luôn). */
  function goiY(input, box, tim, ve, chon) {
    let ds = []; let i = 0; const nut = () => [...box.querySelectorAll('button')];
    const vua = () => { if (box.hidden) return; const v = window.visualViewport; const duoi = v ? v.offsetTop + v.height : innerHeight; box.style.maxHeight = `${Math.max(180, Math.min(520, duoi - input.getBoundingClientRect().bottom - 12))}px`; }; // không để bàn phím che
    window.visualViewport?.addEventListener('resize', vua);
    const hien = () => {
      const r = tim(input.value.trim()); const khop = r.khop || r; const gan = r.gan || []; ds = [...khop, ...gan]; i = khop.length ? 0 : -1; box.replaceChildren(); // máy quét mã lạ: Enter không tự lấy hàng gần giống
      ds.forEach((x, k) => { if (k === khop.length) box.append(el('p', { className: 'gan-giong', textContent: 'Gần giống' })); const b = el('button', { type: 'button', className: k === i ? 'chon' : '' }, ...ve(x)); b.addEventListener('mousedown', (e) => { e.preventDefault(); lay(x); }); box.append(b); });
      if (r.khop && !ds.length && input.value.trim()) box.append(el('p', { className: 'gan-giong', textContent: 'Không có hàng nào khớp.' })); box.hidden = !box.children.length; box.scrollTop = 0; vua();
    };
    const lay = (x) => { box.hidden = true; ds = []; chon(x); };
    input.addEventListener('input', hien);
    input.addEventListener('focus', () => { if (input.value) hien(); });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) box.hidden = true; }, 120)); // chờ cú chạm xong mới đóng, kẻo các ô bên dưới nhảy chỗ
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (ds[i]) lay(ds[i]); }
      if (e.key === 'Escape') box.hidden = true;
      if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !ds.length) return;
      e.preventDefault(); i = i < 0 ? (e.key === 'ArrowDown' ? 0 : ds.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : -1) + ds.length) % ds.length;
      nut().forEach((b, k) => b.classList.toggle('chon', k === i)); nut()[i].scrollIntoView({ block: 'nearest' });
    });
  }
  const timHang = (ds) => { const t = TimHang.tao(ds); return (q) => { const r = t(q); return { khop: r.khop.slice(0, 60), gan: r.gan }; }; };
  const anhHang = (h, n) => (h.anh ? el('img', { src: `/media/${h.anh}`, alt: '', loading: 'lazy', width: n, height: n }) : el('i', { innerHTML: '<svg class="ic" aria-hidden="true"><use href="#i-box"/></svg>' }));
  /** Một dòng hàng trong gợi ý: ảnh, tên, mã; bên phải là giá và tồn. */
  const dongHang = (h, phai, duoi) => [anhHang(h, 44), el('span', {}, h.ten, el('small', { textContent: [h.ma, h.nhom].filter(Boolean).join(' · ') })), el('span', { className: 'r' }, el('b', { textContent: phai }), el('small', { textContent: duoi }))];
  const hai = (a, nho, b) => [el('span', {}, a, el('small', { textContent: nho })), el('b', { textContent: b })];

  /** Báo lỗi ngay tại ô, không gửi đi (gửi rồi bị từ chối thì mất phiếu đang gõ). */
  const baoLoiO = (o, chu) => { const xoa = () => o.setCustomValidity(''); o.setCustomValidity(chu); o.reportValidity(); o.addEventListener('input', xoa, { once: true }); setTimeout(xoa, 4000); }; const baoLoi = baoLoiO;

  /** Gửi file Excel lên, luôn trả về { loi: [...] , ... }. */
  const guiFile = async (u, file, mb = 5) => {
    if (file.size > mb * 1024 * 1024) return { loi: [`File quá lớn, tối đa ${mb} MB.`] };
    try { const r = await fetch(u, { method: 'POST', headers: { 'x-csrf-token': $('[name=_csrf]').value, 'content-type': 'application/octet-stream' }, body: await file.arrayBuffer() }); if (r.redirected) { location.reload(); return { loi: ['Đã hết phiên đăng nhập.'] }; } return await r.json(); } catch (_) { return { loi: ['Không gửi được file, thử lại.'] }; }
  };
  const danhSach = (ds, lop = '') => el('ul', { className: `ds-loi ${lop}` }, ...ds.slice(0, 50).map((t) => el('li', { textContent: t })), ...(ds.length > 50 ? [el('li', { textContent: `và ${ds.length - 50} dòng khác` })] : []));

  /* ---------- Hóa đơn VAT ---------- */
  const anBao = (b) => { b.addEventListener('click', (e) => { if (!e.target.closest('button')) b.classList.add('tat'); }); setTimeout(() => b.classList.add('tat'), $('button', b) ? 8000 : Math.min(9000, 3500 + b.textContent.length * 50)); }; $('main > .flash.error')?.addEventListener('click', (e) => { if (getComputedStyle(e.currentTarget).position === 'fixed') e.currentTarget.remove(); }); const baoSan = $('.bao-noi'); if (baoSan) anBao(baoSan);
  const baoNoi = (chu) => { $('.bao-noi')?.remove(); const b = el('div', { className: 'bao-noi', role: 'status' }, el('span', { textContent: chu })); document.body.append(b); anBao(b); };
  document.addEventListener('click', async (e) => {
    // Thêm file XML vào phiếu nhập hoặc cho một thư chỉ có link
    const f = e.target.closest('[data-file-hd]');
    if (f) {
      const o = el('input', { type: 'file', accept: '.xml,.zip,text/xml,application/xml,application/zip', hidden: true }); document.body.append(o); o.addEventListener('cancel', () => o.remove());
      o.addEventListener('change', async () => {
        const [t] = o.files; o.remove(); if (!t) return; const cu = f.textContent; f.disabled = true; f.textContent = 'Đang đọc file…';
        const r = await guiFile(`/hoa-don-vat/nhap-file?${new URLSearchParams({ phieu: f.dataset.fileHd || '', thu: f.dataset.thu || '' })}`, t, 10); if (!r.loi.length) { location.reload(); return; }
        f.disabled = false; f.textContent = cu; const h = el('dialog', { className: 'hop' }, el('h2', { textContent: 'Chưa thêm được hóa đơn' }), el('p', { textContent: r.loi[0] }), el('div', { className: 'nut-duoi' }, el('button', { type: 'button', className: 'nut', textContent: 'Đóng' })));
        $('button', h).dataset.dongHop = ''; h.addEventListener('close', () => h.remove()); document.body.append(h); h.showModal();
      });
      o.click(); return;
    }
    // Chép tin nhắn; mở qua Wi-Fi (không có https) thì trình duyệt chặn cách mới nên phải dùng cách cũ
    const c = e.target.closest('[data-chep]');
    if (c) {
      const h = c.closest('dialog'); const chu = $('textarea', h).value; let duoc = true;
      try { await navigator.clipboard.writeText(chu); } catch (_) { const x = el('textarea', { value: chu, className: 'chep-tam', readOnly: true }); h.append(x); x.select(); x.setSelectionRange(0, chu.length); duoc = document.execCommand('copy'); x.remove(); }
      if (duoc) { h.close(); baoNoi('Đã chép, dán vào Zalo để gửi'); } else baoNoi('Máy không cho chép. Bôi đen chữ rồi chép bằng tay.'); return;
    }
    const d = e.target.closest('tr[data-di-toi]'); if (d && !e.target.closest('a')) location.href = d.dataset.diToi;
  });
  const locHd = $('[data-loc-hd]');
  if (locHd) locHd.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const bat = b.getAttribute('aria-pressed') !== 'true'; locHd.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b && bat))); const ds = document.querySelectorAll('[data-dong-tt]');
    ds.forEach((x) => { x.hidden = bat && x.dataset.dongTt !== b.dataset.tt; }); if ($('[data-loc-trong]')) $('[data-loc-trong]').hidden = [...ds].some((x) => !x.hidden);
  });

  /* ---------- Nạp bản sao số liệu ---------- */
  const nb = $('[data-nap-ban-sao]');
  if (nb) {
    const o = $('[data-file-ban-sao]'); const kq = $('[data-kq-ban-sao]'); nb.addEventListener('click', () => o.click());
    o.addEventListener('change', async () => {
      const [f] = o.files; o.value = ''; if (!f || !await hoiLai('Nạp bản sao? Mẫu hàng và tài khoản ở đây được thay bằng của bản sao.', 'Nạp')) return;
      nb.disabled = true; kq.textContent = 'Đang nạp…'; const r = await guiFile('/cai-dat/nap-ban-sao', f, 30); if (!r.loi.length) { location.href = '/dang-nhap'; return; }
      nb.disabled = false; kq.textContent = r.loi[0];
    });
  }

  /* ---------- Nhập danh sách hàng hóa từ file ---------- */
  const nf = $('form[data-nhap-hang]');
  if (nf) {
    const kq = $('[data-kq]', nf); const oFile = $('[data-file]', nf); const nutGhi = $('[data-ghi]', nf); let file;
    const gui = async (ghi) => {
      nutGhi.hidden = true; kq.replaceChildren(el('p', { textContent: ghi ? 'Đang nhập…' : 'Đang đọc file…' }));
      const r = await guiFile(`${nf.getAttribute('action')}&${new URLSearchParams([...new FormData(nf)].filter(([, v]) => typeof v === 'string'))}${ghi ? '&ghi=1' : ''}`, file);
      if (r.loi.length) return kq.replaceChildren(el('p', { textContent: 'File có lỗi, chưa nhập gì. Sửa trong Excel rồi chọn lại:' }), danhSach(r.loi, 'do'));
      if (ghi) return location.reload();
      const coGi = r.them || r.sua || r.ton; nutGhi.hidden = !coGi; kq.replaceChildren(el('p', { textContent: coGi ? `File đọc tốt: thêm ${r.them} hàng mới, sửa ${r.sua} hàng, ${r.giu} hàng không đổi${r.ton ? `, cập nhật tồn ${r.ton} hàng` : ''}.` : 'File giống hệt danh sách đang có, không có gì để nhập.' })); return undefined;
    };
    $('[data-chon-file]', nf).addEventListener('click', () => oFile.click()); nutGhi.addEventListener('click', () => gui(true)); nf.addEventListener('submit', (e) => e.preventDefault());
    oFile.addEventListener('change', () => { [file] = oFile.files; oFile.value = ''; if (file) gui(false); }); nf.addEventListener('change', (e) => { if (e.target.type === 'radio' && file) gui(false); });
  }

  /* ---------- Phiếu nhập / kiểm / xuất ---------- */
  const ph = $('form[data-phieu]');
  if (ph) {
    const loai = ph.dataset.phieu; const body = $('[data-dong]', ph); const dong = new Map();
    const kiem = loai === 'kiem'; const coVon = !!$('table.kiem th.r.an', ph); let xem = '';
    const tinh = () => {
      const v = [...dong.values()]; const sl = v.reduce((t, d) => t + so(d.sl.value), 0);
      if (kiem) {
        const dem = { '': v.length, khop: 0, lech: 0, chua: 0 };
        for (const d of v) {
          const chua = d.sl.value.trim() === ''; const n = so(d.sl.value) - d.ton; const k = chua ? 'chua' : n ? 'lech' : 'khop'; dem[k]++; d.tr.hidden = !!xem && xem !== k;
          d.lech.textContent = chua ? '' : `${n > 0 ? '+' : ''}${fmt.format(n)}`; d.lech.className = `r ${n < 0 ? 'do' : n > 0 ? 'la' : ''}`; if (d.gt) d.gt.textContent = chua || d.von === '' ? '' : fmt.format(n * d.von);
        }
        ph.querySelectorAll('[data-tt]').forEach((b) => { $('span', b).textContent = dem[b.dataset.tt]; b.setAttribute('aria-pressed', String(b.dataset.tt === xem)); });
      }
      $('[data-mau]', ph).textContent = new Set(v.map((d) => d.id)).size; ph.querySelectorAll('[data-sl]').forEach((x) => { x.textContent = fmt.format(sl); }); $('[data-trong]', ph).hidden = v.length > 0;
      const o = $('[data-tien]', ph); if (!o) return;
      let hang = 0; v.forEach((d, i) => { const net = so(d.gia.value) - so(d.giam.value); const tt = net * so(d.sl.value); hang += tt; const coGia = d.gia.value.trim() !== ''; d.stt.textContent = i + 1; d.tt.textContent = tien(tt); d.net.textContent = tien(net); d.ghi.textContent = `Tồn kho: ${tien(d.ton)}, Giá: ${coGia ? tien(net) : 'chưa ghi'}`; }); const e = ph.elements; const can = hang - so(e.giam.value); const no = e.ncc.value ? so(e.tra.value) - can : 0;
      o.textContent = tien(hang); $('[data-lay-hd]', ph).hidden = !e.ncc.value; $('[data-can]', ph).textContent = tien(can); $('[data-no]', ph).textContent = tien(no);
    };
    const ngay = (s) => { const [d, mau] = s.split('~'); return [d.split('-').reverse().join('/'), mau].filter(Boolean).join(', '); }; // nhãn lô: hạn~màu
    // Món lẻ: mỗi hạn sử dụng 1 dòng. l = lô có sẵn trong kho (kiểm, xuất); bỏ trống = lô mới
    // f: dòng lấy từ file hoặc phiếu đang lưu { sl, gia, nsx, han }, thêm mà không nhảy con trỏ
    const them = (h, l, soSan, f) => {
      const coHan = h.coHan && !('khongHan' in ph.dataset); // nhập hàng đang tắt ô hạn: chỉ dòng đã ghi hạn từ trước mới hiện
      if (h.mon && loai !== 'nhap' && !l && !h.moLo) {
        const co = h.lo.filter((x) => loai === 'kiem' || x.ton > 0);
        if (co.length) { h.moLo = true; co.forEach((x) => { if (!dong.has(`${h.id}|${x.han || ''}`)) them(h, x); }); return; }
        if (loai === 'xuat') return baoNoi(`${h.ten} không còn trong kho.`);
      } else if (h.mon && loai === 'xuat' && !l) { const x = h.lo.find((y) => y.ton > 0 && !dong.has(`${h.id}|${y.han || ''}`)); return x ? them(h, x) : undefined; }
      const khoa = l ? `${h.id}|${l.han || ''}` : h.mon && (coHan || f?.han) ? `${h.id}|moi${Math.random()}` : `${h.id}|`;
      const co = dong.get(khoa);
      if (co && f) { if (f.sl != null) co.sl.value = f.sl; return; }
      if (co) { co.sl.value = kiem && !co.sl.value.trim() ? '' : so(co.sl.value) + 1; if (loai !== 'nhap' || !dt()) { co.sl.focus(); co.sl.select(); } return tinh(); }
      const sl = el('input', { inputMode: 'numeric', value: f ? f.sl ?? '' : soSan || (kiem ? '' : 1), ariaLabel: `Số lượng ${h.ten}` });
      const gia = el('input', { inputMode: 'numeric', value: f?.gia != null ? fmt.format(f.gia) : h.von === '' ? '' : fmt.format(h.von), ariaLabel: `Giá nhập ${h.ten}` }); gia.dataset.tienO = '';
      const xoa = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ ${h.ten}` });
      const ten = el('td', {}, h.ten, el('small', { textContent: h.ma }));
      if (loai === 'nhap') { themNhap(h, khoa, { sl, gia, xoa, coHan }, f); return; }
      const tr = el('tr', {}, ...(kiem ? [el('td', { className: 'an stt' }), el('td', { className: 'an', textContent: h.ma })] : []), ten, ...(kiem ? [el('td', { className: 'an', textContent: h.dvt })] : []), el('td', { className: 'r', textContent: l ? l.ton : !h.daDem ? 0 : h.mon && loai === 'kiem' ? 0 : h.ton }));
      const han = el('input', { type: 'date', ariaLabel: `Hạn sử dụng ${h.ten}`, value: (f?.han || '').split('~')[0] }); const mau = (f?.han || '').split('~')[1]; if (!l && mau) ten.append(el('div', { className: 'han', textContent: `Màu ${mau}` })); if (l && l.han) ten.append(el('div', { className: 'han', textContent: `${/^\d/.test(l.han) ? 'Hạn ' : 'Màu '}${ngay(l.han)}` })); else if (!l && h.mon && (coHan || f?.han)) ten.append(el('label', { className: 'han' }, 'Hạn', han));
      tr.append(el('td', {}, sl));
      const lech = el('td', { className: 'r' }); const gt = kiem && coVon ? el('td', { className: 'r an' }) : null; if (kiem) tr.append(lech, ...(gt ? [gt] : []));
      tr.append(el('td', {}, xoa)); body.append(tr); dong.set(khoa, { tr, lech, gt, ton: l ? l.ton : h.mon && kiem ? 0 : h.ton, von: h.von, nsx: f?.nsx || '', id: h.id, sl, gia, han, canHan: !l && h.mon && coHan && !f?.cu, lay: () => (l ? l.han || '' : h.mon && (coHan || f?.han) ? `${han.value}${mau ? `~${mau}` : ''}` : '') });
      xoa.addEventListener('click', () => { dong.delete(khoa); tr.remove(); tinh(); });
      if (f) return; if (!soSan) { sl.focus(); sl.select(); } tinh();
    };
    const dt = () => matchMedia('(max-width: 900px)').matches; const dongSua = () => $('tr.mo-sua', body)?.classList.remove('mo-sua');
    /** Một dòng của phiếu nhập: máy tính là một dòng bảng, điện thoại là một thẻ, bấm vào mở trang ghi số lượng và giá. */
    function themNhap(h, khoa, { sl, gia, xoa, coHan }, f) {
      const icon = (n) => `<svg class="ic" aria-hidden="true"><use href="#${n}"/></svg>`; const giam = el('input', { inputMode: 'numeric', value: f?.giam ? fmt.format(f.giam) : '', placeholder: '0', ariaLabel: `Giảm giá ${h.ten}` }); giam.dataset.tienO = ''; const mau = (f?.han || '').split('~')[1];
      const han = el('input', { type: 'date', ariaLabel: `Hạn sử dụng ${h.ten}`, value: (f?.han || '').split('~')[0] }); const stt = el('td', { className: 'stt' }); const tt = el('b'); const net = el('b'); const ghi = el('small', { className: 'dt' }); xoa.innerHTML = icon('i-trash'); xoa.title = 'Bỏ khỏi phiếu';
      const ma = el('button', { type: 'button', className: 'ma-hang', textContent: h.ma || 'Xem', title: 'Sửa hàng hóa' }); ma.addEventListener('click', () => moHopHang(`/hang-hoa/${h.id}/sua`, () => {}));
      const ten = el('td', { className: 'ten' }, h.anh ? el('img', { className: 'dt', src: `/media/${h.anh}`, alt: '', width: 44, height: 44 }) : el('i', { className: 'dt', innerHTML: icon('i-hinh') }), el('span', {}, h.ten, el('small', { className: 'dt', textContent: h.ma }), ghi, ...(mau ? [el('div', { className: 'han', textContent: `Màu ${mau}` })] : []), ...(h.mon && (coHan || f?.han) ? [el('label', { className: 'han' }, 'Hạn', han)] : [])));
      const buoc = (n, chu) => { const b = el('button', { type: 'button', className: 'dt buoc', textContent: chu, ariaLabel: `${n > 0 ? 'Thêm' : 'Bớt'} một ${h.ten}` }); b.addEventListener('click', () => { sl.value = Math.max(1, so(sl.value) + n); tinh(); }); return b; };
      const dong1 = el('button', { type: 'button', className: 'dt-nut', innerHTML: icon('i-lui'), ariaLabel: 'Quay lại phiếu' }); const xong = el('button', { type: 'button', className: 'nut', textContent: 'Xong' }); const o = (cl, chu, ...x) => el('td', { className: cl }, el('span', { className: 'dt nhan-o', textContent: chu }), ...x);
      const tr = el('tr', {}, el('td', { className: 'dt dau-sua' }, dong1, el('b', { textContent: h.ten })), el('td', { className: 'o-xoa' }, xoa), stt, el('td', { className: 'ma' }, ma), ten, el('td', { className: 'dvt', textContent: h.dvt }), o('o-sl', 'Số lượng nhập', buoc(-1, '−'), sl, buoc(1, '+')), o('o-gia', 'Đơn giá', gia), o('o-giam', 'Giảm giá', giam), o('dt o-net', 'Giá nhập', net), o('r o-tt', 'Thành tiền', tt), el('td', { className: 'dt chan-sua' }, xong));
      const thoi = () => tr.classList.remove('mo-sua'); dong1.addEventListener('click', thoi); xong.addEventListener('click', thoi); ten.addEventListener('click', (e) => { if (!dt() || tr.classList.contains('mo-sua') || e.target.closest('input, label')) return; dongSua(); tr.classList.add('mo-sua'); });
      body.append(tr); dong.set(khoa, { tr, stt, tt, net, ghi, ton: h.daDem ? h.ton : 0, id: h.id, sl, gia, giam, han, canHan: h.mon && coHan && !f?.cu, lay: () => (h.mon && (coHan || f?.han) ? `${han.value}${mau ? `~${mau}` : ''}` : '') });
      gia.addEventListener('change', () => { for (const d of dong.values()) if (d.id === h.id && d.gia !== gia && !d.gia.value.trim()) d.gia.value = gia.value; tinh(); }); // cùng món khác màu, khác hạn: ghi giá một lần
      xoa.addEventListener('click', () => { dong.delete(khoa); tr.remove(); tinh(); }); if (f) return; if (!dt()) { sl.focus(); sl.select(); } tinh();
    }
    // Đưa nhiều dòng vào phiếu một lúc: từ file Excel, phiếu lưu tạm, hoặc cả nhóm hàng
    const nap = (ds) => {
      for (const d of ds) {
        const h = du.find((x) => x.id === d.id); if (!h) continue; h.moLo = true;
        const l = h.mon && loai !== 'nhap' ? h.lo.find((x) => (x.han || '') === (d.han || '')) || (d.han ? { han: d.han, ton: 0 } : null) : null; them(h, l, null, d);
      }
      tinh();
    };
    if (kiem) {
      const chon = $('[data-them-nhom]', ph); const nhom = [...new Set(du.map((h) => h.nhom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
      const loc = [['Tất cả hàng', () => true], ['Hộp quà', (h) => !h.mon], ['Món lẻ', (h) => h.mon], ...nhom.map((n) => [n, (h) => h.nhom === n])]; loc.forEach(([t], i) => chon.append(el('option', { value: i, textContent: t })));
      chon.addEventListener('change', () => { if (chon.value === '') return; nap(du.filter(loc[chon.value][1]).flatMap((h) => (h.mon && h.lo.length ? h.lo : [{ han: null }]).map((l) => ({ id: h.id, han: l.han, sl: null })))); chon.value = ''; });
      $('[data-loc-dong]', ph).addEventListener('click', (e) => { const b = e.target.closest('[data-tt]'); if (b) { xem = b.dataset.tt; tinh(); } });
    }
    const hopKq = $('#kq-file');
    if (hopKq) {
      const oFile = $('[data-file]', ph); const kq = $('[data-kq]', hopKq); let file;
      const gui = async (them) => {
        kq.replaceChildren(el('p', { textContent: 'Đang đọc file…' })); if (!hopKq.open) hopKq.showModal();
        const r = await guiFile(`/${ph.dataset.duong}/doc-file${them ? '?them=1' : ''}`, file); const dongLai = el('button', { type: 'button', className: 'nut xam', textContent: 'Đóng' }); dongLai.dataset.dongHop = ''; const nut = el('div', { className: 'nut-duoi' }, dongLai);
        if (r.loi.length) return kq.replaceChildren(el('h2', { textContent: 'Chưa nhập được' }), el('p', { textContent: 'Sửa các dòng dưới đây trong file rồi chọn lại. Phiếu chưa thay đổi.' }), danhSach(r.loi, 'do'), nut);
        if (r.moi.length) {
          const b = el('button', { type: 'button', className: 'nut', textContent: `Thêm ${r.moi.length} món và nhập tiếp` }); b.addEventListener('click', () => gui(true)); nut.append(b);
          return kq.replaceChildren(el('h2', { textContent: `${r.moi.length} món chưa có trong danh sách hàng` }), el('p', { textContent: 'Thêm vào Món lẻ rồi nhập số lượng luôn?' }), danhSach(r.moi.map((x) => [x.ma, x.ten, x.nhom && `(${x.nhom})`].filter(Boolean).join(' '))), ...(r.nhac.length ? [el('p', { textContent: 'Lưu ý:' }), danhSach(r.nhac)] : []), nut);
        }
        for (const h of r.hang) { const i = du.findIndex((x) => x.id === h.id); if (i < 0) du.push(h); }
        nap(r.dong); const n = r.dong.filter((d) => d.sl != null).length; dongLai.textContent = 'Xong'; dongLai.className = 'nut';
        kq.replaceChildren(el('h2', { textContent: `Đã đưa ${n} dòng vào phiếu` }), el('p', { textContent: `${r.them ? `Đã thêm ${r.them} món mới vào danh sách. ` : ''}${r.boQua ? `Bỏ qua ${r.boQua} dòng chưa ghi số lượng. ` : ''}Xem lại rồi bấm Hoàn thành để ghi vào kho.` }), ...(r.nhac.length ? [el('p', { textContent: 'Lưu ý:' }), danhSach(r.nhac)] : []), nut); return undefined;
      };
      ph.addEventListener('click', (e) => { if (e.target.closest('[data-chon-file]')) oFile.click(); });
      oFile.addEventListener('change', () => { [file] = oFile.files; oFile.value = ''; if (file) gui(false); });
    }
    const o = $('[data-tim]', ph);
    document.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); o.focus(); } });
    let tim = timHang(du); let dangLay = false;
    goiY(o, $('[data-goi]', ph), (chu) => tim(chu), (h) => dongHang(h, h.von === '' ? '' : tien(h.von), `Tồn: ${h.daDem ? tien(h.ton) : 0}`), (h) => { o.value = ''; them(h); });
    // Đang ghi dở phiếu nhập mà sang tab khác tạo món, tạo màu: quay lại là tìm thấy ngay, các dòng đã ghi giữ nguyên
    const layMoi = async () => {
      if (document.hidden || dangLay) return; dangLay = true;
      try {
        const r = await fetch('/nhap-hang/tao?ds=1', { cache: 'no-store' }); if (!r.ok || r.redirected) return; const cu = new Map(du.map((h) => [h.id, h]));
        const ds = (await r.json()).map((h) => cu.get(h.id) || (du.push(h), h)); tim = timHang(ds); if (o.value.trim() && document.activeElement === o) o.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (_) { /* mất mạng: vẫn tìm trong danh sách đang có */ } finally { dangLay = false; }
    };
    if (loai === 'nhap') { document.addEventListener('visibilitychange', layMoi); addEventListener('focus', layMoi); }
    ph.addEventListener('input', tinh); ph.addEventListener('change', tinh);
    ph.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.closest('tbody')) return; e.preventDefault(); const sau = kiem && [...dong.values()].filter((d) => !d.tr.hidden).map((d) => d.sl); const n = sau && sau[sau.indexOf(e.target) + 1]; if (n) { n.focus(); n.select(); } else o.focus(); });
    const baoLoi = (x, chu) => { if (loai === 'nhap' && dt()) { const d = [...dong.values()].find((y) => y.tr.contains(x)); dongSua(); ph.dataset.buoc = d || x === o ? 'hang' : 'tien'; if (d) d.tr.classList.add('mo-sua'); } baoLoiO(x, chu); };
    ph.addEventListener('submit', (e) => {
      const lam = e.submitter?.value; const hien = () => { xem = ''; tinh(); };
      if (kiem) {
        const v = [...dong.values()]; const chua = v.filter((d) => d.sl.value.trim() === ''); const khongHan = v.filter((d) => d.canHan && !d.han.value && so(d.sl.value));
        if (!v.length || (lam === 'xong' && chua.length === v.length)) { e.preventDefault(); hien(); baoLoi(v[0]?.sl || o, v.length ? 'Ghi số đếm được.' : 'Chọn món cần kiểm.'); return; }
        const trung = v.find((d, i) => v.findIndex((x) => x.id === d.id && x.lay() === d.lay()) !== i); if (trung) { e.preventDefault(); hien(); baoLoi(trung.canHan ? trung.han : trung.sl, 'Món này đã có dòng cùng hạn sử dụng.'); return; }
        const hoi = [chua.length && `${chua.length} dòng chưa đếm sẽ giữ nguyên tồn kho.`, khongHan.length && `${khongHan.length} món chưa ghi hạn sử dụng.`].filter(Boolean); if (lam === 'xong' && hoi.length && !ph.dataset.dongY) { e.preventDefault(); const b = e.submitter; hoiLai(`Vẫn hoàn thành? ${hoi.join(' ')}`, 'Hoàn thành').then((x) => { if (x) { ph.dataset.dongY = '1'; ph.requestSubmit(b); } }); return; } delete ph.dataset.dongY;
        ph.elements.data.value = JSON.stringify(v.map((d) => ({ id: d.id, han: d.lay(), nsx: d.nsx, sl: d.sl.value }))); if (ph.dataset.dang) e.preventDefault(); ph.dataset.dang = '1'; return;
      }
      const tam = loai === 'nhap' && e.submitter?.dataset.lam === 'tam'; if (loai === 'nhap') ph.elements.lam.value = tam ? 'tam' : 'xong';
      const thieu = tam ? null : [...dong.values()].find((d) => d.sl.value.trim() === '' || (loai !== 'kiem' && !so(d.sl.value)));
      if (!dong.size || thieu) { e.preventDefault(); baoLoi(thieu ? thieu.sl : o, thieu ? 'Ghi số lượng.' : 'Chọn món trước.'); return; }
      const thieuHan = !tam && [...dong.values()].find((d) => d.canHan && !d.han.value);
      if (thieuHan) { e.preventDefault(); baoLoi(thieuHan.han, 'Ghi hạn sử dụng.'); return; }
      const ds = [...dong.values()]; const trung = ds.find((d, i) => ds.findIndex((x) => x.id === d.id && x.lay() === d.lay()) !== i);
      if (trung) { e.preventDefault(); baoLoi(trung.canHan ? trung.han : trung.sl, trung.canHan ? 'Món này đã có dòng cùng hạn sử dụng.' : 'Món này đã có trong phiếu.'); return; }
      const amGia = loai === 'nhap' && ds.find((d) => so(d.giam.value) > so(d.gia.value)); if (amGia) { e.preventDefault(); baoLoi(amGia.giam, 'Giảm giá lớn hơn đơn giá.'); return; }
      if (loai === 'nhap' && !tam && !ph.elements.ncc.value) { const o1 = [ph.elements.giam, ph.elements.tra].find((x) => so(x.value)); if (o1) { e.preventDefault(); baoLoi(o1, 'Chọn nhà cung cấp rồi mới ghi giảm giá, tiền trả.'); return; } }
      if (loai === 'nhap' && !tam && ph.elements.ncc.value) {
        const { giam, tra } = ph.elements; const hang = ds.reduce((t, d) => t + so(d.sl.value) * (so(d.gia.value) - so(d.giam.value)), 0);
        const trong = [...dong.values()].find((d) => !d.gia.value.trim());
        const loi = trong ? [trong.gia, 'Ghi đơn giá để tính nợ nhà cung cấp. Hàng tặng thì ghi 0.'] : so(giam.value) > hang ? [giam, 'Giảm giá lớn hơn tiền hàng.'] : so(tra.value) > hang - so(giam.value) ? [tra, 'Tiền trả nhiều hơn số cần trả.'] : null;
        if (loi) { e.preventDefault(); baoLoi(...loi); return; }
      }
      // Điền giá mà quên nhà cung cấp thì tiền không vào sổ: hỏi lại một lần
      if ('choGia' in ph.dataset && !ph.elements.ncc.value && !ph.dataset.dongY) { e.preventDefault(); hoiLai('Lưu mà chưa chọn nhà cung cấp? Tiền hàng sẽ chưa trừ vào Sổ quỹ. Mở lại phiếu này để ghi thêm lúc nào cũng được.', 'Lưu').then((x) => { if (x) { ph.dataset.dongY = '1'; ph.requestSubmit(); } }); return; }
      ph.elements.data.value = JSON.stringify([...dong.values()].map((d) => ({ id: d.id, han: d.lay(), sl: d.sl.value, gia: loai === 'nhap' ? d.gia.value : '', giam: loai === 'nhap' ? d.giam.value : '' })));
      ph.querySelectorAll('[type=submit]').forEach((b) => { b.disabled = true; });
    });
    const timSan = new URLSearchParams(location.search).get('tim'); if (timSan) { o.value = timSan; o.focus(); } // món nhiều màu: mở sẵn các màu để chọn
    const cacSan = (new URLSearchParams(location.search).get('sp') || '').split(',').map(Number).filter(Boolean); if (cacSan.length > 1) nap(cacSan.map((id) => ({ id, sl: 1, gia: null }))); const san = cacSan.length === 1 && du.find((h) => h.id === cacSan[0]);
    const hanSan = new URLSearchParams(location.search).get('han'); const loSan = san && hanSan && san.lo?.find((l) => l.han === hanSan);
    if (loSan) them(san, loSan); else if (san) them(san);
    const dongSan = JSON.parse($('#dong-san')?.textContent || '[]'); if (dongSan.length) nap(dongSan);
    du.filter((h) => h.can).forEach((h) => them(h, null, h.can)); // "Tạo phiếu nhập" từ trang Món cần mua
    if (loai === 'nhap') {
      // Nhà cung cấp: gõ tìm, thêm mới ngay tại phiếu, hiện luôn đang nợ bao nhiêu
      const dsNcc = JSON.parse($('#ds-ncc').textContent); const e = ph.elements; const oN = $('[data-tim-ncc]', ph); const hopN = $('#chon-ncc'); const timN = (q) => { const k = bo(q); return dsNcc.filter((n) => bo(`${n.ten} ${n.ma} ${n.sdt}`).includes(k)).slice(0, 60); }; const chuNo = (n) => (n.no == null ? '' : n.no < 0 ? `Trả trước: ${tien(-n.no)}` : `Nợ: ${tien(n.no)}`);
      const datNcc = (n) => { e.ncc.value = n ? n.id : ''; document.querySelectorAll('[data-ten-ncc]').forEach((x) => { x.textContent = n ? n.ten : 'Chọn nhà cung cấp'; }); $('[data-ncc-da]', ph).hidden = !n; oN.closest('.o-tim').hidden = !!n; $('[data-no-ncc]', ph).textContent = n ? chuNo(n) : ''; $('.chon-ncc', ph).classList.toggle('co', !!n); oN.value = ''; if (hopN.open) hopN.close(); tinh(); };
      goiY(oN, $('[data-goi-ncc]', ph), timN, (n) => [el('span', {}, n.ten, el('small', { textContent: [n.ma, n.sdt].filter(Boolean).join(' · ') })), el('small', { textContent: chuNo(n) })], datNcc); oN.addEventListener('focus', () => oN.dispatchEvent(new Event('input')));
      $('[data-bo-ncc]', ph).addEventListener('click', () => { datNcc(null); if (!dt()) oN.focus(); }); $('[data-ncc-da] b', ph).addEventListener('click', () => { if (dt()) moN(); });
      const oDt = $('[data-tim-ncc-dt]', hopN); const veDs = () => { $('[data-ds-ncc]', hopN).replaceChildren(...timN(oDt.value).map((n) => { const b = el('button', { type: 'button' }, el('span', {}, el('b', { textContent: n.ten }), el('small', { textContent: [n.ma, n.sdt].filter(Boolean).join(' · ') })), el('small', { textContent: chuNo(n) })); b.addEventListener('click', () => datNcc(n)); return b; })); };
      const moN = () => { oDt.value = ''; veDs(); hopN.showModal(); }; oDt.addEventListener('input', veDs); $('[data-mo-ncc]', ph).addEventListener('click', moN);
      const hopMoi = $('#ncc-moi'); hopMoi?.addEventListener('submit', async (x) => { x.preventDefault(); const f1 = x.target; const nut = $('[type=submit]', f1); nut.disabled = true; try { const r = await fetch(f1.action, { method: 'POST', headers: { 'x-hop': '1' }, body: new URLSearchParams(new FormData(f1)) }); const k = await r.json(); if (!r.ok) { baoLoiO(f1.elements.ten, k.loi); return; } dsNcc.push(k); f1.reset(); hopMoi.close(); datNcc(k); } catch (_) { baoLoiO(f1.elements.ten, 'Mất mạng, chưa lưu được. Thử lại.'); } finally { nut.disabled = false; } }, true);
      hopMoi?.addEventListener('close', () => { nut1 = null; }); let nut1 = null; document.addEventListener('click', (x) => { if (x.target.closest('[data-mo=ncc-moi]') && hopMoi) { nut1 = oN.value.trim() || oDt.value.trim(); if (nut1 && !hopMoi.querySelector('[name=ten]').value) hopMoi.querySelector('[name=ten]').value = nut1; } });
      datNcc(dsNcc.find((n) => n.id === Number(e.ncc.value)) || null);
      // Thêm hàng mới, sửa hàng ngay trên phiếu
      $('[data-hang-moi]', ph)?.addEventListener('click', () => moHopHang('/hang-hoa/moi?loai=mon', async (id, ten, cac) => { o.value = ''; o.dispatchEvent(new Event('input')); if (dt()) o.blur(); await layMoi(); const m = (cac?.length ? cac : [id]).map((i) => du.find((h) => h.id === i)).filter(Boolean); m.forEach((h) => them(h)); if (m.length) baoNoi(`Đã thêm ${ten} vào phiếu.`); }, o.value.trim()));
      const hopNhom = $('#them-nhom'); $('[data-mo-nhom-hang]', ph)?.addEventListener('click', () => { const nhom = [...new Set(du.map((h) => h.nhom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')); $('[data-ds-nhom-hang]', hopNhom).replaceChildren(...nhom.map((n) => { const c = el('input', { type: 'checkbox', value: n }); c.dataset.boQua = ''; return el('label', {}, c, el('span', { textContent: n }), el('small', { textContent: `${du.filter((h) => h.nhom === n).length} hàng` })); })); hopNhom.showModal(); });
      $('[data-them-nhom-hang]')?.addEventListener('click', () => { const chon = new Set([...hopNhom.querySelectorAll(':checked')].map((c) => c.value)); nap(du.filter((h) => chon.has(h.nhom) && !dong.has(`${h.id}|`)).map((h) => ({ id: h.id, sl: null, gia: null }))); hopNhom.close(); });
      // Điện thoại: chọn hàng xong bấm Tiếp tục mới sang phần tiền
      $('[data-tiep]', ph).addEventListener('click', () => { if (!dong.size) { baoLoi(o, 'Chọn hàng trước.'); return; } const d = [...dong.values()].find((x) => !so(x.sl.value)); if (d) { baoLoi(d.sl, 'Ghi số lượng.'); return; } dongSua(); ph.dataset.buoc = 'tien'; scrollTo(0, 0); });
      ph.querySelectorAll('[data-ve-hang]').forEach((b) => b.addEventListener('click', () => { ph.dataset.buoc = 'hang'; scrollTo(0, 0); }));
      document.addEventListener('keydown', (x) => { if (x.key === 'F8') { x.preventDefault(); e.tra.focus(); e.tra.select(); } }); if (e.giam.value) tinh();
    }
  }

  /* ---------- Báo giá ---------- */
  const bf = $('form[data-bao-gia]');
  if (bf) {
    const body = $('[data-dong]', bf); const o = $('[data-tim]', bf); const e = bf.elements; let ds = []; const theo = new Map(du.hang.map((h) => [h.id, h]));
    const tong = () => ds.reduce((t, l) => t + so(l.sl.value), 0); const chonMot = () => e.kieu.value === 'chon';
    // Mức giá sỉ tính theo cả báo giá; khách chọn 1 mẫu thì theo số lượng từng mẫu; chưa có số lượng thì lấy giá từ 10
    const muc = (l) => { const h = theo.get(l.id); const q = chonMot() ? so(l.sl.value) : tong(); if (!h) return [0, '']; for (const [n, g] of [[100, h.t100], [50, h.t50], [10, h.t10]]) if (g && (q >= n || (!q && n === 10))) return [g, `Giá từ ${n}`]; return [h.le, 'Giá lẻ']; };
    const tinh = () => {
      let t = 0;
      for (const l of ds) {
        const [g, ten] = muc(l); if (!l.tay && g) l.gia.value = fmt.format(g); l.muc.textContent = l.id === 'khac' ? '' : l.tay && so(l.gia.value) !== g ? 'Giá tự sửa' : ten;
        const n = so(l.sl.value) * so(l.gia.value); t += n; l.tt.textContent = n ? tien(n) : '--';
      }
      const q = tong(); $('[data-sl]', bf).textContent = q ? tien(q) : 'chưa ghi'; $('[data-tien]', bf).textContent = chonMot() || !q ? '--' : tien(t); $('[data-trong]', bf).hidden = ds.length > 0;
    };
    const them = (id, x) => {
      const h = theo.get(id); const co = id !== 'khac' && ds.find((l) => l.id === id); if (co) { co.sl.focus(); co.sl.select(); return; }
      const nhan = h ? h.ten : 'mẫu khác'; const sl = el('input', { inputMode: 'numeric', value: x?.sl || '', placeholder: 'chưa rõ', ariaLabel: `Số lượng ${nhan}` });
      const gia = el('input', { inputMode: 'numeric', value: x?.gia ? fmt.format(x.gia) : '', ariaLabel: `Đơn giá ${nhan}` }); gia.dataset.tienO = '';
      const tp = el('textarea', { rows: 2, maxLength: 1500, value: x ? x.tp || '' : h?.tp || '', placeholder: 'Thành phần, mỗi dòng một món', ariaLabel: `Thành phần ${nhan}` });
      const ten = h ? null : el('input', { value: x?.ten || '', maxLength: 200, placeholder: 'Tên mẫu, VD: Hộp đỏ 5 món in logo', ariaLabel: 'Tên mẫu' });
      const tt = el('td', { className: 'r an' }); const mucGia = el('small'); const xoa = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ ${nhan}` });
      const tr = el('tr', {}, el('td', {}, ten || el('b', { textContent: h.ten }), tp), el('td', {}, sl), el('td', {}, gia, mucGia), tt, el('td', {}, xoa)); body.append(tr);
      const l = { id, ten, sl, gia, tp, tt, muc: mucGia, tay: false }; ds.push(l); gia.addEventListener('input', () => { l.tay = !!gia.value; });
      xoa.addEventListener('click', () => { ds = ds.filter((y) => y !== l); tr.remove(); tinh(); }); if (!x) { (ten || sl).focus(); tinh(); } return l;
    };
    const san = du.san.map((x) => [them(x.id == null || !theo.has(x.id) ? 'khac' : x.id, x), x.gia]); san.forEach(([l, g]) => { if (l) l.tay = !!g && muc(l)[0] !== g; }); tinh();
    document.addEventListener('keydown', (ev) => { if (ev.key === 'F3') { ev.preventDefault(); o.focus(); } });
    goiY(o, $('[data-goi]', bf), timHang(du.hang), (h) => dongHang(h, tien(h.t10 || h.le), ''), (h) => { o.value = ''; them(h.id); });
    goiY(e.khach, $('[data-goi-khach]', bf), (q) => (q.length < 2 ? [] : du.khach.filter((k) => bo(k.ten).includes(bo(q)) || String(k.dt).includes(q)).slice(0, 8)), (k) => hai(k.ten, k.dt, ''), (k) => { e.khach.value = k.ten; e.phone.value = k.dt || ''; e.address.value = k.dc || ''; if (k.tinh) e.province.value = k.tinh; });
    $('[data-khac]', bf).addEventListener('click', () => them('khac')); bf.addEventListener('input', tinh); bf.addEventListener('change', tinh);
    bf.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); if (ev.target.closest('tbody')) o.focus(); } });
    bf.addEventListener('submit', (ev) => {
      const dung = (i, chu) => { ev.preventDefault(); baoLoi(i, chu); };
      if (!ds.length) return dung(o, 'Chọn mẫu hộp trước.');
      const kt = ds.find((l) => l.ten && !l.ten.value.trim()); if (kt) return dung(kt.ten, 'Gõ tên mẫu.');
      const kg = ds.find((l) => so(l.gia.value) < 1000); if (kg) return dung(kg.gia, 'Ghi đơn giá.');
      const ks = tong() && ds.find((l) => !so(l.sl.value)); if (ks) return dung(ks.sl, 'Ghi số lượng cho mọi mẫu, hoặc để trống hết.');
      e.data.value = JSON.stringify(ds.map((l) => ({ id: l.id, ten: l.ten ? l.ten.value : '', sl: so(l.sl.value) || '', gia: l.gia.value, tp: l.tp.value }))); $('[type=submit]', bf).disabled = true;
    });
  }

  /* ---------- Tạo set quà ---------- */
  const sf = $('form[data-tao-set]');
  if (sf) {
    const body = $('[data-dong]', sf); const o = $('[data-tim]', sf); const e = sf.elements; let ds = []; let mau = null; let giaTay = !!e.gia.value; const mon = new Map(du.mon.map((m) => [m.id, m]));
    const chu = (s, v) => { const x = $(s, sf); if (x) x.textContent = v; };
    const giaMau = (n) => (n >= 100 && mau.t100) || (n >= 50 && mau.t50) || (n >= 10 && mau.t10) || mau.le;
    // Hàng dùng được: còn hạn tới ngày giao cộng số ngày tối thiểu ở Cài đặt, giống lúc đóng hộp
    const con = (m) => { const nay = du.homNay; const d = new Date(e.ngay.value > nay ? e.ngay.value : nay); d.setDate(d.getDate() + du.them); const tu = d.toISOString().slice(0, 10); return m.lo.filter((l) => !l.han || l.han >= tu).reduce((t, l) => t + l.ton, 0); };
    const cungMau = () => mau && bo(e.ten.value.trim()) === bo(mau.ten);
    const tinh = () => {
      const n = so(e.sl.value); let thieu = 0; let mua = 0; let von = 0; let chuaGia = 0;
      for (const l of ds) {
        const m = mon.get(l.id); const sl = so(l.sl.value); const can = sl * n; const co = m ? con(m) : 0; const them = Math.max(0, can - co); const g = m ? m.gia : null;
        l.can.textContent = n ? tien(can) : '--'; l.co.textContent = tien(co); l.mua.textContent = !n || !sl ? '--' : them ? tien(them) : 'Đủ'; l.mua.className = !n || !sl ? '' : them ? 'do' : 'la';
        if (them) thieu++; if (g == null) chuaGia++; mua += them * (g || 0); von += sl * (g || 0);
      }
      const cu = cungMau(); e.mau.value = cu ? mau.id : ''; if (mau && cu && !giaTay) e.gia.value = fmt.format(giaMau(n));
      const kq = $('[data-kq]', sf); kq.hidden = !ds.length; kq.className = `set-kq ${!n ? '' : thieu ? 'thieu' : 'du'}`; kq.textContent = !n ? 'Ghi số giỏ để xem cần mua gì.' : thieu ? `Phải mua thêm ${thieu} món.` : `Kho đủ hàng cho ${tien(n)} giỏ.`;
      chu('[data-mua]', tien(Math.round(mua))); chu('[data-von]', chuaGia || !ds.length ? '--' : tien(Math.round(von) + so(e.cong?.value)));
      const tg = $('[data-thieu-gia]', sf); if (tg) { tg.hidden = !chuaGia; tg.textContent = `${chuaGia} món chưa có giá nhập nên chưa cộng vào.`; }
      const gm = $('[data-ghi-mau]', sf); gm.hidden = !mau; gm.textContent = !mau ? '' : cu ? `Dùng mẫu có sẵn, đổi món chỉ áp dụng cho đơn này.${mau.san ? ` Kho có ${tien(mau.san)} giỏ đóng sẵn, bảng chưa trừ.` : ''}` : 'Tên khác mẫu cũ nên sẽ lưu thành set mới.';
      $('[data-luu-mau]', sf).hidden = !!cu; $('[data-trong]', sf).hidden = ds.length > 0; return { n, thieu };
    };
    const them = (id, x) => {
      const m = mon.get(id); const da = m && ds.find((l) => l.id === id); if (da) { da.sl.focus(); da.sl.select(); return; }
      const nhan = m ? m.ten : 'món mới'; const sl = el('input', { inputMode: 'numeric', value: x ? x.sl : 1, maxLength: 4, ariaLabel: `Số ${nhan} trong 1 giỏ` });
      const ten = m ? null : el('input', { value: x?.ten || '', maxLength: 200, placeholder: 'Tên món mới', ariaLabel: 'Tên món mới' }); const dv = m ? null : el('input', { value: x?.dv || '', maxLength: 20, placeholder: 'Đơn vị: hộp, chai, hũ', ariaLabel: 'Đơn vị' });
      const l = { id: m ? id : null, ten, dv, sl, can: el('span'), co: el('span'), mua: el('b') }; const xoa = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ ${nhan}` });
      const tr = el('tr', {}, el('td', {}, ...(m ? [m.ten, el('small', { textContent: [m.ma, m.dv].filter(Boolean).join(' · ') })] : [ten, dv])), el('td', {}, sl), el('td', { className: 'r' }, l.can), el('td', { className: 'r' }, l.co), el('td', { className: 'r' }, l.mua), el('td', {}, xoa));
      body.append(tr); ds.push(l); l.tr = tr; xoa.addEventListener('click', () => { ds = ds.filter((y) => y !== l); tr.remove(); tinh(); }); if (!x) { const f = ten || sl; f.focus(); f.select(); } tinh();
    };
    const layMau = (id) => { mau = du.mau.find((m) => m.id === id) || null; if (!mau) return; ds.forEach((l) => l.tr.remove()); ds = []; giaTay = false; e.ten.value = mau.ten; if (e.cong) e.cong.value = mau.cong ? fmt.format(mau.cong) : ''; mau.ds.forEach((c) => them(c.id, c)); tinh(); };
    const ch = $('[data-lay-mau]', sf);
    if (ch) { du.mau.forEach((m) => ch.append(el('option', { value: m.id, textContent: m.ten }))); ch.addEventListener('change', async () => { const id = Number(ch.value); ch.value = ''; if (id && (!ds.length || await hoiLai('Thay các món đang chọn bằng món của mẫu này?', 'Thay'))) layMau(id); }); }
    if (du.san.length) { mau = du.mau.find((m) => m.id === du.mauChon) || null; du.san.forEach((x) => them(mon.has(x.id) ? x.id : null, x)); } else if (du.mauChon) layMau(du.mauChon);
    tinh(); if (!ds.length && matchMedia('(min-width: 901px)').matches) o.focus();
    goiY(o, $('[data-goi]', sf), timHang(du.mon), (m) => dongHang(m, m.gia == null ? '' : tien(Math.round(m.gia)), `Còn: ${tien(con(m))}`), (m) => { o.value = ''; them(m.id); });
    goiY(e.khach, $('[data-goi-khach]', sf), (q) => (q.length < 2 ? [] : du.khach.filter((k) => bo(k.ten).includes(bo(q)) || String(k.dt).includes(q)).slice(0, 8)), (k) => hai(k.ten, k.dt, ''), (k) => { e.khach.value = k.ten; e.dt.value = k.dt || ''; e.dc.value = k.dc || ''; if (k.tinh) e.tinh.value = k.tinh; });
    $('[data-mon-moi]', sf).addEventListener('click', () => { const t = o.value.trim(); o.value = ''; them(null, t ? { ten: t, sl: 1 } : null); if (t) ds.at(-1).dv.focus(); });
    e.gia.addEventListener('input', () => { giaTay = !!e.gia.value; }); sf.addEventListener('input', tinh); sf.addEventListener('change', tinh);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'F3') { ev.preventDefault(); o.focus(); } });
    sf.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); if (ev.target.closest('tbody')) o.focus(); } });
    const sai = (don) => {
      if (!ds.length) return [o, 'Chọn món cho giỏ quà.']; const t = ds.find((l) => l.ten && !l.ten.value.trim()); if (t) return [t.ten, 'Gõ tên món.'];
      const s = ds.find((l) => !so(l.sl.value) || so(l.sl.value) > 1000); if (s) return [s.sl, 'Ghi số lượng từ 1 đến 1000.'];
      if (don && !so(e.sl.value)) return [e.sl, 'Ghi số giỏ.']; if (don && !e.ngay.value) return [e.ngay, 'Chọn ngày giao.'];
      if (!e.ten.value.trim()) return [e.ten, 'Đặt tên cho set quà.']; if (so(e.gia.value) < 1000) return [e.gia, 'Ghi giá bán 1 giỏ.']; return null;
    };
    $('[data-tao-don]', sf).addEventListener('click', () => { const x = sai(true); if (x) { baoLoi(...x); return; } const n = so(e.sl.value); chu('[data-tom-tat]', `${tien(n)} giỏ × ${e.gia.value} = ${tien(n * so(e.gia.value))}`); $('#set-don').showModal(); });
    sf.addEventListener('submit', (ev) => {
      const don = ev.submitter?.value !== 'mau'; const x = sai(don) || (don && !e.khach.value.trim() ? [e.khach, 'Ghi tên khách.'] : don && so(e.dt.value) === 0 ? [e.dt, 'Ghi số điện thoại.'] : null);
      if (x) { ev.preventDefault(); baoLoi(...x); return; }
      e.data.value = JSON.stringify(ds.map((l) => ({ id: l.id, ten: l.ten?.value || '', dv: l.dv?.value || '', sl: l.sl.value }))); setTimeout(() => sf.querySelectorAll('[type=submit]').forEach((b) => { b.disabled = true; }));
    });
  }

  /* ---------- Công thức hộp ---------- */
  const cf = $('form[data-cong-thuc]');
  if (cf) {
    const body = $('[data-dong]', cf); const dong = new Map(); const o = $('[data-tim]', cf);
    const tinh = () => {
      let t = 0; let thieu = false;
      for (const d of dong.values()) { const g = so(d.sl.value) * (d.m.gia || 0); if (d.m.gia == null) thieu = true; d.tt.textContent = d.m.gia == null ? '--' : tien(Math.round(g)); t += g; }
      $('[data-tien]', cf).textContent = tien(Math.round(t)); $('[data-von]', cf).textContent = thieu ? '--' : tien(Math.round(t) + so(cf.elements.cong.value)); $('[data-thieu-gia]', cf).hidden = !thieu; $('[data-trong]', cf).hidden = dong.size > 0;
    };
    const them = (m, n) => {
      const co = dong.get(m.id); if (co) { co.sl.focus(); co.sl.select(); return; }
      const sl = el('input', { inputMode: 'numeric', value: n || 1, ariaLabel: `Số lượng ${m.ten} trong 1 hộp` }); const tt = el('td', { className: 'r' }); const xoa = el('button', { type: 'button', className: 'xoa', textContent: '×', ariaLabel: `Bỏ ${m.ten}` });
      const chon = m.cac ? el('select', { className: 'chon-mau', ariaLabel: `Màu của ${m.ten}` }, el('option', { value: '', textContent: 'Chọn màu' }), ...m.cac.map((x) => el('option', { value: x.id, textContent: x.mau }))) : null;
      const tr = el('tr', {}, el('td', {}, m.ten, el('small', { textContent: [m.ma, m.dv].filter(Boolean).join(' · ') }), ...(chon ? [chon] : [])), el('td', {}, sl), el('td', { className: 'r', textContent: m.gia == null ? 'chưa có' : tien(Math.round(m.gia)) }), tt, el('td', {}, xoa));
      chon?.addEventListener('change', () => { const x = du.mon.find((y) => y.id === Number(chon.value)); if (!x) return; const da = dong.get(x.id); const n1 = so(sl.value) || 1; dong.delete(m.id); if (da) da.sl.value = so(da.sl.value) + n1; else { them(x, n1); tr.before(dong.get(x.id).tr); } tr.remove(); tinh(); }); // giỏ ghi tên chung: chọn màu là đổi sang đúng mã của màu
      body.append(tr); dong.set(m.id, { m, sl, tt, tr }); xoa.addEventListener('click', () => { dong.delete(m.id); tr.remove(); tinh(); }); if (!n) { sl.focus(); sl.select(); } tinh();
    };
    du.ds.forEach((x) => { const m = du.mon.find((y) => y.id === x.id); if (m) them(m, x.sl); }); tinh();
    document.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); o.focus(); } });
    goiY(o, $('[data-goi]', cf), timHang(du.mon), (m) => dongHang(m, m.gia == null ? '' : tien(Math.round(m.gia)), ''), (m) => { o.value = ''; them(m); });
    cf.addEventListener('input', tinh); cf.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('tbody')) { e.preventDefault(); o.focus(); } });
    cf.addEventListener('submit', (e) => {
      const xau = [...dong.values()].find((d) => !so(d.sl.value) || so(d.sl.value) > 1000);
      if (xau) { e.preventDefault(); baoLoi(xau.sl, 'Ghi số lượng từ 1 đến 1000.'); return; }
      if (!dong.size && !cf.dataset.dongY) { e.preventDefault(); hoiLai('Lưu công thức trống? Mẫu này sẽ không trừ món lẻ nữa.', 'Lưu').then((x) => { if (x) { cf.dataset.dongY = '1'; cf.requestSubmit(); } }); return; } delete cf.dataset.dongY;
      cf.elements.data.value = JSON.stringify([...dong].map(([id, d]) => ({ id, sl: d.sl.value }))); $('[type=submit]', cf).disabled = true;
    });
  }

  /* ---------- Đóng hộp ---------- */
  const df = $('form[data-dong-hop]');
  if (df) {
    const body = $('[data-dong]', df);
    // Cùng cách chọn lô với src/lib/dong-hop.js: hạn gần dùng trước, không đủ hạn thì bỏ qua
    const tinh = () => {
      const n = so(df.elements.sl.value); const tu = df.elements.han_tu.value; let tong = 0; let thieuGia = false; let thieu = 0; body.replaceChildren();
      for (const m of du.ct.mon) {
        const can = m.sl * n; const co = m.lo.filter((l) => !l.han || l.han >= tu); const kho = co.reduce((t, l) => t + l.ton, 0); let con = can;
        for (const l of co) { const lay = Math.min(con, l.ton); con -= lay; if (lay && l.gia == null) thieuGia = true; tong += lay * (l.gia || 0); }
        if (con && m.gia == null) thieuGia = true; tong += con * (m.gia || 0); if (con) thieu++;
        body.append(el('tr', {}, el('td', {}, m.ten), el('td', { className: 'r', textContent: `${m.sl} ${m.dv}` }), el('td', { className: 'r', textContent: tien(can) }), el('td', { className: 'r', textContent: tien(kho) }), el('td', { className: 'r' }, el('b', { className: con ? 'do' : 'la', textContent: !n ? '' : con ? tien(con) : 'Đủ' }))));
      }
      const von = n ? Math.round(tong / n) + du.ct.cong : 0; $('[data-von]', df).textContent = thieuGia ? '--' : tien(von); $('[data-tong]', df).textContent = thieuGia ? '--' : tien(von * n);
      const p = $('[data-loi]', df); p.hidden = !(thieu && n); p.textContent = `Còn thiếu ${thieu} món, mua thêm rồi mới đóng đủ ${tien(n)} hộp.`;
      return { n, thieu };
    };
    df.addEventListener('input', tinh); tinh();
    df.addEventListener('submit', (e) => { const r = tinh(); if (!r.n || r.thieu) { e.preventDefault(); baoLoi(df.elements.sl, r.n ? 'Chưa đủ món cho số hộp này.' : 'Ghi số hộp.'); return; } $('[type=submit]', df).disabled = true; });
  }

  /* ---------- Trả hàng ---------- */
  const th = $('form[data-tra]');
  if (th) {
    const o = [...th.querySelectorAll('[data-tra-sl]')];
    const tinh = () => {
      const ds = du.dong.map((d) => { const i = o.find((x) => Number(x.dataset.traSl) === d.id); const sl = Math.min(d.con, so(i.value)); if (so(i.value) > d.con) i.value = d.con; return { ...d, sl }; });
      // Cùng cách tính với src/lib/tra-hang.js: trả hết thì lấy đúng số tiền còn lại, không lệch do làm tròn
      const hang = ds.every((d) => d.sl === d.con) ? du.conTien : Math.min(du.conTien, Math.round(ds.reduce((t, d) => t + d.sl * d.gia, 0) * du.tiLe));
      const tra = Math.max(0, hang - so(th.elements.phi.value)); const hoan = Math.max(0, tra - du.no);
      $('[data-hang]', th).textContent = tien(hang); $('[data-tru]', th).textContent = tien(tra - hoan); $('[data-hoan]', th).textContent = tien(hoan);
      return Object.assign(ds.filter((d) => d.sl), { hang });
    };
    th.addEventListener('input', tinh); o.forEach((i) => i.addEventListener('focus', () => i.select())); tinh();
    th.addEventListener('submit', (e) => {
      const ds = tinh(); if (!ds.length) { e.preventDefault(); const i = o.find((x) => !x.disabled); if (i) baoLoi(i, 'Ghi số lượng khách trả.'); return; }
      if (so(th.elements.phi.value) > ds.hang) { e.preventDefault(); baoLoi(th.elements.phi, 'Phí lớn hơn tiền hàng trả.'); return; }
      th.elements.data.value = JSON.stringify(ds.map((d) => ({ id: d.id, sl: d.sl }))); $('[type=submit]', th).disabled = true;
    });
  }

  /* ---------- Bảng thả xuống, chia trang, chọn cột, tích nhiều dòng (danh sách hàng hóa, phiếu nhập) ---------- */
  const mayTinh = () => matchMedia('(min-width: 901px)').matches;
  const dongNoi = (tru) => document.querySelectorAll('.o-noi:not([hidden])').forEach((n) => { if (n === tru || n.closest('.bo-loc')) return; n.hidden = true; n.previousElementSibling?.setAttribute('aria-expanded', false); });
  document.addEventListener('click', (e) => {
    const nut = e.target.closest?.('[data-mo-o]'); if (!nut) { if (!e.target.closest?.('.o-noi, dialog')) dongNoi(); return; } if (nut.closest('.bo-loc')) return;
    const n = nut.parentElement.querySelector('.o-noi'); const mo = n.hidden; dongNoi(); if (!mo) return; n.hidden = false; nut.setAttribute('aria-expanded', true); const r = nut.getBoundingClientRect(); const rong = document.documentElement.clientWidth; const phai = n.dataset.ben === 'phai';
    if (n.dataset.ben === 'duoi' && nut.closest('.loc')) n.style.width = `${Math.max(r.width, 250)}px`; const w = n.offsetWidth; const h = n.offsetHeight;
    n.style.left = `${Math.max(8, Math.min(phai ? r.right + 10 : nut.closest('.loc') ? r.left : r.right - w, rong - w - 8))}px`; n.style.top = `${Math.max(8, Math.min(phai ? r.top - 8 : r.bottom + 6, innerHeight - h - 8))}px`; $('input[type=search]', n)?.focus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dongNoi(); }); addEventListener('scroll', () => { if (mayTinh()) dongNoi(); }, { passive: true });
  const apNgay = $('[data-ap-ngay]'); if (apNgay) { const h = apNgay.closest('.o-noi'); const di = () => { const [a, b] = ['tu', 'den'].map((x) => $(`[name=${x}]`, h)); if (!a.value && !b.value) { baoLoi(a, 'Chọn ngày cần xem.'); return; } $('[value=tuy]', h).checked = true; $('#loc').submit(); }; apNgay.addEventListener('click', di); h.addEventListener('change', (e) => { if (e.target.type === 'date') $('[value=tuy]', h).checked = true; }); }
  const gomTt = $('form[data-gom-mac]'); gomTt?.addEventListener('formdata', (e) => { const x = e.formData.getAll('tt').join('.'); if (!x || x === gomTt.dataset.gomMac) e.formData.delete('tt'); else e.formData.set('tt', x); for (const [k, v] of [...e.formData]) if (!v) e.formData.delete(k); });
  // Nhóm hàng: tích nhiều nhóm rồi Áp dụng
  const dsNhom = $('[data-ds-nhom]');
  if (dsNhom) {
    const o = [...dsNhom.querySelectorAll('[data-nhom]')]; const het = $('[data-ca-nhom]'); const dat = () => { const n = o.filter((x) => x.checked).length; het.checked = o.length > 0 && n === o.length; het.indeterminate = n > 0 && n < o.length; }; dat();
    het.addEventListener('change', () => { o.forEach((x) => { if (!x.closest('div').hidden) x.checked = het.checked; }); dat(); }); dsNhom.addEventListener('change', dat); $('#loc').addEventListener('reset', () => setTimeout(dat));
    $('[data-tim-nhom]').addEventListener('input', (e) => o.forEach((x) => { x.closest('div').hidden = !bo(x.value).includes(bo(e.target.value.trim())); })); $('[data-ap-nhom]').addEventListener('click', () => $('#loc').submit());
    $('#loc').addEventListener('formdata', (e) => { const x = o.filter((y) => y.checked).map((y) => y.value); if (x.length && x.length < o.length) e.formData.set('nhom', x.join('|')); else e.formData.delete('nhom'); for (const [k, v] of [...e.formData]) if (!v) e.formData.delete(k); });
    const hop = $('#nhom-hang'); const mo = (cu) => { const f = $('form', hop); f.elements.cu.value = cu; f.elements.ten.value = cu; f.elements.ve.value = location.pathname + location.search; $('h2', hop).textContent = cu ? 'Đổi tên nhóm hàng' : 'Tạo nhóm hàng'; hop.showModal(); f.elements.ten.select(); };
    document.addEventListener('click', (e) => { if (e.target.closest('[data-tao-nhom]')) mo(''); const x = e.target.closest('[data-sua-nhom]'); if (x) mo(x.dataset.suaNhom); });
  }
  // Cột nào hiện, cột nào ẩn: máy nhớ lại lựa chọn
  const bangCot = $('[data-bang-cot]');
  if (bangCot) {
    const k = `cot-${bangCot.dataset.bangCot}`; let luu = {}; try { luu = JSON.parse(localStorage.getItem(k)) || {}; } catch (_) { /* dùng mặc định */ }
    document.querySelectorAll('[data-cot]').forEach((x) => { const dat = () => bangCot.classList.toggle(`an-${x.dataset.cot}`, !x.checked); if (x.dataset.cot in luu) x.checked = !!luu[x.dataset.cot]; dat(); x.addEventListener('change', () => { if (x.checked === (x.dataset.mac === '1')) delete luu[x.dataset.cot]; else luu[x.dataset.cot] = x.checked ? 1 : 0; dat(); try { localStorage.setItem(k, JSON.stringify(luu)); } catch (_) { /* máy không cho lưu */ } }); });
  }
  // Điện thoại: bấm viên Giá bán để đổi sang Giá vốn
  const doiGia = $('[data-doi-gia]'); if (doiGia) { const ds = $('[data-gia-dt]'); const dat = (x) => { ds.dataset.giaDt = x; $('span', doiGia).textContent = x === 'von' ? 'Giá vốn' : 'Giá bán'; }; let nho = null; try { nho = localStorage.getItem('gia-dt'); } catch (_) { /* bỏ qua */ } dat(nho || ds.dataset.giaDt); doiGia.addEventListener('click', () => { const x = ds.dataset.giaDt === 'von' ? 'ban' : 'von'; dat(x); try { localStorage.setItem('gia-dt', x); } catch (_) { /* bỏ qua */ } }); }
  // Chia trang trên máy tính: dòng nào cũng có sẵn, chỉ hiện từng trang
  const chan = $('[data-chan-trang]'); const bangCanh = $('[data-canh]');
  if (chan && bangCanh) {
    const oSo = $('[data-so-dong]', chan); const oTrang = $('[data-trang-so]', chan); const than = $('tbody', bangCanh); const nut = Object.fromEntries([...chan.querySelectorAll('[data-ve]')].map((b) => [b.dataset.ve, b])); let tong = null; let trang = Math.max(1, Number(new URLSearchParams(location.search).get('trang')) || 1);
    try { const x = localStorage.getItem('so-dong'); if (x && [...oSo.options].some((y) => y.value === x)) oSo.value = x; } catch (_) { /* bỏ qua */ }
    const chia = (giu) => {
      const ds = [...than.querySelectorAll('tr[data-h]')].filter((x) => !x.hidden); const n = Number(oSo.value); const cuoi = Math.max(1, Math.ceil(ds.length / n)); trang = Math.min(Math.max(1, trang), cuoi); const tu = (trang - 1) * n; ds.forEach((x, i) => x.classList.toggle('ngoai-trang', i < tu || i >= tu + n));
      than.querySelectorAll('.dong-ct').forEach((x) => { const cha = x.previousElementSibling; if (cha.classList.contains('ngoai-trang')) { cha.classList.remove('mo-ra'); x.remove(); } }); const gan = $('[data-gan]', than); if (gan) { const sau = ds.filter((x) => gan.compareDocumentPosition(x) & 4); gan.classList.toggle('ngoai-trang', !sau.some((x) => !x.classList.contains('ngoai-trang'))); }
      oTrang.value = trang; nut.dau.disabled = nut.lui.disabled = trang === 1; nut.toi.disabled = nut.cuoi.disabled = trang === cuoi; const ma = tong ? tong.ma : Number(chan.dataset.ma) || 0; const so1 = tong ? tong.n : ds.length;
      $('[data-chu-trang]', chan).textContent = ds.length ? `${fmt.format(tu + 1)} - ${fmt.format(Math.min(tu + n, ds.length))} trong ${fmt.format(Math.max(so1, ds.length))} ${chan.dataset.ten}${ma > so1 ? ` (${fmt.format(ma)} mã hàng)` : ''}` : `0 ${chan.dataset.ten}`; chan.hidden = !ds.length;
      if (giu) { const u = new URL(location.href); if (trang > 1) u.searchParams.set('trang', trang); else u.searchParams.delete('trang'); history.replaceState(null, '', u); const y = bangCanh.getBoundingClientRect().top; if (y < 0) scrollBy({ top: y - 110 }); } bangCanh.dispatchEvent(new Event('doi-trang'));
    };
    bangCanh.addEventListener('doi-dong', (e) => { tong = e.detail; trang = 1; chia(); }); oSo.addEventListener('change', () => { try { localStorage.setItem('so-dong', oSo.value); } catch (_) { /* bỏ qua */ } trang = 1; chia(true); });
    chan.addEventListener('click', (e) => { const b = e.target.closest('[data-ve]'); if (!b) return; const n = [...than.querySelectorAll('tr[data-h]')].filter((x) => !x.hidden).length; trang = { dau: 1, lui: trang - 1, toi: trang + 1, cuoi: Math.ceil(n / Number(oSo.value)) }[b.dataset.ve]; chia(true); });
    oTrang.addEventListener('change', () => { trang = so(oTrang.value) || 1; chia(true); }); oTrang.addEventListener('focus', () => oTrang.select()); if (duTim) { const g = JSON.parse(duTim.textContent); const q = $('[data-tim-hang]').value.trim(); if (!q) tong = { n: g.ds.length, ma: g.ds.reduce((t, x) => t + (x[6] || 1), 0) }; } chia();
  }
  // Tích nhiều dòng: thanh nút phía trên đổi thành các việc làm được với những dòng đó
  const daChon = $('[data-da-chon]');
  if (daChon && bangCanh) {
    const oDong = () => [...bangCanh.querySelectorAll('[data-chon-dong]')]; const het = $('[data-chon-het]', bangCanh); const viec = $('[data-viec-chon]'); const thuong = $('[data-viec-thuong]'); const goc = [...viec.querySelectorAll('a[data-ids]')].map((a) => [a, a.getAttribute('href')]); const thay = (x) => { const tr = x.closest('tr'); return !tr.hidden && !tr.classList.contains('ngoai-trang'); }; const chon = () => oDong().filter((x) => x.checked);
    const dat = () => {
      const c = chon(); const t = oDong().filter(thay); const n = t.filter((x) => x.checked).length; het.checked = t.length > 0 && n === t.length; het.indeterminate = n > 0 && n < t.length; oDong().forEach((x) => x.closest('tr').classList.toggle('dang-chon', x.checked)); daChon.hidden = viec.hidden = !c.length; thuong.hidden = !!c.length; $('b', daChon).textContent = fmt.format(c.length);
      for (const [a, u] of goc) { const y = new URL(u, location.href); if (a.dataset.ids === 'nhap') y.searchParams.set('sp', c.flatMap((x) => (x.dataset.cac ? x.dataset.cac.split(',') : [x.value])).join(',')); else y.searchParams.set('ids', c.map((x) => x.value).join(',')); a.href = y.pathname + y.search; }
    };
    bangCanh.addEventListener('change', (e) => { if (e.target === het) oDong().filter(thay).forEach((x) => { x.checked = het.checked; }); if (e.target.matches('[data-chon-dong], [data-chon-het]')) dat(); }); bangCanh.addEventListener('doi-trang', dat); bangCanh.addEventListener('doi-dong', () => { oDong().forEach((x) => { if (x.closest('tr').hidden) x.checked = false; }); dat(); });
    $('[data-bo-chon]', daChon).addEventListener('click', () => { oDong().forEach((x) => { x.checked = false; }); dat(); }); dat(); // quay lại trang mà trình duyệt còn nhớ ô đã tích
    const gui = (v, nhom) => { const f = $('#nhieu'); f.elements.ids.value = chon().map((x) => x.value).join(','); f.elements.viec.value = v; f.elements.nhom.value = nhom || ''; f.elements.ve.value = location.pathname + location.search; f.submit(); };
    const HOI = { ngung: (n) => [`Ngừng kinh doanh ${n} hàng? Hàng không hiện khi bán và nhập nữa, sổ sách giữ nguyên.`, 'Ngừng kinh doanh'], ban: (n) => [`Cho bán lại ${n} hàng?`, 'Đồng ý'], xoa: (n) => [`Xóa ${n} hàng? Xóa rồi không lấy lại được. Hàng đã có giao dịch thì được giữ lại.`, 'Xóa'] };
    document.addEventListener('click', async (e) => { const b = e.target.closest('[data-nhieu]'); if (!b || !$('#nhieu')) return; const n = chon().length; if (n && await hoiLai(...HOI[b.dataset.nhieu](n))) gui(b.dataset.nhieu); });
    $('form[data-doi-nhom]')?.addEventListener('submit', (e) => { e.preventDefault(); gui('nhom', e.target.elements.nhom.value.trim()); });
  }
  document.addEventListener('input', (e) => { const o = e.target.closest?.('[data-tim-cot]'); if (!o) return; const b = o.closest('table'); const loc = [...b.querySelectorAll('[data-tim-cot]')].map((x) => [Number(x.dataset.timCot), bo(x.value.trim())]); [...b.tBodies[0].rows].forEach((r) => { r.hidden = !loc.every(([i, q]) => !q || bo(r.cells[i].textContent).includes(q)); }); });
  // Việc làm ngay trong dòng mở ra (xóa, ngừng bán, nhóm): xong thì về đúng danh sách đang lọc
  document.addEventListener('submit', (e) => { const v = e.target.elements?.ve; if (v && ['/hang-hoa', '/nhap-hang'].includes(location.pathname)) v.value = location.pathname + location.search; }, true);

  /* ---------- Hộp Tạo, Sửa hàng hóa mở ngay trên trang đang đứng ---------- */
  /** u: trang thêm hoặc sửa hàng. xong(id, ten): gọi sau mỗi lần lưu; không có thì đóng hộp và tải lại trang. */
  async function moHopHang(u, xong, ten = '', daCo = 0) {
    if ($('#hop-hang')) return; let goc; try { const r = await fetch(u); goc = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('#f-hang'); if (!r.ok || !goc) throw new Error('không có hộp'); } catch (_) { location.href = u; return; }
    const f = document.importNode(goc, true); const dong = el('button', { type: 'button', className: 'dong-x', textContent: '×', ariaLabel: 'Đóng, không lưu' }); const h = el('dialog', { id: 'hop-hang', className: 'hop hop-hang f-hang f-kiot' }, el('header', {}, el('h2', { textContent: f.dataset.ten }), dong), f); let daLuu = daCo; let tiep = false; const moi = !/\/\d+$/.test(f.action);
    $('[data-bo-qua-hop]', f).hidden = false; const luuThem = $('[data-luu-them]', f); if (luuThem && !xong) luuThem.hidden = false; document.body.append(h); ganForm(h); h.showModal(); const oTen = f.elements.name; if (ten) { oTen.value = ten; oTen.dispatchEvent(new Event('input')); } oTen.focus(); let goc0 = new URLSearchParams(new FormData(f)).toString();
    const thoi = async () => { if (new URLSearchParams(new FormData(f)).toString() !== goc0 && !await hoiLai('Đóng hộp này? Những gì vừa ghi chưa được lưu.', 'Đóng')) return; h.close(); }; dong.addEventListener('click', thoi); $('[data-bo-qua-hop]', f).addEventListener('click', thoi); h.addEventListener('cancel', (e) => { if (e.target === h) { e.preventDefault(); thoi(); } });
    h.addEventListener('close', (e) => { if (e.target !== h) return; h.remove(); if (!daLuu || xong || tiep) return; const u1 = new URL(location.href); if (moi && u1.searchParams.has('trang')) { u1.searchParams.delete('trang'); location.replace(u1); } else location.reload(); });
    f.addEventListener('submit', async (e) => {
      if (e.defaultPrevented) return; e.preventDefault(); const them = e.submitter?.name === 'lam'; const loi = $('[data-loi-form]', f); loi.hidden = true; const nut = [...f.querySelectorAll('[type=submit]')]; nut.forEach((b) => { b.disabled = true; });
      try {
        const r = await fetch(f.action, { method: 'POST', headers: { 'x-hop': them || xong ? '1' : '2' }, body: new URLSearchParams(new FormData(f)) }); if (r.redirected) { location.reload(); return; } const k = await r.json().catch(() => ({ loi: 'Chưa lưu được, thử lại.' }));
        if (!r.ok) { loi.textContent = k.loi || 'Chưa lưu được, thử lại.'; loi.hidden = false; loi.scrollIntoView({ block: 'nearest' }); return; } daLuu++; await window.caches?.delete('trang');
        if (xong) { h.close(); xong(k.id, k.ten, k.cac); } else if (them) { tiep = true; h.close(); h.remove(); await moHopHang(u, xong, '', 1); baoNoi(`Đã lưu ${k.ten}.`); } else h.close();
      } catch (_) { loi.textContent = 'Mất mạng, chưa lưu được. Kiểm tra mạng rồi bấm lại.'; loi.hidden = false; } finally { nut.forEach((b) => { b.disabled = false; }); }
    });
  }
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[data-hop-hang]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !mayTinh()) return; e.preventDefault(); moHopHang(a.href); });
  ganForm(document);

  /* ---------- Bán hàng ---------- */
  const f = $('form[data-ban]');
  if (!f) return;
  const KHO = `quan-ly-ban-hang-${du.uid}`; // mỗi người một ngăn, dùng chung máy không thấy đơn đang gõ của nhau
  try { const cu = du.chu && localStorage.getItem('quan-ly-ban-hang'); if (cu) { if (!localStorage.getItem(KHO)) localStorage.setItem(KHO, cu); localStorage.removeItem('quan-ly-ban-hang'); } } catch (_) { /* trình duyệt chặn lưu */ }
  const theoId = new Map(du.hang.map((h) => [h.id, h]));
  const moi = (n) => ({ tab: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, n, kieu: 'ban', bangGia: 'si', cach: 'bank', che: 'nhanh', hang: [], ten: '', dt: '', ngay: du.homNay, tinh: 'Hà Nội', dc: '', ghiChu: '', giam: '', ship: '', tra: '', du: true });
  let st; try { st = JSON.parse(localStorage.getItem(KHO)); } catch (_) { /* trình duyệt chặn lưu */ }
  if (!st || !Array.isArray(st.ds)) st = { ds: [], chon: 0 };
  if (f.dataset.xong) st.ds = st.ds.filter((d) => d.tab !== f.dataset.xong);
  if (!st.ds.length) st.ds = [moi(1)];
  st.chon = Math.min(Math.max(0, st.chon || 0), st.ds.length - 1);
  // Bấm "Bán hàng" ở trang khách: điền sẵn khách đó, không đè lên đơn đang gõ dở
  const kh = new URLSearchParams(location.search).get('khach'); const chonKh = kh && du.khach.find((k) => k.key === kh);
  if (chonKh) { if (st.ds[st.chon].hang.length || st.ds[st.chon].ten || st.ds[st.chon].dt) { st.ds.push(moi(Math.max(0, ...st.ds.map((z) => z.n)) + 1)); st.chon = st.ds.length - 1; } Object.assign(st.ds[st.chon], { ten: chonKh.ten, dt: chonKh.dt, dc: chonKh.dc || '', tinh: chonKh.tinh || 'Hà Nội' }); }
  if (kh) history.replaceState(null, '', location.pathname);
  if (f.dataset.xong) history.replaceState(null, '', location.pathname); // tải lại trang không báo "đã lưu" lần nữa
  const d = () => st.ds[st.chon];
  const luu = () => { try { localStorage.setItem(KHO, JSON.stringify(st)); } catch (_) { /* bỏ qua */ } };
  const o = (k) => $(`[data-f="${k}"]`, f);
  const loi = (m) => { const p = $('[data-loi]', f); p.textContent = m || ''; p.hidden = !m; if (m) p.scrollIntoView({ block: 'nearest' }); };
  const tongSl = () => d().hang.reduce((t, l) => t + l.sl, 0);
  const giaChuan = (h, q) => (d().bangGia === 'si' && ((q >= 100 && h.t100) || (q >= 50 && h.t50) || (q >= 10 && h.t10))) || h.le;
  // Đổi số lượng → giá sỉ nhảy theo mức của cả đơn; dòng đã sửa giá tay giữ nguyên
  const apGia = () => { const q = tongSl(); for (const l of d().hang) if (l.id !== 'khac' && !l.tay && theoId.has(l.id)) l.gia = giaChuan(theoId.get(l.id), q); };
  const tong = () => { const hang = d().hang.reduce((t, l) => t + l.sl * l.gia, 0); return { hang, can: Math.max(0, hang - so(d().giam) + so(d().ship)) }; };

  /* Điện thoại, theo app KiotViet: bước 1 chọn hàng trong danh sách, bước 2 giỏ hàng và thanh toán */
  const dt = matchMedia('(max-width: 900px)'); let buoc = 'chon';
  const sang = (b) => { buoc = b; f.dataset.buoc = b; scrollTo(0, 0); };
  const timDs = TimHang.tao(du.hang); const nhanGan = el('p', { className: 'gan-giong', textContent: 'Gần giống' });
  const hangDt = new Map(); // giữ nguyên từng dòng, chỉ đổi số, để ảnh không nháy
  const dongDt = (h) => {
    if (hangDt.has(h.id)) return hangDt.get(h.id);
    const doi = (n) => { const l = d().hang.find((z) => z.id === h.id); if (!l) return them(h); l.sl += n; if (l.sl < 1) d().hang.splice(d().hang.indexOf(l), 1); return veHang(); };
    const b = el('button', { type: 'button', className: 'bh-mon' }, anhHang(h, 40), el('span', {}, el('b', { textContent: h.ten }), el('small', {}, h.ma, ...(h.con == null ? [] : [el('em', { className: h.con > 0 ? 'tag' : 'tag do', textContent: `Tồn: ${h.con}` })])), el('strong', { textContent: tien(h.le) }))); b.addEventListener('click', () => doi(1));
    const nut = (t, n, a) => { const e = el('button', { type: 'button', textContent: t, ariaLabel: `${a} ${h.ten}` }); e.addEventListener('click', () => doi(n)); return e; };
    const bot = nut('−', -1, 'Bớt'); const so1 = el('b'); const r = el('div', {}, b, el('div', { className: 'bh-sl' }, bot, so1, nut('+', 1, 'Thêm')));
    r.dat = (n) => { r.className = n ? 'co' : ''; bot.hidden = so1.hidden = !n; so1.textContent = fmt.format(n); }; hangDt.set(h.id, r); return r;
  };
  function veDs() {
    if (!dt.matches) return; const q = $('[data-tim]', f).value.trim(); const co = new Map(d().hang.map((l) => [l.id, l.sl])); const x = q ? timDs(q) : { khop: du.hang, gan: [] };
    const ds = [...x.khop, ...x.gan].map((h) => { const r = dongDt(h); r.dat(co.get(h.id) || 0); return r; }); if (x.gan.length) ds.splice(x.khop.length, 0, nhanGan); const box = $('[data-bh-ds]', f);
    if (!ds.length) box.replaceChildren(el('p', { className: 'trong', textContent: 'Không thấy hàng nào khớp.' })); else if (ds.length !== box.children.length || ds.some((r, i) => r !== box.children[i])) box.replaceChildren(...ds);
  }

  function veTien() {
    const x = d(); apGia(); const t = tong();
    if (x.du) x.tra = t.can ? fmt.format(t.can) : '';
    if (document.activeElement !== o('tra')) o('tra').value = x.tra;
    f.querySelectorAll('[data-sl]').forEach((e) => { e.textContent = fmt.format(tongSl()); }); f.querySelectorAll('[data-hang-tien]').forEach((e) => { e.textContent = tien(t.hang); }); $('[data-can]', f).textContent = tien(t.can);
    $('[data-bh-gio]', f).hidden = !x.hang.length; $('[data-bh-sl]', f).textContent = `${fmt.format(tongSl())} hộp`; $('[data-bh-tien]', f).textContent = tien(t.hang);
    $('[data-con]', f).textContent = tien(Math.max(0, t.can - so(x.tra))); $('[data-ma-qr]', f).hidden = !du.ck || x.cach !== 'bank' || !so(x.tra);
    f.querySelectorAll('.mon').forEach((m, i) => { const l = x.hang[i]; const g = $('[data-gia]', m); if (document.activeElement !== g) g.value = fmt.format(l.gia); $('b[data-tt]', m).textContent = fmt.format(l.gia * l.sl); });
    luu();
  }
  function veHang() {
    veDs(); const box = $('[data-dong]', f); box.replaceChildren();
    d().hang.forEach((l, i) => {
      const h = theoId.get(l.id);
      const ten = el('div', { className: 'ten' });
      if (l.id === 'khac') { const n = el('input', { value: l.ten, placeholder: 'Tên hàng, VD: Hộp đỏ 5 món in logo', maxLength: 200, ariaLabel: 'Tên hàng' }); n.addEventListener('input', () => { l.ten = n.value; luu(); }); ten.append(n); }
      else ten.append(l.ten, el('small', { textContent: h && h.con != null ? `Tồn: ${h.con}` : '' }));
      const sl = el('input', { inputMode: 'numeric', value: l.sl, ariaLabel: `Số lượng ${l.ten}` });
      const dat = (n) => { l.sl = Math.max(1, Math.min(10000, n)); if (document.activeElement !== sl) sl.value = l.sl; veTien(); };
      sl.addEventListener('input', () => dat(so(sl.value) || 1)); sl.addEventListener('blur', () => { sl.value = l.sl; }); sl.addEventListener('focus', () => sl.select());
      const nut = (t, n, a) => { const b = el('button', { type: 'button', textContent: t, ariaLabel: a }); b.addEventListener('click', () => dat(l.sl + n)); return b; };
      const gia = el('input', { className: 'so', inputMode: 'numeric', value: fmt.format(l.gia), ariaLabel: `Đơn giá ${l.ten}` }); gia.dataset.gia = ''; gia.dataset.tienO = '';
      gia.addEventListener('input', () => { l.gia = so(gia.value); l.tay = true; veTien(); });
      const tt = el('b'); tt.dataset.tt = '';
      const xoa = el('button', { type: 'button', className: 'xoa', ariaLabel: `Bỏ ${l.ten || 'dòng này'}` }); xoa.innerHTML = '<svg class="ic"><use href="#i-trash"/></svg>'; xoa.addEventListener('click', () => { d().hang.splice(i, 1); veHang(); });
      const m = el('div', { className: l.id === 'khac' ? 'mon khac' : 'mon' }, el('span', { className: 'stt', textContent: i + 1 }), xoa, el('span', { className: 'ma', textContent: h ? h.ma : '' }), ten, el('div', { className: 'sl' }, nut('−', -1, 'Bớt 1'), sl, nut('+', 1, 'Thêm 1')), el('div', { className: 'gia' }, gia), tt);
      if (l.id === 'khac') { const v = el('input', { inputMode: 'numeric', value: l.von || '', placeholder: 'để tính lãi' }); v.dataset.tienO = ''; v.addEventListener('input', () => { l.von = v.value; luu(); }); m.append(el('label', { className: 'von' }, 'Giá nhập', v)); }
      box.append(m);
    });
    if (!d().hang.length) {
      const p = el('div', { className: 'trong gio-trong' }, el('b', { textContent: 'Chưa có hàng nào' }), el('span', { textContent: 'Gõ tên hoặc mã hàng ở ô tìm phía trên.' }));
      if (dt.matches) p.lastChild.textContent = 'Bấm Chọn thêm hàng ở phía trên.'; else if (d().che === 'nhanh') { const b = el('button', { type: 'button', className: 'nut vien', textContent: 'Chọn từ danh sách hàng' }); b.addEventListener('click', () => { d().che = 'thuong'; ve(); $('.chon-hang', f).scrollIntoView({ block: 'nearest' }); }); p.append(b); }
      box.append(p);
    }
    veTien();
  }
  function veKhach() {
    const s = String(d().dt || '').replace(/\D/g, ''); const k = s.length > 8 && du.khach.find((x) => String(x.dt).replace(/\D/g, '') === s);
    const p = $('[data-no]', f); p.hidden = !(k && k.no); if (k && k.no) p.textContent = `Khách đang nợ ${tien(k.no)} từ đơn trước`;
  }
  function ve() {
    const x = d(); const tabs = $('[data-tabs]', f); tabs.replaceChildren();
    st.ds.forEach((t, i) => {
      const s = el('span', { className: i === st.chon ? 'chon' : '' }); const b = el('button', { type: 'button', textContent: `${t.kieu === 'dat' ? 'Đặt hàng' : 'Hóa đơn'} ${t.n}` }); b.addEventListener('click', () => { st.chon = i; ve(); if (dt.matches && buoc === 'gio' && !d().hang.length) $('[data-buoc-lui]', f).click(); });
      const c = el('button', { type: 'button', textContent: '×', ariaLabel: `Đóng hóa đơn ${t.n}` });
      c.addEventListener('click', async () => { if (t.hang.length && !await hoiLai(`Bỏ hóa đơn ${t.n}? Hàng đang chọn sẽ mất.`, 'Bỏ hóa đơn')) return; st.ds.splice(i, 1); if (!st.ds.length) st.ds = [moi(1)]; if (i < st.chon || st.chon >= st.ds.length) st.chon = Math.max(0, st.chon - 1); ve(); });
      s.append(b, c); tabs.append(s);
    });
    const t = el('button', { type: 'button', textContent: '+', ariaLabel: 'Thêm hóa đơn' }); t.addEventListener('click', () => { st.ds.push(moi(Math.max(0, ...st.ds.map((z) => z.n)) + 1)); st.chon = st.ds.length - 1; ve(); }); tabs.append(t); const so2 = $('[data-so-hd]', f); so2.hidden = st.ds.length < 2; so2.textContent = st.ds.length;
    for (const k of ['ten', 'dt', 'ngay', 'tinh', 'dc', 'ghiChu', 'giam', 'ship', 'tra']) o(k).value = x[k];
    if (dt.matches && x.che === 'thuong') x.che = 'nhanh'; if (!['nhanh', 'thuong', 'giao'].includes(x.che)) x.che = x.kieu === 'dat' ? 'giao' : 'nhanh';
    f.dataset.cheDo = x.che; f.classList.remove('mo-tra'); $(`[data-cho="${x.che}"]`, f).append($('[data-khach]', f));
    f.querySelectorAll('[data-che]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.che === x.che));
    f.querySelectorAll('[data-cach]').forEach((r) => { r.checked = r.value === x.cach; });
    $('[data-tra-ten]', f).textContent = x.kieu === 'dat' ? 'Khách đặt cọc' : 'Khách thanh toán'; $('[data-luu]', f).textContent = x.kieu === 'dat' ? 'ĐẶT HÀNG' : 'THANH TOÁN'; const bg = $('[data-banggia]', f); bg.value = x.bangGia; $('[data-ten-gia]', f).textContent = bg.selectedOptions[0]?.textContent || ''; $('[data-ten-khach]', f).textContent = x.ten || 'Khách lẻ';
    loi(''); veKhach(); veHang();
  }
  const them = (h) => { const co = d().hang.find((l) => l.id === h.id); if (co) co.sl += 1; else d().hang.push({ id: h.id, ten: h.ten, sl: 1, gia: h.le }); veHang(); };

  const tim = $('[data-tim]', f);
  goiY(tim, $('[data-goi]', f), timHang(du.hang), (h) => dongHang(h, tien(h.le), h.con == null ? '' : `Tồn: ${h.con}`), (h) => { tim.value = ''; them(h); });
  if (dt.matches) { tim.placeholder = 'Theo mã, tên hàng'; o('ten').placeholder = 'Tìm hoặc gõ tên khách'; } tim.addEventListener('input', () => { if (dt.matches) veDs(); }); dt.addEventListener('change', () => ve());
  const sangGio = () => { sang('gio'); history.pushState({ gio: 1 }, ''); }; $('[data-buoc-gio]', f).addEventListener('click', sangGio);
  $('[data-toi-khach]', f).addEventListener('click', () => { sangGio(); o('ten').focus(); }); $('[data-khac-dt]', f).addEventListener('click', () => { $('[data-khac]', f).click(); sangGio(); $('.mon.khac:last-child input', f)?.focus(); });
  $('[data-mo-hd]', f).addEventListener('click', () => {
    const dl = el('dialog', { className: 'tam', tabIndex: -1, autofocus: true }); const nut = (t, chon, lam) => { const n = el('button', { type: 'button', textContent: t }); if (chon) n.setAttribute('aria-current', 'true'); n.addEventListener('click', () => { dl.close(); lam(); }); return n; }; const tab = $('[data-tabs]', f); const ten = (t) => `${t.kieu === 'dat' ? 'Đặt hàng' : 'Hóa đơn'} ${t.n}${t.hang.length ? ` (${fmt.format(t.hang.reduce((x, l) => x + l.sl, 0))} hộp)` : ''}`;
    dl.append(el('div', {}, el('h2', { textContent: 'Hóa đơn đang mở' }), ...st.ds.map((t, i) => nut(ten(t), i === st.chon, () => { st.chon = i; ve(); })), nut('Thêm hóa đơn mới', false, () => tab.lastElementChild.click()), ...(st.ds.length > 1 || d().hang.length ? [nut(`Bỏ ${ten(d()).toLowerCase()}`, false, () => tab.children[st.chon].lastElementChild.click())] : [])));
    dl.addEventListener('close', () => dl.remove()); document.body.append(dl); dl.showModal(); dl.focus();
  });
  $('[data-mo-gia]', f).addEventListener('click', () => {
    const bg = $('[data-banggia]', f); const dl = el('dialog', { className: 'tam', tabIndex: -1, autofocus: true }, el('div', {}, el('h2', { textContent: 'Bảng giá' }), ...[...bg.options].map((x) => { const n = el('button', { type: 'button', textContent: x.textContent }); if (x.value === bg.value) n.setAttribute('aria-current', 'true'); n.addEventListener('click', () => { dl.close(); bg.value = x.value; bg.dispatchEvent(new Event('change', { bubbles: true })); $('[data-ten-gia]', f).textContent = x.textContent; }); return n; })));
    dl.addEventListener('close', () => dl.remove()); document.body.append(dl); dl.showModal(); dl.focus();
  }); $('[data-buoc-lui]', f).addEventListener('click', () => { if (history.state?.gio) history.back(); else sang('chon'); }); addEventListener('popstate', () => sang(history.state?.gio ? 'gio' : 'chon')); sang(history.state?.gio && d().hang.length ? 'gio' : 'chon');
  goiY(o('ten'), $('[data-goi-khach]', f), (q) => (q.length < 2 ? [] : du.khach.filter((k) => bo(k.ten).includes(bo(q)) || String(k.dt).includes(q)).slice(0, 8)), (k) => hai(k.ten, k.dt, k.no ? `Nợ ${tien(k.no)}` : ''), (k) => { Object.assign(d(), { ten: k.ten, dt: k.dt, dc: k.dc || '', tinh: k.tinh || 'Hà Nội' }); ve(); });
  // Lưới hàng 18 mẫu một trang như Kiot
  let trang = 0; const soTrang = Math.max(1, Math.ceil(du.hang.length / 18));
  const veLuoi = () => {
    const box = $('[data-luoi]', f); box.replaceChildren(); $('[data-trang]', f).textContent = `${trang + 1}/${soTrang}`;
    du.hang.slice(trang * 18, trang * 18 + 18).forEach((h) => { const b = el('button', { type: 'button', title: h.ten }, h.anh ? el('img', { src: `/media/${h.anh}`, alt: '' }) : el('i'), el('span', {}, h.ten, el('b', { textContent: tien(h.le) }))); b.addEventListener('click', () => them(h)); box.append(b); });
  };
  f.querySelectorAll('[data-lat]').forEach((b) => b.addEventListener('click', () => { trang = (trang + Number(b.dataset.lat) + soTrang) % soTrang; veLuoi(); })); veLuoi();
  const gio = () => { $('[data-gio]', f).textContent = new Date().toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }; gio(); setInterval(gio, 30000);
  $('[data-mo]', f).addEventListener('click', () => { f.classList.add('mo-tra'); o('tra').focus(); });
  f.querySelectorAll('[data-dong-tra]').forEach((b) => b.addEventListener('click', () => f.classList.remove('mo-tra')));
  f.querySelectorAll('[data-f]').forEach((i) => i.addEventListener('input', () => { const k = i.dataset.f; d()[k] = i.value; if (k === 'tra') d().du = false; if (k === 'dt') veKhach(); if (k === 'ten') $('[data-ten-khach]', f).textContent = i.value || 'Khách lẻ'; veTien(); }));
  f.querySelectorAll('[data-che]').forEach((b) => b.addEventListener('click', () => { const x = d(); const kieu = b.dataset.che === 'giao' ? 'dat' : 'ban'; x.che = b.dataset.che; if (x.kieu !== kieu) { x.kieu = kieu; x.du = kieu === 'ban'; if (!x.du) x.tra = ''; } ve(); }));
  f.querySelectorAll('button[data-tra]').forEach((b) => b.addEventListener('click', () => { const x = d(); const p = Number(b.dataset.tra); x.du = p === 100; const n = Math.round(tong().can * p / 100); x.tra = n ? fmt.format(n) : ''; o('tra').value = x.tra; veTien(); }));
  f.querySelectorAll('[data-cach]').forEach((r) => r.addEventListener('change', () => { d().cach = r.value; veTien(); }));
  // Khách quét trả ngay tại quầy, đúng số đang ghi ở ô Khách thanh toán
  $('[data-ma-qr]', f).addEventListener('click', () => {
    const x = d(); const n = so(x.tra); const dong = el('button', { type: 'button', className: 'nut', textContent: 'Đóng' });
    const h = el('dialog', { className: 'hop qr-to' }, el('div', { className: 'o-hop' }, el('h2', { textContent: `Khách chuyển ${tien(n)}` }), el('img', { className: 'ca', src: `/ban-hang/qr?tien=${n}&nd=${encodeURIComponent(x.dt || x.ten)}`, alt: `Mã QR chuyển ${tien(n)}`, width: 300, height: 300 }), el('p', { className: 'ca' }, el('b', { textContent: `${du.ck.nganHang} ${du.ck.so}` }), el('br'), du.ck.ten), el('div', { className: 'nut-duoi' }, dong)));
    dong.addEventListener('click', () => h.close()); h.addEventListener('close', () => h.remove()); document.body.append(h); h.showModal(); dong.focus();
  });
  $('#ban-xong')?.showModal();
  $('[data-banggia]', f).addEventListener('change', (e) => { d().bangGia = e.target.value; d().hang.forEach((l) => { l.tay = false; }); veHang(); });
  $('[data-khac]', f).addEventListener('click', () => { d().hang.push({ id: 'khac', ten: '', sl: 1, gia: 0, von: '' }); veHang(); $('.mon:last-child .ten input', f).focus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F3') { e.preventDefault(); tim.focus(); } if (e.key === 'F4') { e.preventDefault(); o('ten').focus(); } if (e.key === 'F9') { e.preventDefault(); if (d().che === 'thuong' && !f.classList.contains('mo-tra')) $('[data-mo]', f).click(); else f.requestSubmit(); } if (e.key === 'Escape') f.classList.remove('mo-tra');
    if (e.key === 'Enter' && e.target.matches('.quay input')) e.preventDefault(); // Enter trong ô không được tự thanh toán
  });
  f.addEventListener('submit', (e) => {
    const x = d(); const t = tong(); const tra = so(x.tra);
    const m = !x.hang.length ? 'Chưa chọn hàng nào.' : x.hang.some((l) => l.id === 'khac' && !l.ten.trim()) ? 'Gõ tên cho dòng "Hàng khác".' : x.hang.some((l) => l.gia < 1000) ? 'Có dòng chưa có đơn giá.'
      : so(x.giam) > t.hang ? 'Giảm giá nhiều hơn tiền hàng.' : tra > t.can ? 'Tiền khách trả nhiều hơn số cần trả.' : (x.kieu === 'dat' || tra < t.can) && (!x.ten.trim() || !x.dt.trim()) ? 'Đặt hàng hoặc còn nợ thì cần tên và số điện thoại khách.' : '';
    if (m || $('[data-luu]', f).disabled) { e.preventDefault(); return loi(m); }
    f.elements.data.value = JSON.stringify(x); $('[data-luu]', f).disabled = true; luu();
  });
  ve();

})();
