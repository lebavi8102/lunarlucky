/** Tách một lá thư thô (RFC 822) thành: người gửi, tiêu đề, chữ, đường link, file kèm. Không cần thư viện ngoài. */
const LON = 25 * 1024 * 1024;

const bangChu = (ten) => { const t = String(ten || 'utf-8').trim().toLowerCase().replace(/^(us-ascii|ascii|unknown.*)$/, 'utf-8'); try { return new TextDecoder(t); } catch { return new TextDecoder('utf-8'); } };
const qp = (s) => Buffer.from(s.replace(/[ \t]+(?=\r?\n)/g, '').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))), 'latin1');
/** =?utf-8?B?...?= trong tiêu đề, tên người gửi, tên file */
function giaiDau(s) {
  const noi = String(s || '').slice(0, 5000).replace(/(=\?[^?\s]{1,40}\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1'); const doan = []; let cuoi = 0;
  for (const m of noi.matchAll(/=\?([^?\s]{1,40})\?([BbQq])\?([^?]*)\?=/g)) {
    if (m.index > cuoi) doan.push({ b: Buffer.from(noi.slice(cuoi, m.index), 'latin1'), c: 'utf-8' }); cuoi = m.index + m[0].length;
    const b = m[2].toLowerCase() === 'b' ? Buffer.from(m[3], 'base64') : qp(m[3].replace(/_/g, ' ')); const c = m[1].split('*')[0].toLowerCase(); const t = doan.at(-1);
    if (t && t.ma && t.c === c) t.b = Buffer.concat([t.b, b]); else doan.push({ b, c, ma: true }); // một chữ có dấu có thể bị cắt giữa hai đoạn
  }
  doan.push({ b: Buffer.from(noi.slice(cuoi), 'latin1'), c: 'utf-8' });
  return doan.map((x) => bangChu(x.c).decode(x.b)).join('').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().normalize('NFC');
}
function docDau(s) {
  const d = new Map(); for (const l of s.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).slice(0, 500)) { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).trim().toLowerCase(); if (!d.has(k)) d.set(k, l.slice(i + 1).trim()); } }
  return d;
}
/** 'multipart/mixed; boundary="x"' → { kieu, boundary, name... }, gồm cả dạng filename*0*=utf-8''... */
function thamSo(s) {
  const [kieu, ...ds] = String(s || '').slice(0, 5000).match(/(?:[^;"]|"(?:\\.|[^"\\])*")+/g) || ['']; const ra = {}; const nhieu = {};
  for (const x of ds.slice(0, 40)) {
    const m = /^\s*([\w-]+)(?:\*(\d+))?(\*)?\s*=\s*([\s\S]*?)\s*$/.exec(x); if (!m) continue; const k = m[1].toLowerCase(); const v = m[4].replace(/^"([\s\S]*)"$/, '$1').replace(/\\(.)/g, '$1');
    if (m[2] != null || m[3]) (nhieu[k] ||= []).push([Number(m[2] || 0), v, !!m[3]]); else ra[k] = giaiDau(v);
  }
  for (const [k, p] of Object.entries(nhieu)) {
    p.sort((a, b) => a[0] - b[0]); const c = /^([^']*)'[^']*'/.exec(p[0][1]); if (c && p[0][2]) p[0][1] = p[0][1].slice(c[0].length);
    ra[k] = bangChu(c?.[1]).decode(Buffer.concat(p.map(([, v, ma]) => Buffer.from(ma ? v.replace(/%([0-9A-Fa-f]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))) : v, 'latin1'))));
  }
  return { ...ra, kieu: kieu.trim().toLowerCase() };
}
/** Bỏ thẻ HTML, bỏ luôn phần trong style/script. Đi một lượt từ đầu tới cuối nên thư cố tình làm rối cũng không treo máy. */
function boThe(h) {
  let ra = ''; let bo = ''; for (const x of h.split('<')) { const i = x.indexOf('>'); const the = (/^\/?(style|script|head)\b/i.exec(x) || [])[0]?.toLowerCase(); if (bo) { if (the === `/${bo}`) bo = ''; else continue; } else if (the && the[0] !== '/') { bo = the; continue; } ra += ` ${i < 0 ? '' : x.slice(i + 1)}`; }
  return (h.startsWith('<') ? '' : h.split('<', 1)[0]) + ra.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&');
}

function docThu(buf) {
  const ra = { chu: '', link: false, file: [] }; let phan = 0; let da = 0;
  const di = (s, sau) => {
    if (++phan > 200 || sau > 8) return; const i = s.search(/\r?\n\r?\n/); const dau = docDau(i < 0 ? s : s.slice(0, i)); const than = i < 0 ? '' : s.slice(i).replace(/^\r?\n\r?\n/, '');
    if (sau === 0) {
      const tu = giaiDau(dau.get('from')).slice(0, 800); const m = /^(.*?)\s*<([^<>]*)>\s*$/.exec(tu); ra.tuTen = (m ? m[1] : '').replace(/^["']+|["']+$/g, '').trim().slice(0, 200); ra.tuMail = (m ? m[2] : tu).trim().slice(0, 200);
      ra.tieuDe = giaiDau(dau.get('subject')).slice(0, 300); ra.maThu = (/<([^<>\s]{1,390})>/.exec(dau.get('message-id') || '') || [])[1] || ''; const n = Date.parse(dau.get('date') || ''); ra.luc = Number.isNaN(n) ? null : new Date(n);
    }
    const ct = thamSo(dau.get('content-type') || 'text/plain'); const cd = thamSo(dau.get('content-disposition'));
    if (ct.kieu.startsWith('multipart/') && ct.boundary) {
      const ds = `\n${than}`.split(`\n--${ct.boundary}`); for (const p of ds.slice(1)) { if (p.startsWith('--')) break; di(p.replace(/^[^\n]*\n/, '').replace(/\r$/, ''), sau + 1); } return;
    }
    const ma = String(dau.get('content-transfer-encoding') || '').toLowerCase(); const b = ma.includes('base64') ? Buffer.from(than, 'base64') : ma.includes('quoted-printable') ? qp(than) : Buffer.from(than, 'latin1');
    da += b.length; if (da > LON) return;
    if (ct.kieu === 'message/rfc822') return di(b.toString('latin1'), sau + 1); // thư chuyển tiếp dạng đính kèm
    const ten = cd.filename || ct.name || '';
    if (ten || cd.kieu === 'attachment' || !/^text\/(plain|html)$/.test(ct.kieu)) { ra.file.push({ ten: ten.slice(0, 200), kieu: ct.kieu, buf: b }); return; }
    const t = bangChu(ct.charset).decode(b); if (/https?:\/\//i.test(t)) ra.link = true; if (ra.chu.length < 60000) ra.chu += ` ${(ct.kieu === 'text/html' ? boThe(t.slice(0, 500000)) : t).slice(0, 60000)}`;
  };
  di(buf.toString('latin1'), 0);
  ra.chu = ra.chu.replace(/\s+/g, ' ').normalize('NFC').trim(); return ra;
}
module.exports = { docThu, giaiDau, thamSo };
