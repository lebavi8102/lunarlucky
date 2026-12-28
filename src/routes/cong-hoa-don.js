/**
 * Cổng nhận hóa đơn từ email (scripts/gmail-hoa-don.gs chạy trong Gmail nhận hóa đơn).
 *   POST { thu: { id, tu, tieuDe, link, xml: [..] } } · POST { ping: true }
 * Mã nối do bot cấp (/noihoadon trong nhóm TÀI CHÍNH), web chỉ giữ bản băm. Sai mã thì coi như không có trang này.
 */
const express = require('express');
const crypto = require('crypto');
const settings = require('../lib/settings');
const { bam } = require('./cong-chi-phi');

const router = express.Router();
router.post('/cong-hoa-don', async (req, res) => {
  const dung = String((await settings.all()).ke_toan_hoa_don_key || '');
  const gui = bam(req.get('x-hoa-don-key') || '');
  if (dung.length !== 64 || !crypto.timingSafeEqual(Buffer.from(dung), Buffer.from(gui))) return res.status(404).end();
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (req.body?.ping) return res.json({ ok: true });
  const t = req.body?.thu;
  if (!t || !t.id || !Array.isArray(t.xml)) return res.status(400).end();
  const link = /^https:\/\/(drive|docs)\.google\.com\/\S{1,250}$/.test(t.link || '') ? t.link : '';
  try { return res.json({ ok: true, kq: await require('../lib/hoa-don').nhanThu({ id: t.id, tu: t.tu, tieuDe: t.tieuDe, xml: t.xml, link }) }); }
  catch (err) { console.error('[hóa đơn] nhận thư lỗi:', err.message); return res.status(500).json({ ok: false }); }
});
module.exports = { router };
