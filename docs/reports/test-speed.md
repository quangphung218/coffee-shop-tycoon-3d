# Test nhanh hơn, cùng ván, cùng seed, cùng ngưỡng

Báo cáo này ghi cách `npm run check` chạy ít việc hơn, số đo trước và sau, và kết quả đột biến.

## Kết quả

Máy của GitHub Actions chênh nhau tới 1,9 lần. Vì vậy mỗi lượt được quy về cùng tốc độ bằng 86 file test không đổi.

| Bản | `vitest run` đo được | Quy về cùng tốc độ |
| --- | --- | --- |
| Trước, 5 lượt CI | 303, 332, 403, 442, 643 giây | 303, 301, 302, 315, 343 giây |
| Sau, 3 lượt CI | 426, 352, 446 giây | 253, 251, 255 giây |

Thời gian giảm khoảng 17 %. Mục tiêu 3 phút chưa đạt. Muốn đạt phải chia shard trong `.github/workflows/check.yml`.

## Đã đổi gì

1. Bốn file ván dài được tách theo cấu hình ván: `p22-strategies`, `p23-long-run`, `street-stories`, `level-balance`. Mỗi ván chơi một lần trong một file.
2. File mở đầu bằng `// @long-game` được gộp thành một module (`tests/setup/longGames.ts`). Mỗi ván tốn ít hơn khoảng 25 % thời gian CPU.
3. File không để lại trạng thái dùng chung module trong một worker (`tests/setup/projects.ts`). `tests/setup/page.ts` dọn trang jsdom trước mỗi file.
4. `npm run test:changed` chạy các test nhắc tên file đã đổi. Sửa `week.ts` thì 47 file chạy trong 15 giây, khi máy có load 18.

Các ván in ra 646 dòng số liệu. Bản mới in giống hệt bản cũ.

## Đột biến

Chạy bằng `scripts/mutate.mjs`: mỗi lượt đổi một chỗ trong code, rồi xem test nào đỏ.

| Vùng | Số đột biến | Kết quả |
| --- | --- | --- |
| `src/sim/week.ts`, `src/sim/economy.ts` | 70 trong 370 | Còn 6 chỗ không test nào trong bộ đã chạy bắt được. |
| `src/ui/screens/weekEnd.ts`, `src/ui/core/format.ts` | 79 trong 578 | Còn 23 chỗ, đều ở `weekEnd.ts`. |

Một test đã xoá: `economy.test.ts`, adds up staff wages and handles no staff. Bốn test khác bắt đủ các đột biến mà nó bắt, trong đó có `settleDay` records costs, pays wages and rent.

Các test đã thêm giữ bốn điều:

- Phần tiền nâng cấp tính vào điểm tuần.
- Nhân viên của save cũ, chưa có cấp.
- Trả tiền khi số tiền vừa đủ.
- Làm tròn tiền trên điện thoại.
