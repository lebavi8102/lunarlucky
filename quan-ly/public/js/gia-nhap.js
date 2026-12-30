/** Điền giá nhập: gõ xong sang ô khác là tự lưu, không có nút Lưu. Lưu lần lượt từng món để không đè nhau. */
(() => {
  const tr = document.querySelector('[data-gia-nhap]'); if (!tr) return;
  const $ = (s, o = tr) => o.querySelector(s); const ds = [...tr.querySelectorAll('.gn-m')]; const so = (v) => String(v).replace(/\D/g, ''); const tien = (n) => new Intl.NumberFormat('en-US').format(Number(n)); const o = (m) => $('input', m);
  let hang = Promise.resolve(); let cho = 0;
  const bao = (m, chu, kieu = '', ...nut) => { const p = $('.gn-bao', m); p.textContent = chu; p.className = `gn-bao ${kieu}`; p.append(...nut); };
  const dem = () => { const con = ds.filter((m) => m.dataset.gia === undefined).length; const roi = Number(tr.dataset.tong) - con; $('[data-gn-roi]').textContent = tien(roi); $('progress').value = roi; $('[data-gn-het]').hidden = !!con; };
  const gui = async (m, v) => {
    if (v === m.dataset.gia) return; m.classList.remove('loi'); m.classList.add('dang');
    try {
      let r; try { r = await fetch(`/gia-nhap/${m.dataset.id}`, { method: 'POST', keepalive: true, headers: { 'x-csrf-token': tr.dataset.csrf }, body: new URLSearchParams({ gia: v }) }); } catch (_) { throw new Error('Mất mạng, chưa lưu.'); }
      if (r.redirected) { location.reload(); return; } const k = await r.json().catch(() => ({})); if (!r.ok) throw new Error(k.error || 'Chưa lưu được.');
      m.dataset.gia = v; m.classList.add('roi'); bao(m, Number(m.dataset.le) && Number(v) > Number(m.dataset.le) ? `Đã lưu. Cao hơn giá lẻ ${tien(m.dataset.le)}, anh chị xem lại.` : '', 'nhac'); dem();
    } catch (e) { const lai = document.createElement('button'); lai.type = 'button'; lai.className = 'lk'; lai.textContent = 'Lưu lại'; lai.onclick = () => luu(m); m.classList.add('loi'); bao(m, `${e.message} `, 'do', lai); } finally { m.classList.remove('dang'); }
  };
  const luu = (m) => {
    const v = so(o(m).value); if (!v) { if (m.dataset.gia) o(m).value = tien(m.dataset.gia); return; }
    if (Number(v) > 0 && Number(v) < 1000) { const n = Number(v) * 1000; const nut = document.createElement('button'); nut.type = 'button'; nut.className = 'lk'; nut.textContent = `Ghi ${tien(n)}`; nut.onclick = () => { o(m).value = tien(n); luu(m); }; bao(m, 'Gõ đủ số tiền. ', 'do', nut); return; }
    if (!m.classList.contains('loi')) bao(m, ''); cho++; hang = hang.then(() => gui(m, v)).finally(() => { cho--; });
  };
  const tiep = (m) => { const hien = ds.filter((x) => !x.hidden); const sau = [...hien.slice(hien.indexOf(m) + 1), ...hien].find((x) => x !== m && !so(o(x).value)); if (sau) { o(sau).focus({ preventScroll: true }); sau.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } else o(m).blur(); };
  for (const m of ds) {
    o(m).addEventListener('blur', () => luu(m)); o(m).addEventListener('focus', () => o(m).select());
    o(m).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); tiep(m); } });
    $('.gn-goi', m)?.addEventListener('click', (e) => { o(m).value = tien(e.currentTarget.dataset.gia); luu(m); });
  }
  const oTim = $('[data-gn-tim]'); if (oTim) { const tim = TimHang.tao(ds, (m) => ({ ten: m.dataset.ten, ma: m.dataset.ma, nhom: '' })); oTim.addEventListener('input', () => { const q = oTim.value.trim(); const k = q && new Set(tim(q).khop); ds.forEach((m) => { m.hidden = !!k && !k.has(m); }); $('[data-gn-khong]').hidden = !k || !!k.size; }); }
  addEventListener('beforeunload', (e) => { const f = document.activeElement?.closest?.('.gn-m'); if (f) luu(f); if (cho) e.preventDefault(); });
})();
