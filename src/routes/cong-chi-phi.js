/**
 * Cổng cho phần mềm quản lý riêng của shop.
 *   GET  gửi các khoản thu chi bot kế toán Telegram đã ghi.
 *   POST { chon: [{ id, loai, nhom, tai_khoan, nguoi }] } nhận lại người chi, nhóm mà chủ shop chọn trong phần mềm (không thêm, xóa khoản, không đổi số tiền).
 * Mã nối do bot cấp (/noiphanmem trong nhóm TÀI CHÍNH), web chỉ giữ bản băm. Chưa cấp mã hoặc sai mã thì coi như không có trang này.
 */
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const settings = require('../lib/settings');
const nc = require('../lib/nguoi-chi');

const router = express.Router();
const bam = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

async function dungMa(req) {
  const dung = String((await settings.all()).ke_toan_phan_mem || '');
  const gui = bam(req.get('x-quan-ly-key') || '');
  return dung.length === 64 && crypto.timingSafeEqual(Buffer.from(dung), Buffer.from(gui));
}
async function so() {
  const ds = await db('expenses').where({ source: 'telegram' }).orderBy('id')
    .select('id', 'spent_on', 'loai', 'category', 'amount', 'note', 'supplier', 'paid_by', 'account', 'invoice_no', 'created_by');
  const ten = await nc.danhSach();
  const chua = new Set((await require('../lib/ke-toan').chuaSoat()).map((x) => x.id)); // khoản cũ bot tự điền là công ty, chưa ai xác nhận
  return ds.map((x) => ({ id: x.id, ngay: x.spent_on, loai: x.loai || 'chi_phi', nhom: x.category, tien: Number(x.amount), noi_dung: x.note || '', ncc: x.supplier || '',
    nguoi: nc.chuan(x.paid_by, ten), tai_khoan: x.account || '', so_hd: x.invoice_no || '', ghi_boi: x.created_by || '', ro: !chua.has(x.id) }));
}

router.all('/cong-chi-phi', async (req, res, next) => {
  if (!['GET', 'POST'].includes(req.method)) return next();
  if (!(await dungMa(req))) return res.status(404).end();
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (req.method === 'GET') return res.json({ chi: await so() });
  const chon = req.body?.chon;
  if (!Array.isArray(chon) || chon.length > 200) return res.status(400).end();
  const nhan = await require('../lib/ke-toan').nhanChon(chon);
  return res.json({ nhan, chi: await so() });
});

module.exports = { router, bam };
