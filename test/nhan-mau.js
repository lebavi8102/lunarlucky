// So ảnh khách với kho ảnh shop — không gọi AI, không tốn tiền
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const nm = require('../src/lib/nhan-mau'); const pk = require('../src/lib/anh-gia-si');
(async () => {
  const refs = [];
  for (const k of Object.keys(pk.PHAN_KHUC)) for (const x of pk.list(k)) {
    const img = await nm.decode(fs.readFileSync(path.join(__dirname, '../public', x.file)));
    refs.push({ ten: x.ten, ma: x.ma, url: x.file, ...nm.refOf(img) });
  }
  const f = pk.list('600_800')[0];
  const r = await nm.match(fs.readFileSync(path.join(__dirname, '../public', f.file)), refs);
  assert.ok(r && r.chac !== false && r.ten === f.ten, `ảnh báo giá ${f.ten} phải nhận đúng (được ${r && r.ten})`);
  assert.strictEqual(await nm.match(Buffer.from('89504e470d0a1a0a00', 'hex'), refs), null, 'PNG/ảnh lạ → không đoán');
  console.log(`✔ nhan-mau: nhận đúng ${f.ten} (điểm ${r.diem}, mẫu nhì ${r.nhi}); ảnh không đọc được → không đoán`);
  process.exit(0);
})().catch((e) => { console.error('✘', e.message); process.exit(1); });
