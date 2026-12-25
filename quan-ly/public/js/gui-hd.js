/* Vẽ hóa đơn thành ảnh ngay trên máy để gửi khách. Điện thoại: mở bảng chia sẻ (Zalo, tin nhắn). Máy tính: chép ảnh rồi dán vào Zalo. */
const RONG = 1080; const LE = 64; const P = RONG - LE;
const DO = '#3b0a10'; const DO2 = '#7a1622'; const VANG = '#d8b878'; const CHU = '#231b17'; const PHU = '#6d6158'; const VIEN = '#e8dfd0'; const KEM = '#faf6ef';
const so = (n) => new Intl.NumberFormat('en-US').format(n);
const f = (dam, co, ho = 'Plus Jakarta Sans') => `${dam} ${co}px "${ho}", Arial, sans-serif`;
const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const LOGO = ['M9.500 3.600c3.200-.5 7.600-.6 12-.2l-.2.8c-2.400.2-4 .9-4.400 2.600V30.500c0 2.200 1.400 3.400 4 3.400h5.400c-1.600.9-4.200 1.400-7.400 1.400H6.200c1.800-.6 3.600-1.800 4-3.600V7.500c-.2-1.600-1-2.600-2.600-3Z', 'M21.200 13.200c3-.4 7-.5 11.200-.1l-.2.8c-2.200.2-3.700.9-4 2.400v24.300c0 1.600 1.100 2.400 3 2.400h4.400c4 0 6.800-2.700 8.600-7.200l.6.2c-.8 5-3.600 8.600-8.600 8.600H18.400c1.600-.6 3-1.600 3.400-3.200V17.200c-.2-1.600-.9-2.600-2.400-3Z', 'M5.400 33.800c7.600-7.600 17.400-12.200 26.400-10.400 3.200.7 5.600 2.400 6.600 5-2-1.800-4.600-2.800-7.600-2.900-8.400-.3-17.200 3.800-25.400 8.300Z'];

/** Xếp nội dung từ trên xuống; that = false thì chỉ đo chiều cao */
function ve(x, h, qr, that) {
  let y = 0; const chu = (s, cx, cy, font, mau, canh = 'left') => { x.font = font; x.fillStyle = mau; x.textAlign = canh; if (that) x.fillText(s, cx, cy); };
  const xuongDong = (s, rong, font) => { x.font = font; const ra = ['']; for (const w of String(s).split(/\s+/)) { const t = ra.at(-1) ? `${ra.at(-1)} ${w}` : w; if (x.measureText(t).width > rong && ra.at(-1)) ra.push(w); else ra[ra.length - 1] = t; } return ra; };
  const khung = (a, b, r, c, mau) => { if (that) { x.fillStyle = mau; x.fillRect(a, b, r, c); } }; const ke = (cy, mau = VIEN) => khung(LE, cy, P - LE, 2, mau);
  khung(0, 0, RONG, 156, DO); khung(0, 156, RONG, 5, VANG);
  if (that) { x.save(); x.translate(LE - 8, 28); x.scale(2.1, 2.1); x.fillStyle = VANG; LOGO.forEach((d) => x.fill(new Path2D(d))); x.restore(); }
  chu('LUNAR LUCKY', LE + 108, 84, f(700, 42, 'Lexend'), VANG); chu('Quà Tết cao cấp', LE + 108, 122, f(500, 25), '#e9dcc6'); chu(h.ma, P, 80, f(700, 38, 'Lexend'), '#fff', 'right'); chu(h.ngay, P, 120, f(500, 27), '#e9dcc6', 'right');
  y = 252; chu(h.tieuDe, RONG / 2, y, f(700, 50, 'Lexend'), DO, 'center'); y += h.huy ? 46 : 0; if (h.huy) chu('Đơn đã hủy', RONG / 2, y, f(700, 30), DO2, 'center');
  y += 78; for (const d of xuongDong(h.khach, P - LE, f(700, 38))) { chu(d, LE, y, f(700, 38), CHU); y += 48; }
  for (const s of [h.dt, h.dc, h.giao && `Ngày giao: ${h.giao}`].filter(Boolean)) for (const d of xuongDong(s, P - LE, f(500, 30))) { chu(d, LE, y, f(500, 30), PHU); y += 42; }
  y += 4; ke(y, VANG); y += 8;
  for (const i of h.hang) { const ds = xuongDong(i.ten, P - LE - 270, f(700, 32)); let b = y + 46; chu(so(i.tien), P, b, f(700, 34), CHU, 'right'); for (const d of ds) { chu(d, LE, b, f(700, 32), CHU); b += 43; } chu(`${so(i.sl)} × ${so(i.gia)}`, LE, b, f(500, 29), PHU); y = b + 22; ke(y); }
  y += 14; for (const [t, n] of h.dong) { y += 46; chu(t, LE, y, f(500, 31), PHU); chu(so(n), P, y, f(600, 31), CHU, 'right'); }
  y += 30; khung(LE, y, P - LE, 96, DO); chu('Tổng cộng', LE + 28, y + 60, f(700, 34), '#f8ecd6'); chu(`${so(h.tong)} đ`, P - 28, y + 63, f(700, 46, 'Lexend'), '#fff', 'right'); y += 96;
  y += 46; for (const d of xuongDong(`Bằng chữ: ${h.chu}.`, P - LE, f(500, 28))) { chu(d, LE, y, f(500, 28), PHU); y += 39; }
  if (h.conNo) { y += 14; chu('Đã thanh toán', LE, y, f(500, 32), PHU); chu(so(h.daThu), P, y, f(600, 32), CHU, 'right'); y += 58; chu('Còn lại', LE, y, f(700, 38), DO2); chu(`${so(h.conNo)} đ`, P, y, f(700, 46, 'Lexend'), DO2, 'right'); y += 20; } else if (!h.huy) { y += 2; khung(LE, y, P - LE, 78, '#e9f5ec'); chu('Đã thanh toán đủ', RONG / 2, y + 51, f(700, 34), '#1c5a2c', 'center'); y += 78; }
  if (h.ck && qr) {
    y += 26; khung(LE, y, P - LE, 372, KEM); if (that) { x.strokeStyle = VANG; x.lineWidth = 2; x.strokeRect(LE + 1, y + 1, P - LE - 2, 370); x.drawImage(qr, LE + 24, y + 24, 324, 324); }
    const a = LE + 380; let b = y + 72; chu('Quét mã để chuyển khoản', a, b, f(700, 33), DO); b += 58; chu(h.ck.nganHang, a, b, f(600, 31), CHU); b += 56; chu(h.ck.so, a, b, f(700, 44, 'Lexend'), CHU); b += 46; for (const d of xuongDong(h.ck.ten, P - a - 20, f(600, 27)).slice(0, 2)) { chu(d, a, b, f(600, 27), CHU); b += 36; } chu(`Nội dung: ${h.ck.nd}`, a, b + 8, f(500, 28), PHU); y += 372;
  }
  y += 66; chu(`Cảm ơn quý khách! ${[h.shop.sdt, h.shop.web].filter(Boolean).join('  |  ')}`, RONG / 2, y, f(500, 27), PHU, 'center'); return y + 44;
}
const anhTu = (src) => new Promise((ok, hong) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => hong(new Error('không có mã QR')); i.src = src; });

