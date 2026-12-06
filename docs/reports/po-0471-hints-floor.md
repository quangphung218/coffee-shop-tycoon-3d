# PO v0.47.1 việc 2 + 3 và UX-511: gợi ý thuê người, sàn không-decor, lợi nhuận tuần

Báo cáo PO v0.47.1 (06/12/2026) nêu hai chỗ lệch: quán 1 nhân viên rơi xuống 1 cúp từ tuần 10 mà gợi ý lại bảo đặt giá Cao (việc 2), và quán không mua decor được 3 cúp ở tuần 9–20 rồi 1 cúp ở tuần 21–30 (việc 3). Designer báo UX-511: một khoản có ba tên, màn tổng kết tuần có hai số lợi nhuận.

## Việc 2: gợi ý thuê người

- `sizeGoalHint` (`src/ui/weekGoal.ts`): dưới 2 cúp và dưới 2 nhân viên thì trả "Thuê người phục vụ để giữ 2 cúp." (chưa có Pha chế thì "Thuê Pha chế để giữ 2 cúp.") kèm nút "Mở Nhân viên". Đủ 2 cúp hoặc đủ 2 người thì giữ gợi ý giá như trước.
- Tổng kết tuần (`lateHintsBlock`, `src/ui/screens/weekEnd.ts`): gợi ý thuê người hiện từ tuần 2, không còn chặn ở tuần 8. Dòng gợi ý dưới "Mục tiêu:" bỏ câu thuê người để màn hình chỉ nói một lần.
- Test `tests/ui/po-hire-hint.test.ts`: bot `c_spend` chơi tới hết tuần 10 (Dễ, seed 2026, 1 cúp, 1 Pha chế), lưu vào Ô lưu 1 rồi nạp lại. Tổng kết tuần có "Thuê người phục vụ.", Việc tuần 11 có câu thuê người, nút mở Nhân viên, không có "Đặt giá Cao".

## Việc 3: sàn không-decor từ tuần 9

`NON_DECOR_FLOOR_WEEKS` đổi từ `[21, 30]` sang `[9, 30]`, `NON_DECOR_FLOOR_RATIO` từ 1,6 xuống 1,45 (`src/sim/data/week.ts`).

Chấm lại bằng cách tính lại điểm các tuần đã chạy (seed 1/42/7/2026, tuần 9–40, trung bình 4 seed), rồi chạy thật để xác nhận:

| Tỉ lệ, tuần áp sàn | `b2_nodecor` Thường: 3 cúp / dưới 2 | Dễ: 3 cúp / dưới 2 | Khó: 3 cúp / dưới 2 |
|---|---|---|---|
| 1,6, tuần 21–30 (cũ, chạy thật) | 32,8% / 30,5% | 29,7% / 26,6% | 30,5% / 31,2% |
| 1,4, tuần 9–30 | 38,3% / 0% | 36,7% / 1,6% | |
| **1,45, tuần 9–30 (mới, chạy thật)** | **11,7% / 0%** | **7,0% / 1,6%** | 18,8% / 0,8% (tính lại) |
| 1,5, tuần 9–30 | 10,9% / 3,1% | 5,5% / 3,1% | 18,8% / 4,7% |
| 1,55, tuần 9–30 | 10,9% / 25,8% | 5,5% / 12,5% | 18,8% / 30,5% |
| 1,5, tuần 9–40 | 10,9% / 4,7% | 5,5% / 5,5% | 18,8% / 7,8% |

- Chọn 1,45 vì nằm giữa hai mức gãy: 1,4 để 3 cúp 37–38%, 1,55 đẩy dưới 2 cúp lên 12–26%.
- Tuần 31–40 không áp sàn: áp ở đó chỉ thêm tuần dưới 2 cúp, 3 cúp không đổi (`LEVEL_CURVE` đã giữ hàng mục tiêu).
- `b_steady2`: tỉ lệ tổng cấp / cấp không-decor thấp nhất tuần 9–40 là 1,629 (Thường, Dễ), Khó không đổi hàng tới 1,6. Hàng mục tiêu của nó không đổi.
- `d_manage`, `c4_set`, `b2_hi_weekly`, `b2_train`, `b2_wage_train` tính lại ở 1,45 cho đúng số cũ.
- Thử thách tuần đọc cùng hàng (`sizeGoalRowOf`): `b2_nodecor` hoàn thành 90% (Thường) / 88% (Dễ) thử thách tuần 9–20, trước và sau như nhau.
- Gate mới `TWO_WAY_MEANS` (`tests/longsim/suite.ts`): `b2_nodecor` tuần 9–40, trung bình 4 seed, 3 cúp ≤ 20% và dưới 2 cúp ≤ 10%. Band cũ giữ nguyên.

## UX-511: một tên, một số lợi nhuận

- Một tên "trừ dần tiền nâng cấp" (`UPGRADE_CHARGE_LABEL`): dòng Việc "Trừ dần tiền nâng cấp tuần này: X", công thức "Lãi các ngày X − trừ dần tiền nâng cấp Y = Z", dòng luật dưới Lợi nhuận tuần.
- Bảng "So với tuần N" lấy lợi nhuận tuần đã trừ (`weekCompare` trong `src/sim/stats.ts`), cùng số với khối Lợi nhuận tuần. Tuần chấm trước khi chia tiền nâng cấp (không có `upgradeCharge`) giữ lãi các ngày.
- Nút "Về menu" đổi thành "Về màn hình chính".
- `tests/ui/copy-consistency.test.ts` chặn "khấu hao", "Nâng cấp … gánh", "trừ tiền nâng cấp", "Về menu".

## Kết quả kiểm

Xem mục Kiểm tra trong PR.
