/** Nhớ kết quả các câu hỏi số liệu đã có, để mở trang không phải hỏi lại máy chủ database từng câu (mỗi câu mất khoảng 40ms).
 *  Bảng nào vừa ghi thì mọi câu trả lời có dính tới bảng đó bị bỏ ngay, nên số trên trang luôn là số mới nhất.
 *  Chỉ dùng lúc XEM trang (nằm trong db.nho.trong). Lưu, bot, việc chạy ngầm và mọi phiên ghi luôn đọc thẳng database.
 *  Chỉ đúng khi một tiến trình duy nhất ghi vào database (Render đang chạy một máy). Muốn chạy nhiều máy thì đặt NHO_SO_LIEU=tat. */
const { AsyncLocalStorage } = require('async_hooks');

const LAU = 5 * 60000; // phòng khi có nơi khác ghi vào
const MOI_CHAY = 3 * 60000; // lúc đổi bản, máy cũ còn chạy thêm một lát và vẫn ghi được: nhớ rất ngắn
const TOI_DA = 600;
const NGOAI = new Set(['sessions', 'settings', 'da_nhac', 'may_nhan', 'nhat_ky']); // việc chạy ngầm ghi mỗi phút, không hiện trên trang nào: đừng bắt trang tải lại vì mấy bảng này

const chep = (x) => { // trang được sửa thoải mái trên bản chép, bản gốc không đổi
  if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
  if (x instanceof Date) return new Date(x.getTime());
  if (Array.isArray(x)) return x.map(chep);
  const o = {}; for (const k in x) if (Object.hasOwn(x, k)) o[k] = chep(x[k]); return o;
};
const coFile = (x) => x !== null && typeof x === 'object' && !(x instanceof Date) && (Buffer.isBuffer(x) || ArrayBuffer.isView(x) || Object.values(Array.isArray(x) ? x.slice(0, 3) : x).some(coFile));

module.exports = (db) => {
  const dangXem = new AsyncLocalStorage(); const { client } = db; const batDau = Date.now(); const kho = new Map(); const dangHoi = new Map(); const ghiLuc = new Map(); let dem = 0; let ghiHet = 0; let soMo = 0; let trongPhien = new Set();
  /** Câu này ghi vào bảng nào. '' = câu đọc; '*' = không chắc, hoặc xóa (xóa kéo theo bảng con). */
  const bangGhi = (sql) => {
    const s = String(sql).trimStart(); if (/^(select|show|explain|begin|commit|rollback|savepoint|release|set transaction|pragma)\b/i.test(s)) return '';
    const m = /^(?:insert\s+(?:or\s+\w+\s+|ignore\s+)?into|update)\s+[`"]?(\w+)/i.exec(s); if (m) return m[1];
    return /^delete\s+from\s+[`"]?sessions\b/i.test(s) ? 'sessions' : '*';
  };
  const bo = (b) => { if (!b) return; dem++; if (b === '*') ghiHet = dem; else ghiLuc.set(b, dem); };
  client.on('query', (q) => { const b = bangGhi(q.sql); if (!b) return; bo(b); if (soMo) trongPhien.add(b); });
  const mo = db.transaction.bind(db);
  // Ghi trong một phiên chỉ có hiệu lực lúc phiên xong → bỏ thêm lần nữa ở đó
  db.transaction = async (...a) => { soMo++; try { return await mo(...a); } finally { soMo--; for (const b of trongPhien) bo(b); if (!soMo) trongPhien = new Set(); } };

  const conDung = (luc, tu) => luc >= ghiHet && tu.every((t) => (ghiLuc.get(t) || 0) <= luc);
  const goc = client.runner.bind(client);
  client.runner = (cau) => {
    const r = goc(cau); const chay = r.run.bind(r);
    r.run = async () => {
      const q = cau.toSQL(); const doc = !Array.isArray(q) && ['select', 'first', 'pluck'].includes(q.method) && /^\s*select\b/i.test(q.sql) && !/\bfor (update|share)\b|\b(now|rand|random|uuid|curdate|sysdate)\s*\(|\bcurrent_/i.test(q.sql);
      if (!doc) {
        const b = Array.isArray(q) || !q.sql ? '*' : bangGhi(q.sql); if (!b) return chay();
        bo(b); try { return await chay(); } finally { bo(b); }
      }
      if (!dangXem.getStore()) return chay();
      const khoa = `${q.method} ${q.sql} ${JSON.stringify(q.bindings)}`; const x = kho.get(khoa); const han = Date.now() - batDau < MOI_CHAY ? 5000 : LAU;
      if (x && Date.now() - x.t < han && conDung(x.luc, x.tu)) return chep(x.kq);
      const d = dangHoi.get(khoa); if (d && conDung(d.luc, d.tu)) return chep(await d.hua); // hai chỗ cùng hỏi một câu → hỏi một lần
      const luc = dem; const tu = [...new Set(q.sql.match(/[a-z_][a-z0-9_]*/gi))]; const moi = { luc, tu, hua: chay() }; dangHoi.set(khoa, moi);
      try {
        const kq = await moi.hua; kho.delete(khoa); if (coFile(kq) || !conDung(luc, tu)) return kq;
        kho.set(khoa, { kq, luc, tu, t: Date.now() }); if (kho.size > TOI_DA) kho.delete(kho.keys().next().value); return chep(kq);
      } finally { if (dangHoi.get(khoa) === moi) dangHoi.delete(khoa); }
    };
    return r;
  };
  /** ban: số liệu đã đổi tới lần thứ mấy (không tính các bảng NGOAI): trang mở lại so với số này để biết còn mới không.
   *  doi: người dùng vừa đổi cài đặt (số dư quỹ, mức sắp hết...) thì máy khác cũng phải xem lại, dù bảng settings nằm ngoài. */
  return { trong: (f) => dangXem.run(true, f), ban: () => { let n = ghiHet; for (const [b, l] of ghiLuc) if (!NGOAI.has(b) && l > n) n = l; return `${batDau.toString(36)}-${n}`; }, doi: () => bo('cai-dat') };
};
