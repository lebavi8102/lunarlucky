/** Tìm hàng khi đang gõ: không cần đúng dấu, đúng thứ tự từ; có thêm hàng gần giống. Máy chủ (trang Hàng hóa) dùng chung file này. */
((noi, lam) => { if (typeof module === 'object' && module.exports) module.exports = lam(); else noi.TimHang = lam(); })(globalThis, () => {
  const bo = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // Một món nhiều cách viết: sô cô la, socola, chocolate, choco; cafe, cà phê
  const chuan = (s) => bo(s).replace(/\b(?:so ?co ?la|choco(?:la(?:te?)?)?)/g, 'socola').replace(/\b(?:cafe|caphe|coffee)\b/g, 'ca phe');
  /** Gõ sai một chữ cái (từ dài thì hai) vẫn nhận ra. */
  const gan = (a, b) => {
    const cho = a.length > 7 ? 2 : 1; if (a.length < 4 || Math.abs(a.length - b.length) > cho) return false;
    let d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const m = [i]; for (let j = 1; j <= b.length; j++) m[j] = Math.min(d[j] + 1, m[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = m; }
    return d[b.length] <= cho;
  };
  /** ds: danh sách hàng; lay(h) → { ten, ma, nhom }. Trả về hàm tìm: chữ đang gõ → { khop, gan }. */
  const tao = (ds, lay = (h) => h) => {
    const kho = ds.map((h, i) => { const { ten, ma, nhom } = lay(h); const t = `${bo(ten)} | ${chuan(ten)}`; return { h, i, goc: String(ten || '').normalize('NFC').toLowerCase(), ten: chuan(ten), ma: bo(ma), dau: ` ${t} ${bo(ma)}`, nhom: ` ${bo(nhom)}`, tu: t.split(' ') }; });
    return (chu) => {
      const cum = chuan(chu); const tu = [...new Set(cum.split(' ').filter(Boolean))]; if (!tu.length) return { khop: [], gan: [] };
      const goc = String(chu).normalize('NFC').trim().toLowerCase(); const co = new Map(); const diem = new Map(tu.map((t) => [t, new Map()]));
      for (const x of kho) {
        const ca = x.dau + x.nhom; for (const t of tu) if (ca.includes(t)) diem.get(t).set(x, 1);
        if (!tu.every((t) => x.dau.includes(t)) && !tu.every((t) => x.nhom.includes(t))) continue;
        const bac = x.ma && x.ma === bo(chu) ? 0 : x.ten.startsWith(cum) ? 1 : x.dau.includes(` ${cum}`) ? 2 : tu.every((t) => x.dau.includes(` ${t}`)) ? 3 : tu.every((t) => x.dau.includes(t)) ? 4 : 5;
        co.set(x, bac - (bac && x.goc.includes(goc) ? 0.5 : 0)); // gõ đủ dấu thì hàng đúng dấu đứng trước
      }
      const khop = [...co].sort((a, b) => a[1] - b[1] || a[0].i - b[0].i).map(([x]) => x.h);
      // Gần giống: trúng một phần chữ, tính theo từ hiếm ("bánh socola" → kẹo socola, không phải mọi loại bánh)
      const nang = new Map(); let tong = 0;
      for (const t of tu) {
        const m = diem.get(t); if (!m.size) for (const x of kho) if (x.tu.some((w) => gan(t, w))) m.set(x, 0.8);
        const w = t.length < 2 ? 0 : Math.log((kho.length + 1) / (m.size + 1)) + 0.1; tong += w; for (const [x, k] of m) if (!co.has(x)) nang.set(x, (nang.get(x) || 0) + w * k);
      }
      const nhat = Math.max(0, ...nang.values()); const muc = Math.max(nhat * 0.85, khop.length ? tong / 2 : 0);
      return { khop, gan: nhat ? [...nang].filter(([, d]) => d && d >= muc).sort((a, b) => b[1] - a[1] || a[0].i - b[0].i).slice(0, 8).map(([x]) => x.h) : [] };
    };
  };
  return { tao, chuan, gan };
});
