# Quản lý Lunar Lucky

Phần mềm quản lý riêng: hàng hóa, kho, mua hàng, đơn sỉ/lẻ, công nợ, trả hàng, sổ quỹ, báo cáo. Không dùng chung code, dữ liệu hay tài khoản với web lunarlucky.vn.

- Chạy: `npm install` rồi `npm start` (cổng 3080). Trên máy dùng SQLite ở `data/`, trên mạng dùng MySQL.
- Dùng thật từ 24/12/2026: biểu tượng ngoài Desktop chạy `mo-phan-mem.vbs`, số liệu thật ở `data/quan-ly.sqlite` (không thử trên file này).
- Thử: `npm test`. Thử trên MySQL của máy: đặt `THU_MYSQL=mysql://root@127.0.0.1:cổng/tên` (bài thử xóa sạch dữ liệu trong đó).
- Lần đầu mở sẽ hiện trang tạo tài khoản đầu tiên.

Phân quyền (`users.vai`): `chu` làm mọi việc; `nha` (người nhà) bán hàng, đơn, thu tiền, kho; `ketoan` đơn, thu tiền, sổ quỹ, nhà cung cấp. `xem_von` mở thêm giá vốn và phần liên quan. Đường dẫn nào chưa khai trong `src/lib/quyen.js` thì chỉ chủ vào được, nên thêm trang mới phải khai ở đó. Thử: `node test/quyen.js`.

Hỏi số liệu (`/hoi`): chỉ xem. Câu bấm sẵn tra thẳng; câu gõ tay gửi Gemini gói miễn phí để chọn hàm tra trong `src/lib/hoi.js`, phần mềm tự tra và trả lời. Google có thể đọc nội dung gói miễn phí, nên `src/lib/gemini.js` che tên, số điện thoại, email trước khi gửi và không gửi số liệu. Khóa do chủ dán ở Cài đặt, nằm trong `settings.mat_gemini`, không vào trang hay file Excel. Quyền xét lại cho từng hàm. Thử (AI giả, không gọi Google): `node test/hoi.js`.

