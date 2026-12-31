# Màn mở đầu, camera và chuột trên desktop (#263 #264 #265)

Trang này ghi các lỗi desktop đã sửa trước bản phát hành gộp, cách kiểm và số đo. Mã QA-001 tới QA-009 là mã trong báo cáo nghiệm thu ngày 31/12/2026. Bản gốc để so là `60441fa`.

## Kết luận

- **Màn mở đầu trên desktop thấy trọn mặt tiền quán.** Ảnh tĩnh phủ kín màn từ đầu và trùng với cảnh 3D.
- Xoay camera không còn thấy nhà mất tường. Nhà che quán thì hạ xuống.
- Từ 1920 px, chữ, nút, thẻ, HUD và dock lớn hơn.
- Thời gian mở game gần như không đổi: trung vị chậm hơn tối đa 16 ms.

## Lỗi và cách sửa

| Mã | Lỗi | Cách sửa |
| --- | --- | --- |
| QA-001 | Thẻ menu che cửa, ảnh tĩnh chỉ là khổ dọc | Hai ảnh khổ ngang. Chỗ của cửa tính từ bề ngang thẻ và màn. Đèn đường và cây tránh cửa, xe che cửa không quá 1 giây. |
| QA-002 | Nhà gần mất tường, nhà che quán | Mặt cắt gần của camera lùi ra. `Street.clearView` hạ nhà che quán. |
| QA-003 | Mép hàng ngói bị răng cưa vì hai mặt trùng nhau | Các hàng ngói và nóc không còn mặt trùng. |
| QA-004 | Thông báo che báo cáo ngày | Thông báo chờ tới sáng hôm sau. Riêng thông báo trả lời thao tác của người chơi, như link ván vừa dán, hiện ngay. Đồng phục vừa mở nằm trong thẻ lên cấp của báo cáo. |
| QA-005 | Hai dây bóng: một trên mái, một trên tường | Một dây trên tường. Bóng của cảnh sáng dần cùng bóng của trang. |
| QA-006 | Vật ở gần lộ khối đa diện | Bánh xe, mũ và người đi xe máy tròn hơn. Bóng đèn cũng tròn hơn. |
| QA-007 | Chữ và nút nhỏ trên màn lớn | Biến `--px`: 1,2 từ 1920×900, 1,4 từ 2400×1200. Khi HUD không đủ một hàng, HUD nhỏ lại trước khi ẩn chữ. Trong cửa sổ cao 900–1199 px, báo cáo ngày dùng 1,15. |
| QA-008 | Chuột không có phản hồi | Con trỏ hình tay, vòng sáng khi rê, zoom theo con trỏ, chữ "Bấm" và "Click". |
| QA-009 | Quán lớn nhất tối ở các dãy bàn | Mỗi dãy bàn có một vùng sáng. Số đèn điểm vẫn là 2. |

Bốn mục nhỏ sửa cùng đợt:

- Chip giá buổi tối dễ tách khỏi sàn hơn. Tương phản với vùng sáng quanh quầy ở quán nhỏ lúc 18:45 tăng từ 1,25 lên 1,42. Chip có thêm viền mực đậm.
- Thẻ menu không còn khoảng trống 44 px dưới hai nút nhỏ.
- Dấu tích của tab trong bảng Phong cách nằm trọn trong tab.
- Cỏ và hoa mọc tới mép bãi cỏ, thưa dần ra xa.

## Thời gian mở game

Lệnh: `node scripts/measure-repeat.mjs --base origin/main --runs 5`. Mỗi ô là trung vị và khoảng của 5 lượt, ms. Tải máy lúc đo từ 4,6 tới 6,1.

| Máy | Lần mở | Bản | Menu | Cảnh 3D | Bấm được |
| --- | --- | --- | --- | --- | --- |
| Desktop | Đầu tiên | Trước | 142 (139–144) | 485 (479–514) | 491 (484–520) |
| Desktop | Đầu tiên | Sau | 142 (138–143) | 496 (490–497) | 502 (496–503) |
| Desktop | Sau 10 phút | Trước | 45 (39–49) | 241 (234–248) | 247 (240–254) |
| Desktop | Sau 10 phút | Sau | 43 (38–55) | 251 (240–262) | 257 (245–268) |
| Điện thoại | Đầu tiên | Trước | 766 (764–767) | 3457 (3450–3497) | 3792 (3790–3795) |
| Điện thoại | Đầu tiên | Sau | 771 (766–774) | 3473 (3466–3478) | 3805 (3798–3810) |
| Điện thoại | Sau 10 phút | Trước | 140 (136–146) | 639 (633–657) | 663 (658–682) |
| Điện thoại | Sau 10 phút | Sau | 135 (132–173) | 647 (645–728) | 671 (669–751) |

Trung vị của cảnh 3D tăng 8–16 ms. Có một ô không chồng khoảng: điện thoại, lần đầu, bấm được. Ô này chậm hơn 13 ms, tức 0,3 %.

## Khung hình

Quán lớn nhất, mức Cao, 1920×1080, lúc 18:45, ba lượt mỗi bản. Tải máy lúc đo là 5,2.

| Lúc đo | Trước, p95 | Sau, p95 | Khung quá 20 ms |
| --- | --- | --- | --- |
| Đứng yên | 16,7–16,8 ms | 16,7–16,8 ms | 0 |
| Xoay camera, nhà đang hạ | 16,7–16,8 ms | 16,7 ms | 0 |

Màn làm mới 60 lần mỗi giây, nên 16,7 ms là mức thấp nhất đo được.

## Giới hạn đã biết

- Quán đã mở rộng dài hơn màn mở đầu, nên phần bên phải nằm ngoài màn. Ảnh tĩnh luôn vẽ quán nhỏ. Bản trước cũng vậy.
- Service Worker lưu trước cả bốn ảnh, thêm 81 KB so với bản trước. Lần mở đầu tiên chỉ chờ một ảnh.
- Ở cỡ chữ Lớn trên màn từ 1920 px, thẻ **Ngày mai** của báo cáo ngày cần cuộn. Nút **Sang ngày mới** luôn hiện.
