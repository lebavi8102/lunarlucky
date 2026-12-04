// Chế độ lễ tân của bot Fanpage: không gọi AI thật (không tốn tiền)
const assert = require('assert');
const lt = require('../src/lib/le-tan');
assert.strictEqual(lt.on({}), true, 'chưa cài thì bật (chủ shop chọn 04/12)');
assert.strictEqual(lt.on({ messenger_le_tan: '1' }), true);
assert.strictEqual(lt.on({ messenger_le_tan: '0' }), false);
for (const t of ['send_price_images', 'transfer_to_human', 'request_callback']) assert.ok(lt.TOOLS.includes(t), t);
for (const t of ['send_product_photo', 'prepare_order', 'confirm_order', 'give_voucher', 'search_products']) assert.ok(!lt.TOOLS.includes(t), `không được có ${t}`);
const p = lt.prompt({ shop_name: 'Lunar Lucky' });
for (const k of ['MỤC ĐÍCH', 'SỐ LƯỢNG', 'TẦM GIÁ', 'send_price_images', 'KHÔNG BAO GIỜ tự giảm giá', 'không bao giờ nói mình là người thật'.replace('không', 'Không')]) assert.ok(p.includes(k), k);
console.log('✔ le-tan: công tắc, công cụ giới hạn, lời dặn đủ ý');
