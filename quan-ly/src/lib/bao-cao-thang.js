/** Báo cáo một tháng để in, và danh sách tháng để khóa sổ. Số lấy từ đúng chỗ trang Báo cáo và Sổ quỹ đang dùng nên luôn khớp nhau. */
const db = require('../db'); const tt = require('./thu-tien'); const kho = require('./kho'); const ks = require('./khoa-so'); const { todayVN } = require('./format');

const laThang = (t) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(String(t || ''));
/** Tháng đầu tiên có sổ, '' khi chưa có gì. */
async function thangDau() {
  const [d, t, c] = await Promise.all([db('orders').whereNot({ status: 'cancelled' }).select('created_at', 'completed_at'), db('thu_tien').min({ n: 'paid_on' }).first(), db('expenses').min({ n: 'spent_on' }).first()]);
  return [...d.flatMap((o) => [ks.ngayVN(o.created_at), o.completed_at && ks.ngayVN(o.completed_at)]), t.n, c.n].filter(Boolean).sort()[0]?.slice(0, 7) || '';
}
const chiKy = (from, to) => db('expenses').whereBetween('spent_on', [from, to]).andWhere({ loai: 'chi_phi' }).select('category', 'amount', 'spent_on');

/** Các tháng đã qua, mới nhất trước, nhiều nhất 24: [{ t, don, doanhThu, loiNhuan, thieuVon, dong }] */
async function cacThang() {
  const dau = await thangDau(); const ds = []; if (!dau) return ds; const den = await ks.den(); for (let t = ks.thangTruoc(todayVN()); t >= dau && ds.length < 24; t = ks.thangTruoc(t)) ds.push({ t, don: 0, doanhThu: 0, loiNhuan: 0, thieuVon: 0, dong: den >= ks.cuoiThang(t) }); if (!ds.length) return ds;
  const from = `${ds.at(-1).t}-01`; const to = ks.cuoiThang(ds[0].t); const by = new Map(ds.map((x) => [x.t, x])); const [bc, chi] = await Promise.all([tt.baoCao(from, to), chiKy(from, to)]);
  for (const o of bc.rows) { const x = by.get(ks.ngayXong(o).slice(0, 7)); if (!x) continue; x.don++; x.doanhThu += o.doanhThu; x.loiNhuan += o.lai; x.thieuVon += o.thieuVon ? 1 : 0; }
  for (const c of chi) by.get(c.spent_on.slice(0, 7)).loiNhuan -= Number(c.amount); for (const x of ds) x.loiNhuan -= await kho.monBo(`${x.t}-01`, ks.cuoiThang(x.t)); return ds;
}

/** Số liệu một tháng. Tháng đang chạy thì tính tới hôm nay. */
async function mot(t) {
  const nay = todayVN(); const from = `${t}-01`; const cuoi = ks.cuoiThang(t); const to = cuoi > nay ? nay : cuoi; const quy = require('./so-quy'); const truoc = ks.thangTruoc(t); const truocDen = ks.cuoiThang(truoc);
  const gon = async (a, b) => { const [bc, chi, bo] = await Promise.all([tt.baoCao(a, b), chiKy(a, b), kho.monBo(a, b)]); const tongChi = chi.reduce((s, c) => s + Number(c.amount), 0); return { bc, chi, bo, tongChi, conLai: bc.tong.lai - tongChi - bo }; };
  const [x, cu, cash, bank, khach, ncc, den] = await Promise.all([gon(from, to), gon(`${truoc}-01`, truocDen), quy.soQuy({ from, to, quy: 'cash' }), quy.soQuy({ from, to, quy: 'bank' }), tt.khachHang(), require('./ncc').danhSach(), ks.den()]);
  const nhom = new Map(); for (const c of x.chi) nhom.set(c.category, (nhom.get(c.category) || 0) + Number(c.amount)); const no = (ds) => ds.filter((n) => n.no > 0).sort((a, b) => b.no - a.no); const tong = (ds) => ds.reduce((s, n) => s + n.no, 0); const khachNo = no(khach); const nccNo = no(ncc);
  const coTruoc = cu.bc.tong.don > 0 || cu.tongChi > 0;
  return { t, ten: ks.thang(t), from, to, chuaHet: cuoi >= nay, dong: !!den && den >= cuoi, don: x.bc.tong.don, hop: x.bc.tong.qty, thieuVon: x.bc.thieuVon, doanhThu: x.bc.tong.doanhThu, von: x.bc.tong.von, thue: x.bc.tong.thue, lai: x.bc.tong.lai, tongChi: x.tongChi, bo: x.bo, conLai: x.conLai, nhomChi: [...nhom].sort((a, b) => b[1] - a[1]), hang: x.bc.hang.filter((h) => h.qty > 0), coTruoc, truoc: { doanhThu: cu.bc.tong.doanhThu, von: cu.bc.tong.von, thue: cu.bc.tong.thue, lai: cu.bc.tong.lai, tongChi: cu.tongChi, bo: cu.bo, conLai: cu.conLai }, tenTruoc: ks.thang(truoc), quy: { cash, bank }, khachNo, tongKhachNo: tong(khachNo), nccNo, tongNccNo: tong(nccNo) };
}
module.exports = { laThang, thangDau, cacThang, mot };
