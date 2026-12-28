# Chữ bị cắt giữa từ, lòi khỏi ô, đè lên nhau (#233, #236, #237, #243)

Loại lỗi này đã quay lại ở 7 issue. `npm run layout` mở đúng các màn bị lỗi, nhưng thiếu luật đo chữ.

## Phép đo mới

`scripts/lib/text-faults.mjs` có 3 luật: `cut`, `outside`, `overlap`. Định nghĩa từng luật nằm ở [media.md](../media.md#kiểm-lề-và-cls). `checkScreen` chạy phép đo trên mọi màn. Phần `small` (bảng màn ngang) và `landscape` (báo cáo ngày 7, Tổng kết tuần) tự đo riêng, nên cũng gọi phép đo này. `cutWords` (#196, #209) đã bỏ. Không có danh sách miễn trừ.

Kết quả trên `main` (`02d200c`), trước khi sửa CSS:

| Cỡ chữ Lớn | Bộ cũ | Bộ có phép đo mới |
| --- | --- | --- |
| Tiếng Việt | 623/623 đạt | 25 màn lỗi trong 617 |
| Tiếng Anh | không chạy lại | 26 màn lỗi trong 617 |

Số kiểm tra giảm từ 623 xuống 617. Ở `checkPrepWords`, hàng "từ không bị bẻ" và hàng "tràn" của khổ 768 px đã gộp thành một.

## Nguyên nhân và cách sửa

Mỗi chỗ lỗi có một cột chữ co về gần 0 px, vì cột bên cạnh giữ nguyên bề ngang. Các luật cũ dựa vào bề ngang màn hình, nên không biết cỡ chữ. Bản sửa dùng `@container` với ngưỡng `em`: ngưỡng theo cả bề ngang khung và cỡ chữ đã chọn.

| Chỗ | Cách sửa |
| --- | --- |
| Ô kết quả của báo cáo, từ 641 px (#233) | Khung hẹp hơn 43em thì Lãi chiếm hàng đầu, ba ô còn lại chia hàng hai. Đủ chỗ cho số 8 chữ số. |
| Ô kết quả trên điện thoại (#236) | Mỗi cột rộng ít nhất bằng từ dài nhất của nó. Dưới 15em, Doanh thu có hàng riêng. |
| Dòng lương Nhân viên, giá gói trong Kho (#237) | Danh sách hẹp hơn 17,3em thì nhãn trạng thái xuống dưới chữ. |
| Phong cách quán | Huy hiệu "Đang dùng" xuống dưới tên. |
| Nhiệm vụ trong báo cáo | Phần thưởng xuống dưới tên nhiệm vụ. |
| Dòng gập trong Việc | Tên và tóm tắt cùng xuống dòng ở dấu cách. |
| Ô nhiệm vụ trong Việc, từ 1024 px | Mỗi ô một hàng khi bảng hẹp hơn 20em. |
| Cài đặt | Nhóm nút xuống hàng khi nhãn còn dưới 10em. |
| Tiêu đề bảng, 641–767 px, cỡ Vừa và Lớn | Ẩn icon trang trí để tiêu đề không đè nút Đóng. |
| Biểu đồ Tổng kết tuần trên điện thoại hẹp | Bảy ngày chia hai hàng. |
| Sổ khách quen trong Việc, bảng hẹp | Bốn mốc chia hai hàng. |
| Mục tiêu tuần trong Việc, bảng hẹp hơn 20em | Số tiền có dòng riêng. |

Bốn hàng cuối không có trong #243. Phép đo thấy chúng ở 667×375, 320×480, hoặc khi mở hết các dòng gập.

Cỡ chữ giữ nguyên, trừ số Lãi. Ở báo cáo trong khung hẹp hơn 15em (điện thoại 320–360 px, cỡ Vừa và Lớn), số Lãi không vượt 13 % bề ngang khung. Nhờ vậy số 8 chữ số vẫn nằm trong thẻ, và cỡ Lớn không làm số nhỏ đi. Trên điện thoại cao 501–740 px, số Lãi giữ 32 px ở mọi cỡ chữ, vì ba khối đầu phải vừa một màn (#184).
