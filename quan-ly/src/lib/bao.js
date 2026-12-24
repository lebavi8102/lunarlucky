/** Câu báo hiện 1 lần ở trang kế tiếp. */
module.exports.bao = (req, type, message) => { req.session.flash = { type, message }; };
