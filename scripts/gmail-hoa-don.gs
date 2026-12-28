/**
 * Mã dán vào Apps Script của GMAIL NHẬN HÓA ĐƠN (script.google.com, đăng nhập đúng email đó) — 28/12/2026.
 * 15 phút 1 lần: tìm thư có hóa đơn, lưu file vào Drive "Hóa đơn đầu vào Lunar Lucky", gửi file XML cho bot kế toán khớp sổ.
 * Chỉ ĐỌC thư, không gửi, không xóa, không đổi thư nào.
 * Cách dùng: thay MA_NOI bằng mã bot đưa (/noihoadon), chọn hàm caiDat rồi bấm Chạy 1 lần.
 */
const MA_NOI = 'THAY_BANG_MA_BOT_DUA';
const WEB = 'https://lunarlucky.vn/cong-hoa-don';
const TU_NGAY = '2026-12-01';       // lần đầu đọc thư từ ngày này
const NGUOI_XEM = [];               // email được mở file hóa đơn (chủ shop, kế toán)
const THU_MUC = 'Hóa đơn đầu vào Lunar Lucky';

function caiDat() {
  const r = gui({ ping: true });
  if (r.getResponseCode() !== 200) throw new Error('Mã nối chưa đúng. Gõ /noihoadon trong nhóm tài chính, chép mã mới vào dòng MA_NOI.');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'docThu') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('docThu').timeBased().everyMinutes(15).create();
  docThu();
  console.log('XONG. Từ giờ cứ 15 phút tự đọc hóa đơn 1 lần.');
}

function docThu() {
  const khoa = LockService.getScriptLock();
  if (!khoa.tryLock(1000)) return;
  try {
    const kho = PropertiesService.getScriptProperties();
    const moc = Number(kho.getProperty('MOC')) || new Date(TU_NGAY + 'T00:00:00+07:00').getTime();
    const xong = JSON.parse(kho.getProperty('XONG') || '[]');
    const tu = moc - 3600000; // đọc lùi 1 giờ phòng thư đến chậm
    const hetGio = Date.now() + 270000;
    let thu = [];
    for (let i = 0; ; i += 50) {
      const ds = GmailApp.search('after:' + Math.floor(tu / 1000) + ' {has:attachment subject:"hóa đơn"}', i, 50);
      ds.forEach(function (t) { thu = thu.concat(t.getMessages()); });
      if (ds.length < 50) break;
    }
    thu = thu.filter(function (m) { return m.getDate().getTime() >= tu && xong.indexOf(m.getId()) < 0; })
      .sort(function (a, b) { return a.getDate() - b.getDate(); });
    for (const m of thu) {
      if (Date.now() > hetGio) break; // còn lại đọc ở lượt sau
      if (!xuLy(m) && !boQuaLoi(kho, m.getId())) return; // web đang lỗi: giữ mốc, lượt sau thử lại
      xong.push(m.getId());
      kho.setProperty('XONG', JSON.stringify(xong.slice(-300)));
      kho.setProperty('MOC', String(Math.max(moc, m.getDate().getTime())));
    }
  } finally { khoa.releaseLock(); }
}

/** 1 thư làm lỗi 5 lượt liền thì bỏ qua, kẻo kẹt các thư sau. */
function boQuaLoi(kho, id) {
  const x = JSON.parse(kho.getProperty('LOI') || '{}');
  const n = x.id === id ? x.n + 1 : 1;
  kho.setProperty('LOI', JSON.stringify({ id: id, n: n }));
  return n >= 5;
}

function xuLy(m) {
  const xml = []; const pdf = [];
  m.getAttachments({ includeInlineImages: false }).forEach(function (f) {
    let trong = [f];
    if (/\.zip$/i.test(f.getName())) { try { trong = Utilities.unzip(f.copyBlob().setContentType('application/zip')); } catch (e) { trong = []; } }
    trong.forEach(function (b) {
      if (/\.pdf$/i.test(b.getName() || '')) pdf.push(b);
      if (!/\.xml$/i.test(b.getName() || '')) return;
      const s = b.getDataAsString('UTF-8');
      if (s.indexOf('DLHDon') < 0) return;
      xml.push({ file: b, s: gonXml(s) });
    });
  });
  // không có XML: chỉ quan tâm thư nói về hóa đơn có kèm PDF, thư khác bỏ qua
  if (!xml.length && !(pdf.length && /h[oó]a\s*đơn|hoa\s*don|invoice/i.test((m.getSubject() + ' ' + pdf[0].getName()).normalize('NFC')))) return true;
  // Mỗi hóa đơn gửi 1 lần, kèm đúng bản PDF của nó: cùng tên file, hoặc thư chỉ có 1 hóa đơn. Không chắc PDF nào thì lấy file XML.
  const ten = function (b) { return String(b.getName()).replace(/^.*\//, '').replace(/\.\w+$/, '').toLowerCase(); };
  const goi = xml.length ? xml.map(function (x) {
    const p = pdf.filter(function (b) { return ten(b) === ten(x.file); })[0] || (xml.length === 1 && pdf[0]) || x.file;
    return { file: p, xml: [x.s] };
  }) : [{ file: pdf[0], xml: [] }];
  return goi.every(function (x) {
    const r = gui({ thu: { id: m.getId(), tu: m.getFrom(), tieuDe: m.getSubject(), link: luuFile(x.file, m), xml: x.xml } });
    if (r.getResponseCode() !== 200) console.error('Web trả về ' + r.getResponseCode() + ' với thư: ' + m.getSubject());
    return r.getResponseCode() === 200;
  });
}

/** Bỏ chữ ký số và chi tiết từng dòng hàng (giữ 4 tên hàng đầu) cho nhẹ. */
function gonXml(s) {
  const hang = (s.match(/<THHDVu>[\s\S]*?<\/THHDVu>/g) || []).slice(0, 4).join('');
  return s.replace(/<DSCKS[\s\S]*?<\/DSCKS>/g, '').replace(/<DSHHDVu[\s\S]*?<\/DSHHDVu>/g, hang).slice(0, 60000);
}

function luuFile(b, m) {
  const it = DriveApp.getFoldersByName(THU_MUC);
  const td = it.hasNext() ? it.next() : DriveApp.createFolder(THU_MUC);
  const daCho = td.getViewers().map(function (u) { return u.getEmail(); });
  NGUOI_XEM.forEach(function (e) { if (e !== Session.getEffectiveUser().getEmail() && daCho.indexOf(e) < 0) td.addViewer(e); });
  const ten = Utilities.formatDate(m.getDate(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd') + '_' + m.getId().slice(-6) + '_' + b.getName();
  const cu = td.getFilesByName(ten);
  return (cu.hasNext() ? cu.next() : td.createFile(b.copyBlob().setName(ten))).getUrl();
}

function gui(body) {
  return UrlFetchApp.fetch(WEB, { method: 'post', contentType: 'application/json', headers: { 'x-hoa-don-key': MA_NOI }, payload: JSON.stringify(body), muteHttpExceptions: true });
}
