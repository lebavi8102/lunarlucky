/**
 * Mã dán vào file Google Sheet "Thu chi Lunar Lucky" (Tiện ích mở rộng → Apps Script) — 04/12/2026.
 * Bot kế toán Telegram gửi mỗi khoản đã ✅ Lưu sang đây → thêm 1 dòng vào trang "Nhập thu chi",
 * ảnh hóa đơn lưu vào thư mục Drive "Chứng từ Lunar Lucky" (link ở cột Ghi chú).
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
    if (d.ping) return tra({ ok: true, trang: TRANG });
    const sh = SpreadsheetApp.getActive().getSheetByName(TRANG);
    if (!sh) return tra({ ok: false, loi: 'Không thấy trang "' + TRANG + '"' });
    const r = d.dong;
    const nhan = 'Bot #' + r.ma;
    // đã có dòng của khoản này → không ghi trùng
    const cuoi = Math.max(sh.getLastRow(), DONG_DAU);
    const ghiChu = sh.getRange(DONG_DAU, 12, cuoi - DONG_DAU + 1, 1).getValues();
    for (let i = 0; i < ghiChu.length; i++) {
      if (String(ghiChu[i][0]).indexOf(nhan) !== 0) continue;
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

function tra(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
