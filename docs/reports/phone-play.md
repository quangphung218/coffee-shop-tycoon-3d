# Điện thoại cầm dọc: thanh trạng thái, rail 5 tab, thông báo một dòng (#162 #160 #165)

Bản sửa chỉ đổi khổ ≤ 640 px cầm dọc (media `(max-width: 640px) and (min-height: 501px)`). Máy bàn và điện thoại cầm ngang giữ bố cục cũ.

Đo bằng `npm run layout` và `npm run layout -- --locale en`, Chrome 158 trên GPU (`ANGLE Metal Renderer: Apple M2`). Cả hai lượt PASS 324/324.

## Đã đổi

| Phần | Trước | Sau |
| --- | --- | --- |
| HUD | 3 thẻ, 2–3 hàng, cao 152 px ở 390×664 | 1 thanh 52 px: giờ và giai đoạn, tiền gọn ("3,0 tr"), sao, vòng KN cấp quán, tốc độ, tạm dừng |
| Tem, nhãn tuần, thời tiết, sự kiện | Trên HUD | Rời HUD trên điện thoại. Chơi tự do ẩn Tem ở mọi khổ (#165) |
| Tua | Nút trên HUD | Nút trong Tạm dừng, có lý do bằng chữ khi bị chặn (#165) |
| Dock | 8 nút, 2 hàng, cao 136 px | 1 hàng 5 tab: Việc, Menu, Kho, Nhân viên, Thêm. Thêm mở sheet có 4 bảng còn lại |
| Thông báo | Hộp nhiều dòng, tối đa 3 | 1 dòng cao 40 px trên rail. Thông báo có nút hoặc cảnh báo chờ tới lượt, không bị bỏ |
| #160 | Hộp "Khách bỏ đi: 2" đè serve hint | Serve hint ghi "Chạm để nhận order · 2 đã bỏ đi" |

## Số đo phần `rail`

| Khổ | Thanh | Rail | Thanh + rail / chiều cao | Tab |
| --- | --- | --- | --- | --- |
| 320×640 | 52 px | 81 px | 23,2 % | 5 × 58×69 |
| 360×640 | 52 px | 68 px | 21,3 % | 5 × 66×56 |
| 390×844 | 52 px | 68 px | 16,1 % | 5 × 72×56 |
| 412×915 | 52 px | 68 px | 14,9 % | 5 × 77×56 |

Ngưỡng của #162 là 25 %. Cùng phần `rail` chạy trên bản `main` cũ cho FAIL 9/9: thanh 108 px, tỉ lệ 29–44 %, 8 tab.

## Ảnh 390×664

| Trước | Sau |
| --- | --- |
| ![Trước](phone-play/before-390x664-open.png) | ![Sau](phone-play/after-390x664-open.png) |

| Sheet Thêm | Tạm dừng: Tua và camera |
| --- | --- |
| ![Thêm](phone-play/after-390x664-more.png) | ![Tạm dừng](phone-play/after-390x664-pause.png) |

## Máy bàn 1280×800

Bố cục không đổi. Chỉ serve hint gộp số khách bỏ đi (#160).

| Trước | Sau |
| --- | --- |
| ![Trước](phone-play/before-1280x800-open.png) | ![Sau](phone-play/after-1280x800-open.png) |

## Cổng `vite preview`

Nếu một worktree khác giữ cổng `4173`, `check-layout` cũ đo bản build của worktree đó mà không báo. Giờ lệnh so trang chủ với `dist/index.html` và dừng nếu khác. Đặt `LAYOUT_PORT` khác để chạy.

`npm run media` và `perf:frames` khởi server qua `scripts/lib/capture.mjs` và có cùng lỗi. Cả hai giờ dùng chung kiểm tra ở `scripts/lib/preview.mjs`. Test `tests/scripts/preview-own-build.test.ts` quét mọi script trong `scripts/` có `vite preview --strictPort` và đòi kiểm tra này.

## Còn lại

- Số Tem và nhãn tuần chưa vào bảng Việc. Bản sửa này không đổi `src/ui/panels/tasks.ts`.
- Chữ chi tiết của thông báo chỉ còn cho trình đọc màn hình trên điện thoại.
