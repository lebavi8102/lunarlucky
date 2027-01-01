/**
 * Các câu trợ lý trả lời thêm (30/12/2026): lãi lỗ, thu chi, thuế, hàng bán chạy, giá, khách, việc hôm nay, tiền hàng trong kho, hàng đã nhập, chỉ chỗ bấm.
 * CHỈ ĐỌC. Số lấy bằng đúng hàm của trang Báo cáo, Sổ quỹ, Hàng hóa nên không lệch với các trang đó.
 */
const db = require('../db');
const kho = require('./kho'); const lo = require('./lo'); const dh = require('./dong-hop'); const quy = require('./so-quy'); const tt = require('./thu-tien'); const giaNhap = require('./gia-nhap'); const hangVe = require('./hang-ve');
const { giaTriTon } = require('./gia-tri-kho'); const { laNgay, ky } = require('./ky'); const { duoc } = require('./quyen'); const { ngayVN } = require('./ncc');
const { slugify, ymd, todayVN } = require('./format'); const { ORDER_STATUS } = require('./orders'); const { timTen } = require('./hieu');

const ngan = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
/** Khoảng ngày của câu hỏi: không nói gì thì tháng này; ngày chưa tới thì cắt ở hôm nay. ten: chữ đứng đầu câu trả lời. */
function kyCua(a) {
  const nay = todayVN(); let from = laNgay(a.tu) ? a.tu : ''; let to = laNgay(a.den) ? a.den : ''; if (!from && !to) ({ from, to } = ky('thang-nay', nay));
  if (!to || to > nay) to = nay; if (!from) from = `${to.slice(0, 4)}-01-01`; if (from > to) from = to; if (Date.parse(to) - Date.parse(from) > 731 * 86400000) from = new Date(Date.parse(to) - 731 * 86400000).toISOString().slice(0, 10);
  const la = (k) => { const x = ky(k, nay); return x.from === from && x.to === to; }; const cuoi = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const ten = la('hom-nay') ? 'Hôm nay' : la('hom-qua') ? 'Hôm qua' : from === to ? `Ngày ${ymd(from)}` : la('thang-nay') ? 'Tháng này' : la('thang-truoc') ? 'Tháng trước' : la('tuan-nay') ? 'Tuần này' : la('tuan-truoc') ? 'Tuần trước' : la('nam-nay') ? 'Năm nay' : from.endsWith('-01') && to === cuoi ? `Tháng ${Number(from.slice(5, 7))}/${from.slice(0, 4)}` : `Từ ${ngan(from)} đến ${ymd(to)}`;
  return { from, to, nay, ten, q: `tu=${from}&den=${to}` };
}
/** Tên khoản chi người ta hay nói → tên trong Sổ quỹ. */
const MUC = [[/ship|van chuyen|giao hang|cuoc/, 'van-chuyen'], [/quang cao|ads|facebook|\bfb\b|\bqc\b|zalo/, 'quang-cao'], [/luong|thuong/, 'luong'], [/nhan cong|tho/, 'nhan-cong'], [/bao bi|thiep/, 'bao-bi'], [/dien thoai|internet|\bmang\b|wifi/, 'internet'], [/mat bang|dien nuoc|tien dien|tien nuoc|thue nha/, 'mat-bang'], [/xang|di lai/, 'xang'], [/ke toan|phap ly/, 'ke-toan'], [/tiep khach|qua bieu/, 'tiep-khach'], [/thiet ke|hinh anh/, 'thiet-ke'], [/hosting|phan mem/, 'phan-mem'], [/ngan hang/, 'phi-ngan-hang'], [/nhap hang|tien hang/, 'nhap-hang'], [/thue/, 'thue']];