export async function taoAnh(id) {
  const r = await fetch(`/hoa-don/${id}/in?du-lieu=1`, { cache: 'no-store' }); if (!r.ok) throw new Error('Không lấy được hóa đơn.');
  const h = await r.json(); const mau = 'Hộp quà Tết Ấẩẫậđ 0123';
  const [qr] = await Promise.all([h.ck ? anhTu(h.ck.qr).catch(() => null) : null, ...[f(700, 40, 'Lexend'), f(500, 30), f(600, 30), f(700, 30)].map((x) => document.fonts.load(x, mau).catch(() => null))]);
  const c = el('canvas', { width: RONG, height: 10 }); c.height = Math.ceil(ve(c.getContext('2d'), h, qr, false)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); ve(x, h, qr, true);
  const b = await new Promise((ok) => { c.toBlob(ok, 'image/png'); }); return { h, file: new File([b], `${h.ma}.png`, { type: 'image/png' }) };
}

export default async function moGui(id, baoNoi) {
  const { h, file } = await taoAnh(id); const url = URL.createObjectURL(file); const dt = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] });
  const dong = el('button', { type: 'button', className: 'nut xam', textContent: 'Đóng' }); const tai = el('a', { className: 'nut xam', href: url, download: file.name, textContent: 'Tải ảnh' }); const gui = el('button', { type: 'button', className: 'nut', textContent: dt ? 'Gửi cho khách' : 'Chép ảnh' });
  const d = el('dialog', { className: 'hop gui-hd' }, el('h2', { textContent: `Gửi hóa đơn ${h.ma}` }), el('div', { className: 'anh-hd', tabIndex: 0 }, el('img', { src: url, alt: `Hóa đơn ${h.ma}, ${h.khach}, tổng ${so(h.tong)}${h.conNo ? `, còn lại ${so(h.conNo)}` : ', đã thanh toán đủ'}` })), el('div', { className: 'nut-duoi' }, dong, ...(dt ? [] : [tai]), gui));
  dong.addEventListener('click', () => d.close()); d.addEventListener('close', () => { d.remove(); URL.revokeObjectURL(url); document.querySelector('#ban-xong[open] [autofocus]')?.focus(); }); // gửi xong, Enter là sang đơn mới
  gui.addEventListener('click', async () => {
    try {
      if (dt) { await navigator.share({ files: [file] }); d.close(); return; }
      await Promise.race([navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]), new Promise((_, hong) => { setTimeout(() => hong(new Error('chờ lâu quá')), 3000); })]); d.close(); baoNoi('Đã chép ảnh. Mở Zalo, bấm Ctrl+V để gửi.');
    } catch (e) { if (e.name !== 'AbortError') { tai.click(); baoNoi('Máy không cho chép ảnh. Ảnh đã tải về, mở mục Tải xuống để gửi.'); } }
  });
  document.body.append(d); d.showModal(); gui.focus();
}
