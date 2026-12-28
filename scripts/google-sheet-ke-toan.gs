/**
 * Mã dán vào file Google Sheet "Thu chi Lunar Lucky" (Tiện ích mở rộng → Apps Script) — 04/12/2026.
 * Bot kế toán Telegram gửi mỗi khoản đã ✅ Lưu sang đây → thêm 1 dòng vào trang "Nhập thu chi",
 * ảnh hóa đơn lưu vào thư mục Drive "Chứng từ Lunar Lucky" (link ở cột Ghi chú).
 * 28/12/2026: bot gửi hóa đơn đã khớp → điền số hóa đơn, thuế suất, link và TÔ XANH cả dòng đã có hóa đơn.
 * Mỗi tối bot gửi thêm DOANH THU bán hàng từng ngày (2 dòng: Bán lẻ / Bán doanh nghiệp, cập nhật nếu đổi).
 * Thay KHOA bên dưới bằng khóa bot đưa (giữ trong dấu nháy). Triển khai: Ứng dụng web, chạy với tư cách TÔI, ai cũng truy cập.
 */
const KHOA = 'THAY_BANG_KHOA';
const TRANG = 'Nhập thu chi';
const DONG_DAU = 5;            // dòng nhập đầu tiên (dòng 4 là tiêu đề)
const THU_MUC = 'Chứng từ Lunar Lucky';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    if (d.khoa !== KHOA) return tra({ ok: false, loi: 'Sai khóa' });
    const sh = SpreadsheetApp.getActive().getSheetByName(TRANG);
    if (!sh) return tra({ ok: false, loi: 'Không thấy trang "' + TRANG + '"' });
    const cot = cotHoaDon(sh);
    if (d.ping) return tra({ ok: true, trang: TRANG });
    if (d.congNo) return tra(ghiCongNo(d.congNo));
    if (d.hoaDon) return tra(ghiHoaDon(sh, cot, d.hoaDon));
    const r = d.dong;
    const nhan = 'Bot #' + r.ma;
    // đã có dòng của khoản này → không ghi trùng
    const cuoi = Math.max(sh.getLastRow(), DONG_DAU);
    const ghiChu = sh.getRange(DONG_DAU, 12, cuoi - DONG_DAU + 1, 1).getValues();
    for (let i = 0; i < ghiChu.length; i++) {
      if (maDong(ghiChu[i][0]) !== String(r.ma)) continue;
      // dòng doanh thu theo ngày (capNhat) → cập nhật số tiền mới; khoản chi đã ghi → giữ nguyên
      if (r.capNhat) sh.getRange(DONG_DAU + i, 5).setValue(r.soTien);
      return tra({ ok: true, trung: true, dong: DONG_DAU + i });
    }
    if (r.capNhat && !r.soTien) return tra({ ok: true, boQua: true }); // ngày không có doanh thu → không thêm dòng 0
    // dòng trống đầu tiên (cột Ngày + Số tiền trống)
    const ab = sh.getRange(DONG_DAU, 1, cuoi - DONG_DAU + 2, 5).getValues();
    let dong = DONG_DAU;
    for (let i = 0; i < ab.length; i++) { if (ab[i][0] === '' && ab[i][4] === '') { dong = DONG_DAU + i; break; } dong = DONG_DAU + i + 1; }
    let link = '';
    if (d.anh && d.anh.base64) {
      const it = DriveApp.getFoldersByName(THU_MUC);
      const thuMuc = it.hasNext() ? it.next() : DriveApp.createFolder(THU_MUC);
      const f = thuMuc.createFile(Utilities.newBlob(Utilities.base64Decode(d.anh.base64), d.anh.mime, d.anh.ten));
      link = f.getUrl();
    }
    themDanhMuc('D', r.taiKhoan);
    const p = r.ngay.split('-');
    sh.getRange(dong, 1, 1, 12).setValues([[
      new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])), r.thuChi, r.nhom, r.noiDung, r.soTien, r.nguoi, r.taiKhoan,
      r.coHoaDon ? 'Có' : 'Không', r.thueSuat || '', r.soHoaDon || '', r.ncc || '',
      nhan + (r.ghiChu ? ' · ' + r.ghiChu : '') + (link ? ' · Ảnh: ' + link : ''),
    ]]);
    return tra({ ok: true, dong: dong, link: link });
  } catch (err) {
    return tra({ ok: false, loi: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** "Bot #25 · ghi bởi…" → "25" */
function maDong(ghiChu) { const m = /^Bot #([\w-]+)/.exec(String(ghiChu)); return m ? m[1] : ''; }

function chuCot(n) { let s = ''; while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; }

/**
 * 3 cột đối soát hóa đơn ở cuối bảng, chưa có thì tự tạo + tô màu:
 * xanh đậm = đã hóa đơn · vàng = có nhưng thiếu số / thiếu tiền · giữ màu hồng = chưa hóa đơn.
 */
const COT_HD = ['Đối soát hóa đơn', 'Link hóa đơn', 'Bot khớp hóa đơn'];
function cotHoaDon(sh) {
  const n = sh.getLastColumn();
  const co = sh.getRange(DONG_DAU - 1, 1, 1, n).getValues()[0].indexOf(COT_HD[0]);
  if (co >= 0) return co + 1;
  const c = n + 1;
  const thieu = c + 2 - sh.getMaxColumns();
  if (thieu > 0) sh.insertColumnsAfter(sh.getMaxColumns(), thieu);
  sh.getRange(DONG_DAU - 1, c, 1, 3).setValues([COT_HD]).setFontWeight('bold').setFontColor('#ffffff').setBackground('#2e7d32')
    .setWrap(true).setHorizontalAlignment('center').setVerticalAlignment('middle');
  sh.setColumnWidth(c, 190); sh.setColumnWidth(c + 1, 220); sh.setColumnWidth(c + 2, 190);
  const soDong = sh.getMaxRows() - DONG_DAU + 1;
  const d = DONG_DAU; // công thức viết cho dòng 5, thay số dòng ở dưới
  const bot = '$' + chuCot(c + 2) + d;
  const khongCan = ['Lương', 'Nộp thuế VAT', 'Nộp thuế khác, phí', 'Tạm ứng', 'Trả nợ vay', 'Chia lãi', 'Chuyển giữa tài khoản']
    .map(function (x) { return '$C' + d + '="' + x + '"'; }).join(';');
  const mauCT = '=IF(OR($E' + d + '="";$B' + d + '<>"Chi";' + khongCan + ');"";IF(' + bot + '<>"";' + bot
    + ';IF($H' + d + '="Có";IF($J' + d + '<>"";"Đã hóa đơn";"Có, thiếu số hóa đơn");"Chưa hóa đơn")))';
  const ct = [];
  for (let r = d; r < d + soDong; r++) ct.push([mauCT.replace(/(\$[A-Z]+)5\b/g, '$1' + r)]);
  sh.getRange(d, c, soDong, 1).setFormulas(ct);
  const tt = '$' + chuCot(c) + d;
  const vung = [sh.getRange(d, 1, soDong, 12), sh.getRange(d, c, soDong, 3)];
  const mau = function (dau, nen) {
    return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=LEFT(' + tt + ';' + dau.length + ')="' + dau + '"').setBackground(nen).setRanges(vung).build();
  };
  sh.setConditionalFormatRules([mau('Đã hóa đơn', '#93d48f'), mau('Có, thiếu số', '#ffe699'), mau('Hóa đơn còn thiếu', '#ffe699')].concat(sh.getConditionalFormatRules()));
  return c;
}

/** Ô "Số hóa đơn": bấm vào số nào thì mở đúng hóa đơn đó. */
function ghiSoHoaDon(o, chu, ds) {
  if (!ds.some(function (h) { return h.link; })) { o.setValue(chu); return; }
  chu = ds.map(function (h) { return h.so; }).join(', ');
  const b = SpreadsheetApp.newRichTextValue().setText(chu);
  let i = 0;
  ds.forEach(function (h) { if (h.link) b.setLinkUrl(i, i + h.so.length, h.link); i += h.so.length + 2; });
  o.setRichTextValue(b.build());
}

/** Điền hóa đơn bot đã khớp vào đúng dòng của khoản. */
function ghiHoaDon(sh, c, ds) {
  const cuoi = Math.max(sh.getLastRow(), DONG_DAU);
  const viTri = {};
  sh.getRange(DONG_DAU, 12, cuoi - DONG_DAU + 1, 1).getValues().forEach(function (x, i) { const m = maDong(x[0]); if (m) viTri[m] = DONG_DAU + i; });
  let so = 0;
  ds.forEach(function (x) {
    const r = viTri[String(x.ma)];
    if (!r) return; // dòng đã bị xóa khỏi Sheet
    const suat = ['8%', '10%', '0%'].indexOf(x.thueSuat) >= 0 ? x.thueSuat : ''; // ô chọn chỉ nhận 3 mức này
    sh.getRange(r, 8, 1, 2).setValues([[x.coHoaDon ? 'Có' : 'Không', suat]]);
    ghiSoHoaDon(sh.getRange(r, 10).setNumberFormat('@'), x.soHoaDon || '', x.cacHD || []);
    sh.getRange(r, c + 1, 1, 2).setValues([[x.link || '', x.doiSoat || '']]);
    so++;
  });
  return { ok: true, hoaDon: so };
}

/** Thêm giá trị mới vào trang Danh mục (cột Tài khoản) để ô chọn không báo lỗi. */
function themDanhMuc(cot, giaTri) {
  if (!giaTri) return;
  const dm = SpreadsheetApp.getActive().getSheetByName('Danh mục');
  if (!dm) return;
  const vals = dm.getRange(cot + '5:' + cot + '40').getValues().map(function (x) { return x[0]; });
  if (vals.indexOf(giaTri) >= 0) return;
  const trong = vals.indexOf('');
  if (trong >= 0) dm.getRange(cot + (5 + trong)).setValue(giaTri);
}

/** Trang "Công nợ khách" do bot tự cập nhật: ghi đè toàn bộ danh sách đơn chưa thu đủ. */
const COT_CN = ['Ngày đặt', 'Khách / công ty', 'SĐT', 'Giỏ đặt', 'Tổng tiền đơn', 'Đã thu', 'Còn phải thu', 'Ngày giao', 'Địa chỉ giao', 'Người nhận',
  'Trạng thái', 'Mã đơn', 'Thanh toán', 'Bên bán', 'MST (xuất HĐ)'];
function ghiCongNo(cn) {
  const sh = SpreadsheetApp.getActive().getSheetByName('Công nợ khách');
  if (!sh) return { ok: false, loi: 'Không thấy trang "Công nợ khách"' };
  const n = COT_CN.length;
  const cuoi = Math.max(sh.getMaxRows(), 205);
  const vung = sh.getRange(5, 1, cuoi - 4, Math.max(n, sh.getMaxColumns()));
  vung.clearContent();
  vung.clearDataValidations();
  sh.getRange('A1').setValue('CÔNG NỢ KHÁCH — đơn chưa thu đủ tiền (TỰ ĐỘNG từ web, không nhập tay)');
  sh.getRange('A2').setValue('Cập nhật lúc ' + cn.luc + ' · ' + cn.rows.length + ' đơn · đơn ngoài web: tạo đơn trong admin để hiện ở đây');
  const dau = sh.getRange(4, 1, 1, n);
  dau.setValues([COT_CN]).setFontWeight('bold').setFontColor('#ffffff').setBackground('#7A1219').setWrap(true).setHorizontalAlignment('center').setVerticalAlignment('middle');
  if (cn.rows.length) {
    const v = cn.rows.map(function (r) {
      const p = r.ngayDat.split('-');
      return [new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])), r.khach, r.sdt, r.gio, r.tong, r.daThu, r.con, r.ngayGiao, r.diaChi, r.nguoiNhan,
        r.trangThai, r.ma, r.thanhToan, r.benBan, r.mst];
    });
    sh.getRange(5, 1, v.length, n).setValues(v);
    sh.getRange(5, 1, v.length, 1).setNumberFormat('dd/mm/yyyy');
    sh.getRange(5, 5, v.length, 3).setNumberFormat('#,##0');
    sh.getRange(5, 3, v.length, 1).setNumberFormat('@');
  }
  return { ok: true, so: cn.rows.length };
}

function tra(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
