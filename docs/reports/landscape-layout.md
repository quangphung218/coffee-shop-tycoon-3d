# Màn ngang và dải 641–1023 px: HUD, dock, báo cáo, tab Phong cách quán (#106 #107 #109 #114)

Cả bốn lỗi cùng một lớp: bố cục chỉ tính bề ngang, không tính màn ngang thấp, và dải 641–1023 px chỉ được đo ở 768 px. Bản sửa thêm phần `landscape` vào `npm run layout`. Phần này quét HUD ở mọi bề ngang 320–1440 px, đo dock và dải cảnh 3D, đo thân báo cáo khi màn ngang. Phần `styles` thêm lượt quét tab ô theo bề ngang.

Đo bằng `npm run layout`, Chrome 158 trên GPU (`ANGLE Metal Renderer: Apple M2`). Cột "trước" là `origin/main` 7180c66 với checker mới.

## Breakpoint đã soát

| File | Khối | Dải | Đã soát |
| --- | --- | --- | --- |
| `ui.css` | `max-width: 1439px` | < 1440 | Quét HUD 320–1440 px |
| `ui.css` | `max-width: 1023px` (grid HUD 2 hàng, dock 64 px) | 641–1023 | #106: `fitRow()` giờ chạy cả ở dải này |
| `ui.css` | `max-width: 640px` (HUD gọn, dock lưới 4 cột) | ≤ 640 | #107: thêm khối `and (max-height: 500px)` |
| `ui.css` | `max-width: 389px`, `359px` | ≤ 389 | Quét HUD, phần `small` 320–375 |
| `ui.css` | `max-height: 500px` (bảng phủ hết chiều cao, #78) | màn thấp | Phần `small` (không đổi) |
| `report.css` | `min-width: 1024px and max-height: 760px` | máy bàn thấp | Không đổi |
| `report.css` | `max-width: 1023px`, `640px`, `480px` | ≤ 1023 | #109: thêm khối `max-height: 500px` đặt sau cả ba |
| `panels.css` | `.styles-panel .seg.seg` cột đều | mọi khổ | #114: dưới 1024 px cột theo độ rộng nhãn |

## Số trước/sau

| Ca | Trước | Sau |
| --- | --- | --- |
| #106 HUD mở cửa, 246 khổ (320–1440 px, cao 375 và 800) | FAIL: Tiến độ chồng Điều khiển ở 641–680 px (cả hai save) | PASS, cả lúc chuẩn bị với số cuối game |
| #107 dock 640×360 | 2 hàng, cao 136 px, dải cảnh 96 px | 1 hàng, cao 56 px, dải cảnh 196 px |
| #107 dock 568×320 | Dock che nút "Vẫn mở cửa", không mở được quán | 1 hàng, cao 56 px, dải cảnh 156 px |
| #107 dock 667×375, 740×360, 844×390 | 1 hàng, dải 171, 156, 186 px | Không đổi |
| #109 Báo cáo ngày 568×320 / 640×360 / 667×375 / 812×375 | thân 57 / 97 / 112 / 124 px | 186 / 226 / 241 / 247 px |
| #109 Tổng kết tuần, cùng bốn khổ | thân 57 / 97 / 168 / 168 px | 211 / 251 / 266 / 266 px |
| #114 tab ô, 123 khổ 320–1440 px | Đỏ ở 320–350 px và 641–850 px. Ở 768 px chữ "Biển hiệu" 60,23 px nằm trong ô nội dung 54 px, tràn sang padding, chỉ còn 1,77 px tới mép tab | Mỗi nhãn còn dư ít nhất 2,77 px trong ô nội dung |
| `npm run layout` cả lượt | — | PASS 223/223 |

Ngưỡng: dock một hàng ≤ 76 px, dải cảnh ≥ 150 px, thân báo cáo ≥ nửa chiều cao màn, nhãn tab dư ≥ 2 px, mọi nút ≥ 44 px.

## Đã đổi gì

- **#106**: dưới 1024 px, `fitRow()` (`src/ui/hud/hud.ts`) thêm `.is-tight` khi Hôm nay hoặc Tiến độ chạy qua mép trái Điều khiển. Lúc đó HUD đổi nhóm tốc độ thành nút tốc độ đơn và ẩn chữ "Cấp", như ở ≤ 640 px.
- **#107**: ngang ≤ 640 px và thấp ≤ 500 px thì dock một hàng nút icon 44 px. Tên nút vẫn đọc được bằng trình đọc màn hình (chữ ẩn bằng `clip-path`, không `display: none`). HUD sát mép hơn. Từ 481 px, Điều khiển xếp một hàng. Badge số dời ra góc nút để không che icon.
- **#109**: màn thấp ≤ 500 px thì header báo cáo một dòng: tiêu đề cạnh tab, bỏ icon và dòng phụ. Footer một hàng, dòng tự lưu nằm cạnh nút. Mọi nút cao 44 px.
- **#114**: dưới 1024 px, bốn tab ô vẫn một hàng nhưng cột rộng theo nhãn (phần dư chia đều). Nhãn bỏ padding ngang; dấu tick đã nằm ngoài dòng chữ.

## Không đưa `npm run layout` vào CI

CI chạy `ubuntu-latest`, không có GPU. Ở đó Chrome vẽ WebGL bằng SwiftShader, mỗi khổ phải chờ `#scene.is-ready` (tối đa 60 s), nên cả lượt chậm hơn nhiều. Chữ trên Linux (FreeType) cũng rộng khác macOS (CoreText) vài phần px. #114 cho thấy chừng đó đủ làm một ca đỏ trên máy này và xanh trên máy kia. Job đó sẽ chập chờn, nên chưa thêm. Thay vào đó, `tests/ui/landscape-layout.test.ts` (chạy trong `npm run check`, có trên CI) giữ các luật CSS mà số đo trên dựa vào.
