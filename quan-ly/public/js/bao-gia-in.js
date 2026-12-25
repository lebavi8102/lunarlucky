/* Quá 1 trang A4 thì thu gọn ảnh, chỗ ký; vẫn quá thì sang trang có chừa lề trên, dưới */
const to = document.querySelector('.to'); const lop = document.body.classList; const qua = () => to.offsetHeight > (to.offsetWidth / 210) * 297 + 1;
const vua = () => { lop.remove('gon', 'dai'); if (!qua()) return; lop.add('gon'); if (qua()) { lop.remove('gon'); lop.add('dai'); } };
addEventListener('load', async () => { await document.fonts.ready; if (to) vua(); if ('tuIn' in document.body.dataset) setTimeout(() => print(), 300); });
document.querySelector('[data-in]').addEventListener('click', () => print());