Biến môi trường khi đưa lên mạng: `NODE_ENV=production`, `DATABASE_URL` (mysql://…), `DB_SSL_CA` (nếu nhà cung cấp cần), `SESSION_SECRET`, `MA_CAI_DAT` (mã để tạo tài khoản đầu tiên), `WEB_KEY` (nối với web, để trống nếu chưa nối), `WEB_URL`.

Nhận đơn từ web: phần mềm tự hỏi web 2 phút một lần qua cổng chỉ đọc `/cong-quan-ly` (nhánh `cong-quan-ly` của dự án lunar, cần `QUAN_LY_KEY` trùng `WEB_KEY`, từ 24 ký tự). Đơn web tự đổi theo web cho tới khi có người sửa đơn đó ở đây.

Món lẻ và đóng hộp: món lẻ (`products.loai = mon`) nhập kho theo lô hạn sử dụng; mẫu hộp có công thức thì phiếu đóng hộp trừ món (hạn gần trước), cộng hộp, ghi giá vốn thật vào đơn. Mẫu chưa có công thức vẫn chạy như cũ. Code: `src/lib/lo.js`, `src/lib/dong-hop.js`.

Nhập, xuất file: `src/lib/doc-xlsx.js` đọc .xlsx (tự viết, có giới hạn dung lượng), `src/lib/nhap-file.js` nhập hàng hóa / kiểm kho / nhập hàng (có dòng sai thì cả file không ghi), `src/lib/xuat-file.js` các cột file xuất (cột tiền vốn chỉ có khi được xem giá vốn). Phiếu kiểm kho: `src/lib/kiem.js`, bảng `phieu_kiem`, mã KK000001; lưu tạm không đổi kho, dòng chưa đếm giữ nguyên tồn. Trang nào cũng xuất bằng `?xuat=1`, in bằng `?in=1`. File `Phieu kiem hang Lunar Lucky.xlsx` trên Desktop nhập thẳng được ở Kiểm kho. Thử: `node test/nhap-file.js`.

Tạo set quà (`/tao-set`): chọn món cho 1 giỏ × số giỏ, so với hàng còn tự do (đã trừ đơn đang chờ và hàng không đủ hạn) để ra số phải mua; lưu thành mẫu có công thức hoặc thành đơn. Code: `src/lib/tao-set.js`.

Báo giá và giao nhiều đợt: báo giá (`bao_gia`) in theo khung `bao-gia/mau-lunar`, chốt một lần thành đơn với đúng giá đã báo. Đơn chia đợt (`giao_dot`, `giao_dot_dong`) trừ kho theo từng đợt đã giao, giao đủ thì đơn tự hoàn thành và mới tính doanh thu. Thông tin công ty in trên giấy: `src/lib/cong-ty.js`. Code: `src/lib/bao-gia.js`, `src/lib/giao.js`. Thử: `node test/bao-gia.js`.

Hóa đơn VAT mua hàng (`/hoa-don-vat`, quyền `ncc`): đọc file XML hoặc .zip (`src/lib/doc-hoa-don.js`), ghép với phiếu nhập và soi sai lệch (`src/lib/hoa-don-vat.js`), đọc Gmail 5 phút một lần (`src/lib/doc-thu.js`, chỉ dùng lệnh đọc, không đánh dấu hay xóa thư). Tự ghép khi đúng mã số thuế bên bán và tổng tiền lệch không quá 1,000đ; bên bán mới thì hỏi lại rồi nhớ mã số thuế. Đơn giá nhập là giá đã gồm VAT. Phần mềm không kiểm chữ ký số và một hóa đơn chỉ gắn với một phiếu nhập. Mật khẩu ứng dụng Gmail do chủ dán ở Cài đặt, nằm trong `settings.mat_gmail`, không vào trang hay bản sao. `IMAP_URL` chỉ để thử trên máy. Thử (hộp thư giả, không gọi Google): `node test/hoa-don-vat.js`.

Chi phí từ bot Telegram (`src/lib/bot-chi.js`): 5 phút một lần lấy cả sổ của bot kế toán qua cổng `/cong-chi-phi` bên web, ghi vào `expenses` với `web_id`, nên không trùng và khoản sửa, xóa bên bot thì ở đây đổi theo. Mã nối do bot cấp (`/noiphanmem` trong nhóm TÀI CHÍNH), dán ở Cài đặt. Khoản nhập hàng của bot và khoản chi bằng tiền riêng chỉ hiện, không cộng vào quỹ. Thử: `node test/bot-chi.js`. Khoản do người nhà bỏ tiền riêng có `nguoi_ung`: công ty nợ lại (Sổ quỹ → Công ty nợ lại), khoản `hoan_ung` là công ty trả lại. Người chi và loại chọn ngay ở bảng Sổ quỹ (`sua_tay`): phần mềm gửi ngay lựa chọn đó về cho bot, bot nhận rồi thì `sua_tay` tắt, hai bên khớp nhau và ai sửa sau thì theo người đó. Web chưa nhận được thì ở đây vẫn giữ lựa chọn, lần lấy sau gửi lại.

Kiểu dáng (24/12/2026): bố trí theo KiotViet, màu và cỡ khai ở dòng `:root` đầu `public/css/quan-ly.css`; phông Plus Jakarta Sans vì có đủ dấu tiếng Việt và chữ số rộng bằng nhau (cột tiền thẳng hàng). Đầu trang 1 hàng từ 1240px, hẹp hơn thì 2 hàng.

Điện thoại (dưới 900px): Tổng quan, Hóa đơn, chi tiết đơn, Hàng hóa, Khách hàng theo app KiotViet; khối chỉ có trên điện thoại dùng class `dt`, đầu trang ở `views/_dt-dau.ejs`. Máy tính giữ bảng như cũ.

Chạy chung máy chủ với web: web gọi `nhung.js`, mở theo tên miền riêng (`QUAN_LY_HOST`), database `quan_ly` riêng, biến môi trường đều có tiền tố `QUAN_LY_`. Chuyển số liệu: Cài đặt → Tải bản sao, rồi Nạp bản sao ở nơi mới (chỉ khi nơi đó chưa có đơn, kho, thu chi). Code: `src/lib/ban-sao.js`. Thử: `node test/ban-sao.js`.