module.exports = ({ sl, money, chu, nguyen, theoTen, bang }) => {
  const dongTien = (ds) => bang([['', 0], ['', 1]], ds.filter(Boolean), ([ten, so, nho, href]) => ({ href, o: [ten, typeof so === 'number' ? sl(so) : so], ...(nho && { nho: [nho] }) }), { tom: true });
  /** Tìm hàng theo tên: đúng chữ trước, không có thì tìm như ô tìm hàng (sai một chữ vẫn ra). */
  const timMon = (ds, q) => { const x = theoTen(ds, q, (h) => h.name, () => ''); return x.length || !q ? x : timTen(ds, q); };

  async function laiLo(a) {
    const q = chu(a.ten); const ma = chu(a.ma).toUpperCase(); const tung = ['don', 'don_lo'].includes(a.xem);
    if (q || ma || tung) {
      const coNgay = laNgay(a.tu) || laNgay(a.den); const k = kyCua(a); const ngay = (o) => (o.status === 'completed' && o.completed_at ? ngayVN(o.completed_at) : o.delivery_date || ngayVN(o.created_at));
      const ds = await tt.gan(theoTen((await db('orders').orderBy('id', 'desc')).filter((o) => tt.tinh(o) && (!ma || String(o.code).toUpperCase().includes(ma)) && (!coNgay || (ngay(o) >= k.from && ngay(o) <= k.to))), q, (o) => o.customer_name));
      if (tung && !q && !ma) { // đơn nào lãi nhất, đơn nào lỗ: xếp theo lãi, đơn chưa đủ giá nhập đứng cuối
        const lo2 = a.xem === 'don_lo'; const co = ds.filter((o) => !o.thieuVon && (!lo2 || o.lai < 0)).sort((x, y) => (lo2 ? x.lai - y.lai : y.lai - x.lai)); const chua = ds.filter((o) => o.thieuVon); const trong = coNgay ? ` ${k.ten.toLowerCase()}` : ''; const het = lo2 ? co : [...co, ...chua]; const thieuG = chua.length ? `${chua.length} đơn thiếu giá nhập nên chưa biết lãi.` : '';
        const cau = !ds.length ? `Chưa có đơn nào${trong}.` : !co.length ? (lo2 ? `Không có đơn nào lỗ${trong}.` : `Chưa tính được đơn nào lãi nhất${trong}: đơn nào cũng thiếu giá nhập.`) : lo2 ? `${co.length} đơn đang lỗ${trong}, lỗ nhiều nhất là đơn của ${co[0].customer_name}: ${money(-co[0].lai)}.` : `Đơn lãi nhiều nhất${trong} là của ${co[0].customer_name}: ${money(co[0].lai)}.`;
        return { cau, ghi: co.length || lo2 ? thieuG : '', ...(het.length ? bang([['Đơn'], ['Bán', 1], ['Lãi', 1]], het, (x) => ({ href: `/don-hang/${x.id}`, o: [`${x.customer_name} · ${x.code}`, sl(x.doanhThu), x.thieuVon ? '?' : sl(x.lai)], nho: [ORDER_STATUS[x.status]] })) : {}), link: chua.length ? ['/gia-nhap', 'Điền giá nhập'] : ['/bao-cao', 'Xem Báo cáo'], nut: !!chua.length };
      }
      if (!ds.length) return { cau: `Không có đơn nào${q ? ` của "${q}"` : ` mã ${ma}`}${coNgay ? ` trong ${k.ten.toLowerCase()}` : ''}.` };
      const du = ds.filter((o) => !o.thieuVon); const lai = du.reduce((t, o) => t + o.lai, 0); const thieu = ds.length - du.length; const [o] = ds; const chuLai = (n) => `${n < 0 ? 'lỗ' : 'lãi'} ${money(Math.abs(n))}`;
      return { cau: ds.length === 1 ? (thieu ? `Đơn của ${o.customer_name} thiếu giá nhập nên chưa tính được lãi. Điền giá nhập là ra ngay.` : `Đơn của ${o.customer_name} ${chuLai(o.lai)}: bán ${money(o.doanhThu)}, vốn ${money(o.von)}${o.vat ? `, thuế ${money(o.thue)}` : ''}.`) : `${ds.length} đơn${q ? ` của "${q}"` : ''}${du.length ? ` ${chuLai(lai)}` : ''}${thieu ? `${du.length ? ', chưa kể ' : ', cả '}${thieu} đơn thiếu giá nhập` : ''}.`,
        ...bang([['Đơn'], ['Vốn', 1], ['Lãi', 1]], ds, (x) => ({ href: `/don-hang/${x.id}`, o: [`${x.customer_name} · ${x.code}`, x.thieuVon ? 'thiếu giá' : sl(x.von), x.thieuVon ? '?' : sl(x.lai)], nho: [`Bán ${sl(x.doanhThu)}${x.vat ? ` · Thuế ${sl(x.thue)}` : ''} · ${ORDER_STATUS[x.status]}`] })), link: thieu ? [ds.length === 1 ? `/gia-nhap?don=${o.id}` : '/gia-nhap', 'Điền giá nhập'] : ['/bao-cao', 'Xem Báo cáo'], nut: !!thieu };
    }
    const k = kyCua(a); const [bc, chi, bo, cho] = await Promise.all([tt.baoCao(k.from, k.to), db('expenses').whereBetween('spent_on', [k.from, k.to]).andWhere({ loai: 'chi_phi' }).sum({ n: 'amount' }).first().then((x) => Number(x.n) || 0), kho.monBo(k.from, k.to), k.to >= k.nay ? tt.chuaGiao() : []]);
    const con = bc.tong.lai - chi - bo; const lam = tt.congLai(cho); const { don } = bc.tong; const dangLam = cho.length ? `${cho.length} đơn đang làm, chưa giao` : '';
    const cau = a.xem === 'doanh_thu' ? (don ? `${k.ten} bán được ${money(bc.tong.doanhThu)}, ${don} đơn đã giao, ${sl(bc.tong.qty)} hộp.` : `${k.ten} chưa có đơn nào giao xong nên chưa tính doanh thu.${dangLam ? ` Đang có ${dangLam}, trị giá ${money(lam.doanhThu)}.` : ''}`)
      : bc.thieuVon ? `${k.ten} bán được ${money(bc.tong.doanhThu)} nhưng chưa chốt được lãi: ${bc.thieuVon === don ? (don === 1 ? 'đơn này' : `cả ${don} đơn`) : `${bc.thieuVon} trong ${don} đơn`} thiếu giá nhập.` : don ? `${k.ten} ${con < 0 ? 'lỗ' : 'lãi'} ${money(Math.abs(con))}, đã trừ hết chi phí.` : `${k.ten} chưa có đơn nào giao xong nên chưa có lãi.${chi ? ` Mới chi ${money(chi)} chi phí.` : ''}${dangLam ? ` Đang có ${dangLam}, tạm tính ${lam.thieu === cho.length ? 'chưa ra lãi vì thiếu giá nhập' : `lãi ${money(lam.lai)}`}.` : ''}`;
    return { cau,
      ...(don || chi || cho.length ? dongTien([don && ['Tiền bán', bc.tong.doanhThu, `${don} đơn đã giao`], don && ['Tiền vốn', bc.thieuVon ? 'thiếu giá' : -bc.tong.von], bc.tong.thue && ['Thuế VAT', -bc.tong.thue], chi && ['Chi phí', -chi], bo && ['Món xuất bỏ', -bo], (don || chi) && ['Còn lại', bc.thieuVon ? '?' : con], cho.length && ['Đơn đang làm, lãi tạm tính', lam.thieu === cho.length ? '?' : lam.lai, `${cho.length} đơn${lam.thieu ? (lam.thieu === cho.length ? ', chưa đủ giá nhập' : `, chưa tính ${lam.thieu} đơn thiếu giá nhập`) : ''}`]]) : {}), link: bc.thieuVon ? ['/gia-nhap', 'Điền giá nhập'] : [`/bao-cao?${k.q}`, 'Xem Báo cáo'], nut: !!bc.thieuVon };
  }

  async function thuChi(a) {
    const k = kyCua(a); const muc = chu(a.muc); const nguoi = chu(a.nguoi); const chieu = ['thu', 'chi'].includes(a.chieu) ? a.chieu : ''; const linkQ = ['/so-quy?ky=tuy&' + k.q, 'Xem Sổ quỹ']; // eslint-disable-line prefer-template
    if (a.xem === 'quy') {
      const [t, m, n] = await Promise.all(['', 'cash', 'bank'].map((q) => quy.soQuy({ from: k.nay, to: k.nay, quy: q })));
      return { cau: t.moc ? `Quỹ đang còn ${money(t.ton)}.` : `Sổ quỹ đang ghi ${money(t.ton)}, nhưng chưa khai số dư ban đầu nên chưa phải tiền thật đang có.`, ...dongTien([['Tiền mặt', m.ton], ['Ngân hàng', n.ton]]), link: t.moc ? ['/so-quy', 'Xem Sổ quỹ'] : ['/so-quy?mo=so-du', 'Khai số dư ban đầu'], nut: !t.moc };
    }
    const s = await quy.soQuy({ from: k.from, to: k.to }); const tong = (ds) => Math.abs(ds.reduce((t, x) => t + x.tien, 0)); const rieng = (ds) => { const t = tong(ds.filter((x) => x.quy === 'rieng')); return t ? `Trong đó ${money(t)} do người trong nhà bỏ tiền riêng.` : ''; };
    if (nguoi) { // một người trong nhà bỏ tiền riêng chi cho cửa hàng
      const ds = theoTen(s.rows.filter((x) => x.ung), nguoi, (x) => x.ung, () => ''); const ten = new Set(ds.map((x) => x.ung)).size === 1 ? ds[0].ung : `"${nguoi}"`; const bo = ds.filter((x) => x.nhom !== 'hoan_ung'); const tra = tong(ds.filter((x) => x.nhom === 'hoan_ung'));
      if (!ds.length) return { cau: `${k.ten} không có khoản nào ghi người chi là "${nguoi}".`, link: linkQ };
      return { cau: `${k.ten} ${ten} bỏ ra ${money(tong(bo))} chi cho cửa hàng, ${bo.length} khoản.`, ghi: tra ? `Đã trả lại ${money(tra)}.` : '', ...bang([['Khoản'], ['Số tiền', 1]], ds, (x) => ({ href: x.href, o: [x.nguoi || x.note || x.loai, sl(Math.abs(x.tien))], nho: [`${ngan(x.ngay)} · ${x.loai}`] })), link: linkQ };
    }
    if (muc) {
      const chiPhi = slugify(muc) === 'chi-phi'; const c = MUC.find(([r]) => r.test(slugify(muc).replace(/-/g, ' '))); const ra = s.rows.filter((x) => (chieu === 'thu' ? x.tien > 0 : x.tien < 0)); // tiền riêng vẫn là chi phí thật nên vẫn đếm
      let ds = chiPhi ? ra.filter((x) => String(x.nhom).startsWith('chi_phi|')) : c ? ra.filter((x) => slugify(x.loai).includes(c[1])) : []; if (!ds.length && !chiPhi) ds = theoTen(ra, muc, (x) => `${x.loai} ${x.nguoi} ${x.note || ''} ${x.ung || ''}`, () => '');
      if (!ds.length) return { cau: `${k.ten} không có khoản ${chieu || 'chi'} nào${chiPhi ? '' : ` về "${muc}"`}.`, link: linkQ };
      if (chiPhi) return { ...nhomLai(ds), cau: `${k.ten} hết ${money(tong(ds))} chi phí.`, ghi: rieng(ds), link: linkQ };
      const loai = new Set(ds.map((x) => x.loai)); const ten = loai.size === 1 ? [...loai][0] : `"${muc}"`;
      return { cau: `${k.ten} ${chieu === 'thu' ? 'thu' : 'chi'} ${money(tong(ds))} cho ${ten}, ${ds.length} khoản.`, ghi: rieng(ds), ...bang([['Khoản'], ['Số tiền', 1]], ds, (x) => ({ href: x.href, o: [x.nguoi || x.note || x.loai, sl(Math.abs(x.tien))], nho: [[ngan(x.ngay), x.nguoi && x.note].filter(Boolean).join(' · ')] })), link: linkQ };
    }
    const ngoai = s.rows.filter((x) => x.ngoai && chieu !== 'thu'); const trong = s.rows.filter((x) => !x.ngoai && (chieu === 'thu' ? x.tien > 0 : chieu === 'chi' ? x.tien < 0 : true));
    const cau = chieu === 'thu' ? `${k.ten} thu vào ${money(s.thu)}.` : chieu === 'chi' ? `${k.ten} chi ra ${money(-s.chi)}.` : `${k.ten} thu vào ${money(s.thu)}, chi ra ${money(-s.chi)}.`;
    return { cau, ghi: ngoai.length ? `Chưa gồm ${money(tong(ngoai))} chi bằng tiền riêng hoặc hàng chờ phiếu nhập.` : '', ...(trong.length ? nhomLai(trong) : {}), link: linkQ };
  }
  /** Gom các khoản cùng loại thành một dòng, tiền nhiều đứng trước. */
  function nhomLai(ds) { const m = new Map(); for (const x of ds) { const g = m.get(x.loai) || [x.loai, 0, 0]; g[1] += x.tien; g[2]++; m.set(x.loai, g); } return dongTien([...m.values()].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).map(([t, n, c]) => [t, n, `${c} khoản`])); }

  async function thue(a) {
    const k = kyCua(a); const [bc, cho] = await Promise.all([tt.baoCao(k.from, k.to), k.to >= k.nay ? tt.chuaGiao() : []]); const xong = bc.rows.filter((o) => o.vat); const lam = cho.filter((o) => o.vat); const cong = (ds, f) => Math.round(ds.reduce((t, o) => t + o.vat[f], 0)); const nop = cong(xong, 'nop');
    if (!xong.length && !lam.length) return { cau: `${k.ten} chưa có đơn nào xuất hóa đơn VAT nên chưa phải tính thuế.`, ghi: 'Đơn cần xuất hóa đơn thì mở đơn, bấm vào phần VAT rồi tích "Xuất hóa đơn VAT".', link: ['/don-hang', 'Mở Đơn hàng'] };
    return { cau: !xong.length ? `${k.ten} chưa giao xong đơn nào có xuất VAT. Các đơn đang làm tạm tính thuế ${money(cong(lam, 'nop'))}.` : nop >= 0 ? `${k.ten} tạm tính phải đóng ${money(nop)} thuế VAT: bán ra ${money(cong(xong, 'ra'))}, trừ mua vào ${money(cong(xong, 'vao'))}.` : `${k.ten} mua vào nhiều hơn bán ra ${money(-nop)} thuế VAT nên chưa phải đóng.`,
      ghi: 'Đây là số tạm tính theo từng đơn, kế toán chốt lại khi kê khai.', ...bang([['Đơn'], ['Bán ra', 1], ['Mua vào', 1], ['Đóng', 1]], [...xong, ...lam], (o) => ({ href: `/don-hang/${o.id}`, o: [`${o.customer_name} · ${o.code}`, sl(Math.round(o.vat.ra)), sl(Math.round(o.vat.vao)), sl(Math.round(o.vat.nop))], nho: [ORDER_STATUS[o.status]] })), link: [`/bao-cao?${k.q}`, 'Xem Báo cáo'] };
  }

  async function banChay(a) {
    const k = kyCua(a); const lay = nguyen(a.lay) || 0; let ds = (await tt.baoCao(k.from, k.to)).hang.filter((h) => h.qty > 0); let dau = k.ten; const giao = ds.length;
    if (!giao) { // chưa giao xong đơn nào: nói theo các đơn đang làm
      const cho = await tt.chuaGiao(); if (!cho.length) return { cau: `${k.ten} chưa bán được hàng nào.`, link: ['/bao-cao', 'Xem Báo cáo'] };
      const m = new Map(); for (const i of await db('order_items').whereIn('order_id', cho.map((o) => o.id)).select('name', 'qty', 'line_total')) { const h = m.get(i.name) || { ten: i.name, qty: 0, tien: 0 }; h.qty += Number(i.qty); h.tien += Number(i.line_total); m.set(i.name, h); } ds = [...m.values()]; dau = 'Trong các đơn đang làm';
    }
    ds.sort((x, y) => y.qty - x.qty || y.tien - x.tien); const [h] = ds; if (lay && lay < ds.length) ds = ds.slice(0, lay);
    return { cau: `${giao ? '' : `${k.ten} chưa giao xong đơn nào. `}${dau} bán nhiều nhất là ${h.ten}: ${sl(h.qty)} hộp, ${money(h.tien)}.`, ...bang([['Hàng'], ['Đã bán', 1], ['Tiền bán', 1]], ds, (x) => ({ o: [x.ten, sl(x.qty), sl(x.tien)] })), link: [`/bao-cao?${k.q}`, 'Xem Báo cáo'] };
  }

  async function giaHang(a, u) {
    const von = duoc(u, 'von');
    if (a.chua_gia === true) {
      if (!von) return { cau: 'Tài khoản của bạn chưa được xem giá nhập. Cần thì nhờ chủ cửa hàng mở quyền.' };
      const { rows, tong } = await giaNhap.danhSach(); if (!rows.length) return { cau: 'Món nào cũng đã có giá nhập.' };
      return { cau: `${rows.length} món chưa có giá nhập, trên tổng ${tong} món.`, ...bang([['Món'], ['Tồn', 1]], rows, (r) => ({ href: `/hang-hoa/${r.id}`, o: [r.ten, `${sl(r.ton)} ${r.dv}`.trim()], ...(r.khach.length && { nho: [`Đơn của ${r.khach.slice(0, 2).join(', ')} đang chờ giá`] }) })), link: ['/gia-nhap', 'Điền giá nhập'], nut: true };
    }
    const q = chu(a.ten); if (!q) return { cau: 'Bạn muốn xem giá món nào? Gõ thêm tên món, ví dụ: giá nhập hộp trống đồng.' };
    const ds = nha(timMon(await kho.bang({ goc: true }), q)); if (!ds.length) return { cau: `Không tìm thấy hàng nào tên "${q}".`, link: ['/hang-hoa', 'Xem hàng hóa'] };
    const gia = von ? await lo.gia() : null; const ct = von ? await dh.congThuc() : null; const vonCua = (h) => { if (!von) return null; const g = h.loai === 'mon' ? h.cac.map((x) => gia.moi(x.id)).find((x) => x != null) : ct.get(h.id) ? dh.tamTinh(ct.get(h.id), gia) : h.cost_price_si ?? h.cost_price; return g == null ? null : Math.round(g); };
    const nho = (h) => [[10, h.gia_10], [50, h.gia_50], [100, h.gia_100]].filter(([, g]) => g).map(([n, g]) => `Từ ${n} hộp ${sl(g)}`).join(' · '); const [h] = ds; const g = vonCua(h); const hoiNhap = a.xem === 'nhap';
    return { cau: ds.length > 1 ? `Có ${ds.length} hàng "${q}".` : [`${h.name}:`, [von && (g == null ? 'chưa có giá nhập' : `giá nhập ${money(g)}`), hoiNhap && von ? '' : h.price ? `giá bán ${money(h.price)}` : 'chưa ghi giá bán', `còn ${sl(h.ton)} ${h.don_vi || (h.loai === 'hop' ? 'hộp' : 'cái')}`].filter(Boolean).join(', ')].join(' ') + '.', // eslint-disable-line prefer-template
      ...bang([['Hàng'], ...(von ? [['Giá nhập', 1]] : []), ['Giá bán', 1], ['Tồn', 1]], ds, (x) => { const v = vonCua(x); const n = nho(x); return { href: `/hang-hoa/${x.id}`, o: [x.name, ...(von ? [v == null ? 'chưa có' : sl(v)] : []), x.price ? sl(x.price) : 'chưa có', sl(x.ton)], ...(n && { nho: [n] }) }; }), link: von && ds.length === 1 && g == null ? ['/gia-nhap', 'Điền giá nhập'] : ['/hang-hoa', 'Xem hàng hóa'], nut: von && ds.length === 1 && g == null };
  }
  /** Nhiều màu cùng một tên → một dòng. cac: từng màu và phần còn ở tên chung. */
  function nha(ds) { const m = new Map(); for (const h of ds) { const id = h.cha_id || h.id; const g = m.get(id); if (g) { g.cac.push(h); g.ton += h.ton; g.price ||= h.price; } else m.set(id, { ...h, id, name: h.cha_id ? h.name.replace(` - ${h.mau}`, '') : h.name, cac: [h] }); } return [...m.values()]; }

  async function khach(a) {
    const q = chu(a.ten); const all = (await tt.khachHang()).filter((k) => k.key !== 'le'); const ds = theoTen(all, q); if (q && !ds.length) return { cau: `Không tìm thấy khách nào tên "${q}".`, link: ['/khach-hang', 'Xem khách hàng'] };
    if (!ds.length) return { cau: 'Chưa có khách hàng nào.', link: ['/khach-hang', 'Mở Khách hàng'] }; const href = (k) => `/khach-hang/${encodeURIComponent(k.key)}`;
    if (ds.length === 1) { const [k] = ds; return { cau: `${k.ten}: ${k.phone || 'chưa ghi số điện thoại'}${k.address ? `, ${[k.address, k.province].filter(Boolean).join(', ')}` : ''}.`, ...dongTien([['Đã mua', k.tongBan, `${k.don} đơn`], ['Đã trả', k.daThu], ['Còn nợ', k.no]]), link: [href(k), 'Mở khách này'] }; }
    ds.sort((x, y) => y.tongBan - x.tongBan); return { cau: q ? `Có ${ds.length} khách "${q}".` : `Có ${ds.length} khách hàng, mua nhiều nhất là ${ds[0].ten}.`, ...bang([['Khách'], ['Đơn', 1], ['Đã mua', 1]], ds, (k) => ({ href: href(k), o: [k.ten, sl(k.don), sl(k.tongBan)], nho: [k.phone || 'Chưa có số điện thoại'] })), link: ['/khach-hang', 'Xem khách hàng'] };
  }

  async function viecHomNay(a, u) {
    const nay = todayVN(); const tuan = todayVN(7); const viec = []; const q = (v) => duoc(u, v); const them = (ten, n, nho, href) => { if (n) viec.push([ten, n, nho, href]); }; const ke = (ds) => `${[...new Set(ds)].slice(0, 3).join(', ')}${new Set(ds).size > 3 ? '…' : ''}`;
    const [don, bang1, han, choGia, khachNo] = await Promise.all([q('don') ? db('orders').whereNotIn('status', ['completed', 'cancelled']).orderBy('delivery_date').orderBy('id') : [], q('kho') ? kho.bang({ goc: true }) : [], q('kho') ? require('../routes/dong-hop').loHan().then((ds) => ds.filter((l) => l.muc !== 'con')) : [], q('kho') ? hangVe.choGia() : [], q('don') ? tt.khachHang() : []]);
    const tinh = don.filter(tt.tinh); const ten = (ds) => ke(ds.map((o) => o.customer_name)); const mo = (ds) => (ds.length === 1 ? `/don-hang/${ds[0].id}` : '/don-hang?loc=chua-giao'); const co = (f) => tinh.filter((o) => o.delivery_date && f(o.delivery_date));
    for (const [t, ds] of [['Đơn quá hẹn giao', co((d) => d < nay)], ['Đơn giao hôm nay', co((d) => d === nay)], ['Đơn giao trong 7 ngày tới', co((d) => d > nay && d <= tuan)]]) them(t, ds.length, ten(ds), mo(ds));
    const chuaHen = tinh.filter((o) => !o.delivery_date); them('Đơn chưa hẹn ngày giao', chuaHen.length, ten(chuaHen), mo(chuaHen));
    const thieu = bang1.filter((h) => h.thieu > 0); them('Hàng thiếu so với đơn', thieu.length, ke(thieu.map((h) => h.name)), thieu.some((h) => h.loai === 'mon') ? '/can-mua' : '/dong-hop'); them('Lô sắp hết hạn', han.length, ke(han.map((l) => l.name)), '/han-dung');
    const chuaMau = bang1.filter((h) => h.soMau && h.ton > 0); them('Hàng chưa ghi màu', chuaMau.length, ke(chuaMau.map((h) => `${h.name} ${sl(h.ton)}`)), chuaMau.length === 1 ? `/hang-hoa/${chuaMau[0].id}` : '/hang-hoa');
    them('Hàng mới về chờ điền giá', choGia.length, `${choGia.length} phiếu`, '/nhap-hang'); if (q('kho') && q('von')) { const { rows } = await giaNhap.danhSach(); them('Món chưa có giá nhập', rows.length, ke(rows.map((r) => r.ten)), '/gia-nhap'); }
    const no = khachNo.filter((k) => k.noDaGiao > 0); them('Khách nợ hàng đã giao', no.length, `${ke(no.map((k) => k.ten))} · ${money(no.reduce((t, k) => t + k.noDaGiao, 0))}`, no.length === 1 ? `/khach-hang/${encodeURIComponent(no[0].key)}` : '/khach-hang?loc=no');
    if (!viec.length) return { cau: 'Hôm nay không có việc nào phải làm.' }; const gap = viec.filter(([t]) => /quá hẹn|hôm nay/.test(t)).map(([t, n]) => `${n} ${t.toLowerCase()}`);
    return { cau: gap.length ? `Việc gấp: ${gap.join(', ')}.` : `Hôm nay không có đơn phải giao. Có ${viec.length} việc nên xem:`, ...dongTien(viec) };
  }

  async function khoTien(a, u) {
    if (!duoc(u, 'kho')) return { cau: 'Tài khoản của bạn chưa được xem phần này. Cần thì nhờ chủ cửa hàng mở quyền.' };
    const b = await kho.bang({ goc: true }); const t = await giaTriTon(b); return { cau: t.sl ? `Trong kho đang có ${money(t.tien)} tiền hàng tính theo giá nhập, ${sl(t.sl)} sản phẩm.` : 'Trong kho chưa có hàng.', ghi: t.thieu ? `${t.thieu} mã chưa có giá nhập nên chưa cộng vào.` : '', link: t.thieu ? ['/gia-nhap', 'Điền giá nhập'] : ['/hang-hoa?loc=con', 'Xem hàng trong kho'], nut: !!t.thieu };
  }

  async function nhapHang(a, u) {
    const von = duoc(u, 'von'); const q = chu(a.ncc); const hang = chu(a.hang); const coNgay = laNgay(a.tu) || laNgay(a.den); const k = kyCua(a); const trongKy = coNgay || (!q && !hang);
    let ds = (await kho.dsPhieu('nhap', 100000)).filter((x) => !x.nhap?.da_huy && x.dong.length && (!trongKy || (ngayVN(x.created_at) >= k.from && ngayVN(x.created_at) <= k.to))); if (q) ds = theoTen(ds, q, (x) => x.nhap?.ten || '', () => ''); const dau = trongKy ? k.ten : 'Từ trước tới nay'; const link = ['/nhap-hang', 'Xem phiếu nhập'];
    if (hang) {
      const co = new Set(timMon([...new Map(ds.flatMap((x) => x.dong).map((d) => [d.product_id, { id: d.product_id, name: d.name, sku: d.sku }])).values()], hang).map((h) => h.id)); const dong = ds.flatMap((x) => x.dong.filter((d) => co.has(d.product_id)).map((d) => ({ ...d, x }))); if (!dong.length) return { cau: `${dau} chưa có phiếu nhập nào của "${hang}".`, link };
      const [d] = dong; return { cau: `Lần gần nhất nhập ${d.name}: ${ymd(ngayVN(d.x.created_at))}, ${sl(d.delta)} ${von ? (d.gia_nhap == null ? 'cái, chưa ghi giá' : `cái, giá ${money(d.gia_nhap)}`) : 'cái'}${d.x.nhap?.ten ? `, của ${d.x.nhap.ten}` : ''}.`, ...bang([['Hàng'], ['SL', 1], ...(von ? [['Giá nhập', 1]] : [])], dong, (r) => ({ href: `/nhap-hang/${r.x.phieu}`, o: [r.name, sl(r.delta), ...(von ? [r.gia_nhap == null ? 'chưa có' : sl(r.gia_nhap)] : [])], nho: [[ymd(ngayVN(r.x.created_at)), r.x.nhap?.ten].filter(Boolean).join(' · ')] })), link };
    }
    if (!ds.length) return { cau: `${dau} chưa có phiếu nhập hàng nào${q ? ` của "${q}"` : ''}.`, link }; const cong = (f) => ds.reduce((t, x) => t + f(x), 0);
    if (q) { // hỏi theo nhà cung cấp: kể từng món đã lấy
      const m = new Map(); for (const x of ds) for (const d of x.dong) { const g = m.get(d.product_id) || { ...d, delta: 0, ngay: ngayVN(x.created_at), phieu: x.phieu }; g.delta += d.delta; m.set(d.product_id, g); }
      return { cau: `${dau} nhập của ${new Set(ds.map((x) => x.nhap.ten)).size === 1 ? ds[0].nhap.ten : `"${q}"`} ${sl(cong((x) => x.tongSl))} sản phẩm, ${ds.length} phiếu${von ? `, tiền hàng ${money(cong((x) => x.tien))}` : ''}.`, ...bang([['Hàng'], ['SL', 1], ...(von ? [['Giá nhập', 1]] : [])], [...m.values()], (d) => ({ href: `/nhap-hang/${d.phieu}`, o: [d.name, sl(d.delta), ...(von ? [d.gia_nhap == null ? 'chưa có' : sl(d.gia_nhap)] : [])], nho: [`Lần gần nhất ${ymd(d.ngay)}`] })), link };
    }
    return { cau: `${dau} nhập ${ds.length} phiếu, ${sl(cong((x) => x.tongSl))} sản phẩm${von ? `, tiền hàng ${money(cong((x) => x.tien))}` : ''}.`, ...bang([['Phiếu'], ['SL', 1], ...(von ? [['Tiền hàng', 1]] : [])], ds, (x) => ({ href: `/nhap-hang/${x.phieu}`, o: [x.nhap?.ten || x.phieu, sl(x.tongSl), ...(von ? [x.choGia ? 'chờ giá' : sl(x.tien)] : [])], nho: [`${ymd(ngayVN(x.created_at))}${x.nhap?.ten ? ` · ${x.phieu}` : ''}`] })), link };
  }

  /** Chỉ chỗ bấm. Tên nút phải đúng y chữ trên trang. viec → [quyền, câu trả lời, đường dẫn, chữ trên nút] */
  const CACH = {
    tao_don: ['ban', 'Vào Bán hàng, chọn hàng và khách rồi bấm Thanh toán. Khách hẹn giao sau thì ghi ngày giao.', '/ban-hang', 'Mở Bán hàng'],
    tao_set: ['ban', 'Vào Tạo set quà, chọn từng món trong kho và số set. Máy tính luôn vốn và lãi.', '/tao-set', 'Mở Tạo set quà'],
    bao_gia: ['ban', 'Vào Báo giá, chọn hàng và khách. Khách chốt thì bấm một nút là thành đơn.', '/bao-gia/tao', 'Tạo báo giá'],
    giao_xong: ['ban', 'Mở đơn đó rồi bấm Giao xong. Máy tự trừ kho, thu nốt tiền và báo lãi.', '/don-hang?loc=chua-giao', 'Mở đơn chưa giao'],
    huy_don: ['ban', 'Em không tự hủy đơn được. Mở đơn đó rồi bấm Hủy đơn.', '/don-hang', 'Mở Đơn hàng'],
    thu_tien: ['thu', 'Mở đơn của khách rồi bấm Thu tiền.', '/don-hang?loc=no', 'Mở đơn còn nợ'],
    tra_hang: ['ban', 'Vào Trả hàng, chọn đơn khách trả rồi ghi số lượng trả.', '/tra-hang/tao', 'Mở Trả hàng'],
    xuat_vat: ['von', 'Mở đơn, bấm vào phần VAT rồi tích "Xuất hóa đơn VAT". Máy tính thuế phải đóng và lãi sau thuế của đơn đó.', '/don-hang', 'Mở Đơn hàng'],
    them_khach: ['ban', 'Vào Khách hàng, bấm + Khách hàng.', '/khach-hang', 'Mở Khách hàng'],
    nhap_hang: ['kho', 'Vào Nhập hàng, chọn món, ghi số lượng và giá nhập, chọn nhà cung cấp rồi bấm Hoàn thành.', '/nhap-hang/tao', 'Mở Nhập hàng'],
    them_hang: ['kho', 'Tạo món mới, ghi tên và giá. Số lượng ghi lúc nhập hàng hoặc kiểm hàng.', '/hang-hoa/moi?loai=mon', 'Tạo món mới'],
    them_mau: ['kho', 'Mở món đó trong Hàng hóa rồi bấm + Thêm màu. Hàng cũ chưa rõ màu thì bấm Ghi màu.', '/hang-hoa', 'Mở Hàng hóa'],
    dien_gia_nhap: ['kho', 'Vào Điền giá nhập, gõ giá từng món là tự lưu.', '/gia-nhap', 'Mở Điền giá nhập'],
    kiem_hang: ['dem', 'Vào Kiểm hàng, tìm món rồi ghi số đếm được và chụp ảnh.', '/kiem-hang', 'Mở Kiểm hàng'],
    phieu_chi: ['quy', 'Vào Sổ quỹ, bấm + Phiếu chi rồi ghi số tiền và loại chi.', '/so-quy?mo=phieu-chi', 'Lập phiếu chi'],
    phieu_thu: ['quy', 'Vào Sổ quỹ, bấm + Phiếu thu. Tiền khách trả đơn thì bấm Thu tiền trong đơn, không lập ở đây.', '/so-quy?mo=phieu-thu', 'Lập phiếu thu'],
    xem_lai: ['von', 'Lãi từng đơn nằm ngay trong đơn. Lãi cả tháng xem ở Báo cáo.', '/bao-cao', 'Mở Báo cáo'],
    nhan_vien: ['chu', 'Vào Cài đặt, mục Người dùng, thêm người và chọn việc họ được làm.', '/cai-dat/nguoi-dung', 'Mở Cài đặt'],
    doi_mat_khau: ['moi', 'Vào Cài đặt, mục Người dùng, bấm Đổi mật khẩu.', '/cai-dat', 'Mở Cài đặt'],
    sao_luu: ['chu', 'Vào Cài đặt, mục Sao lưu rồi tải về máy.', '/cai-dat/sao-luu', 'Mở Cài đặt'],
  };
  function cachLam(a, u) {
    const c = Object.hasOwn(CACH, String(a.viec)) ? CACH[a.viec] : null; if (!c) return { cau: 'Em chưa biết chỉ việc này. Vào mục Khác để xem đủ các phần.', link: ['/khac', 'Mở mục Khác'], nut: true };
    if (!duoc(u, c[0])) return { cau: 'Tài khoản của bạn chưa được làm phần này. Cần thì nhờ chủ cửa hàng mở quyền.' }; return { cau: c[1], link: [c[2], c[3]], nut: true };
  }
  return { laiLo, thuChi, thue, banChay, giaHang, khach, viecHomNay, khoTien, nhapHang, cachLam, CACH, timMon, nha };
};
module.exports.kyCua = kyCua;
