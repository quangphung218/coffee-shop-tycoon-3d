# Người chơi "đều tay": bấm mỗi 30 phút game và thuê theo gợi ý

Báo cáo này ghi số đo và luật mới cho người chơi đều tay, mức Dễ và giá Người nổi tiếng. Trang dành cho người chỉnh cân bằng.

## Định nghĩa "đều tay"

Người chơi **đều tay** làm một việc mỗi 30 phút game và chỉ thuê người khi báo cáo ngày gợi ý. Bot `phone_tap30` trong `tests/longsim/run.ts` chơi như vậy. Bot cũ `b_steady2` bấm mỗi phút game, nhanh hơn người chơi trên điện thoại.

Mức cần đạt ở Thường: từ 2 cúp trở lên ở ít nhất 70% số tuần 21–40, trên từng seed 1, 42, 7 và 2026.

## Vì sao trước đây không đạt

1. Đội có 1 Pha chế và 1 Phục vụ. Pha chế nhận order và pha mọi ly.
2. Người chơi bấm thưa nên không pha đỡ kịp. Khách đợi Pha chế quá lâu rồi bỏ đi.
3. Báo cáo ngày gợi ý "thuê Phục vụ", vì quán đã có Pha chế.
4. Người chơi thuê thêm Phục vụ. Số ly pha không tăng, chỉ tiền lương tăng.

Lợi nhuận 20 tuần theo đội, mức Thường, bấm mỗi 30 phút, đơn vị triệu đồng:

| Đội | Seed 1 | Seed 42 |
| --- | --- | --- |
| 1 Pha chế, 1 Phục vụ | 2.617 | 2.724 |
| 1 Pha chế, 2 Phục vụ, 1 Dọn dẹp | 2.580 | 2.691 |
| 2 Pha chế, 1 Phục vụ | 4.420 | 4.000 |
| 2 Pha chế, 1 Phục vụ, 1 Dọn dẹp | 4.394 | 3.956 |
| 2 Pha chế, 2 Phục vụ, 1 Dọn dẹp | 4.528 | 4.239 |

Pha chế thứ hai chỉ pha ở 50% tốc độ, nhưng vẫn tăng lợi nhuận 47–69%. Với người bấm mỗi phút, mức tăng là 12–13%. Vì vậy gợi ý thuê Pha chế thứ hai không làm người chơi lỗ.

## Gợi ý mới

Báo cáo ngày hiện "Mỗi khách đợi Pha chế khoảng N phút: thuê Pha chế thứ hai, chọn người nhanh nhất". Nút của dòng này mở tab **Nhân viên**. Gợi ý hiện khi đủ các điều kiện sau:

- Quán có đúng 1 Pha chế và ít nhất 1 Phục vụ.
- Trung bình mỗi khách đợi Pha chế từ `BARISTA_WAIT_MINUTES` (10) phút trở lên.
- Đội còn chỗ.
- Tiền đủ cho chi phí ngày mai và `HIRE_WAGE_DAYS` (7) ngày lương của ứng viên đắt nhất.
- Tự phân vai tắt, hoặc người thuê tiếp theo sẽ được chia vai Pha chế.

Khi Pha chế là chỗ nghẽn, báo cáo không gợi ý thuê thêm Phục vụ. Khi đội đầy, báo cáo không gợi ý thuê ai. Lời khuyên "Thời gian đợi" ở tab **Chỉ số** nói cùng một ý.

Nút **Tuyển** đưa người mới vào đúng vai của gợi ý thuê đầu tiên trong báo cáo tối qua: Pha chế, Phục vụ hoặc Dọn dẹp (`tipHireRole` trong `src/sim/report.ts`). Sau khi thuê một người, nút quay về thứ tự mặc định. Bot `phone_tap30` dùng cùng hàm này.

Cách chọn người ảnh hưởng nhiều. Tỉ lệ tuần 21–40 từ 2 cúp, mức Thường:

| Pha chế thứ hai | Seed 1 | Seed 42 | Seed 7 | Seed 2026 |
| --- | --- | --- | --- | --- |
| Người rẻ nhất, cũng là chậm nhất | 100% | 90% | 100% | 45% |
| Người nhanh nhất | 100% | 100% | 100% | 100% |

Vì vậy gợi ý ghi rõ "chọn người nhanh nhất".

## Kết quả `sim:long`

Mỗi ô ghi bốn seed 1 / 42 / 7 / 2026, tuần 21–40. "Trước" là `main` tại `3e24737`.

| Bot, độ khó | Chỉ số | Trước | Sau | Biên |
| --- | --- | --- | --- | --- |
| `phone_tap30`, Thường | từ 2 cúp | 0 / 0 / 0 / 0% | 100 / 100 / 100 / 100% | mỗi seed ≥ 70% |
| `phone_tap30`, Dễ | từ 2 cúp | chưa đo | 100 / 100 / 100 / 100% | mỗi seed ≥ 70% |
| `bbsc_tap30`, Thường | từ 2 cúp | 100 / 95 / 100 / 95% | 100 / 95 / 100 / 95% | chỉ in |
| `bbsc_tap30`, Dễ | từ 2 cúp | chưa đo | 100 / 95 / 100 / 55% | chỉ in |
| `b2_tap30`, Thường | từ 2 cúp | 0 / 0 / 0 / 0% | 0 / 0 / 0 / 0% | chỉ in |
| `b2_hi_weekly`, Thường | 3 cúp | 95 / 90 / 90 / 90% | 95 / 90 / 90 / 90% | trung bình ≥ 70% |
| `b2_hi_weekly`, Dễ | 3 cúp | 100 / 95 / 95 / 0% | 100 / 95 / 95 / 80% | mỗi seed ≥ 50%, trung bình ≥ 80% |
| `b2_spend_train`, Dễ | 3 cúp | 5 / 30 / 0 / 0% | 5 / 40 / 0 / 0% | trung bình ≤ 30% |
| `b2_train`, Dễ | 3 cúp | 15 / 5 / 0 / 0% | 20 / 5 / 0 / 0% | trung bình ≤ 20% |
| `b2_wage_train`, Dễ | 3 cúp | 20 / 5 / 0 / 0% | 25 / 5 / 0 / 0% | trung bình ≤ 30% |
| `b2_price130`, Dễ | 3 cúp | 0 / 15 / 0 / 0% | 0 / 15 / 0 / 5% | trung bình ≤ 20% |
| `d_manage`, Dễ | 3 cúp | 100 / 100 / 100 / 100% | 100 / 100 / 90 / 100% | trung bình ≥ 70% |

`phone_tap30` không được 3 cúp ở Thường, đúng ý "chơi đều tay thì 2 cúp". Ở Dễ, seed 42 được 3 cúp 15% số tuần. Mọi bot cũ ở Thường có số cúp từng tuần giống hệt bản trước.

`b2_tap30` không thuê Pha chế thứ hai, nên vẫn dưới 2 cúp. `bbsc_tap30` luôn thuê người rẻ nhất. Ở Dễ seed 2026, người rẻ nhất chậm nên bot chỉ đạt 55%.

Ở Khó, `phone_tap30` cũng được từ 2 cúp ở 100% số tuần trên cả bốn seed. `sim:long` không có biên cho mức Khó.

## Mức Dễ: seed 2026

Ở Dễ, `b2_hi_weekly` được 3 cúp ở 100 / 95 / 95 / 0% số tuần 21–40. Seed 2026 thuê một Pha chế có tốc độ 0,80, thấp nhất trong game, rồi giữ người đó 40 tuần. Quán phục vụ ít hơn khoảng 15% khách, nên điểm dừng ở 81–88.

Ứng viên ở Dễ giờ có tốc độ ít nhất 0,85 (`minCandidateSpeed` trong `src/sim/data/difficulty.ts`). Lương tính theo tốc độ mới. Thường và Khó giữ nguyên, và chuỗi ngẫu nhiên không đổi.

Tỉ lệ 3 cúp tuần 21–40 của `b2_hi_weekly` theo tốc độ thấp nhất. Bốn seed sau không nằm trong bộ kiểm:

| Tốc độ thấp nhất | 1 | 42 | 7 | 2026 | 3 | 11 | 99 | 777 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0,80 (cũ) | 100% | 95% | 95% | 0% | 100% | 100% | 95% | 25% |
| 0,83 | 100% | 95% | 95% | 80% | – | – | – | – |
| **0,85** | 100% | 95% | 95% | 80% | 100% | 100% | 95% | 25% |
| 0,87 | 100% | 95% | 100% | 80% | – | – | – | – |
| 0,90 | 100% | 95% | 80% | 45% | 100% | 100% | 90% | 45% |
| 0,92 | 100% | 95% | 85% | 85% | – | – | – | – |
| 0,95 | 100% | 95% | 95% | 100% | 100% | 100% | 95% | 90% |
| 1,00 | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 90% |

Mức 0,95 tốt nhất cho bot này, nhưng làm hai bot khác vượt biên có sẵn ở Dễ:

| Biên có sẵn | 0,80 | 0,85 | 0,87 | 0,92 | 0,95 |
| --- | --- | --- | --- | --- | --- |
| `b2_spend_train` 3 cúp tuần 9–40, tối đa 30% | 7,8% | 8,6% | 9,4% | 32,8% | 35,2% |
| Thử thách của `b_steady2`, tối đa 70% | 65% | 65% | 64% | 65% | 77,5% |

Vì vậy bản này chọn 0,85, giữa dải 0,83–0,87 đạt mọi biên. Mức 0,90 lại kém 0,85 ở seed 7 và 2026. Bot thuê người rẻ nhất. Khi nhiều ứng viên cùng tốc độ, bot chọn người khác, có đặc điểm khác.

**Còn lại:** seed 777 vẫn chỉ được 25%. Seed này không nằm trong bộ kiểm.

## Tuần 1 ở Dễ

Bot `f_bad` thuê hết ứng viên làm Pha chế và chạy mọi chiến dịch mỗi ngày. Bot mới `f_split` cũng vậy nhưng chia vai Pha chế, Phục vụ, Dọn dẹp. Bản này thử tăng mục tiêu lợi nhuận tuần 1 của Dễ, rồi giữ mức 26 triệu.

Số ván 3 cúp, thuê trước, bật món mới, 10 seed:

| Bot | Dễ, 26 triệu (đang dùng) | Dễ, 28 triệu (đã thử) | Thường | Khó |
| --- | --- | --- | --- | --- |
| `f_bad` | 9/10 | 7/10 | 1/10 | 0/10 |
| `f_split` | 10/10 | 9/10 | 3/10 | 0/10 |
| b–e, thuê trước | 40/40 | 34/40 | 29/40 | 26/40 |
| b–e, nhập trước | 34/40 | 23/40 | 22/40 | 15/40 |

**Chưa đạt mức mong muốn** là tối đa 5/10 cho cả hai bot. Không mục tiêu lợi nhuận nào đạt cả hai điều kiện. Bảng dưới ghi các mức đã thử:

| Mục tiêu Dễ | `f_bad` | `f_split` | b–e nhập trước, cần ≥ 22/40 | b–e thuê trước, cần ≥ 29/40 |
| --- | --- | --- | --- | --- |
| 27 triệu | 7/10 | 10/10 | 28/40 | 39/40 |
| 28 triệu | 7/10 | 9/10 | 23/40 | 34/40 |
| 28,5 triệu | 6/10 | 8/10 | 21/40 | 33/40 |
| 29 triệu | 6/10 | 8/10 | 15/40 | 31/40 |
| 30 triệu | 4/10 | 6/10 | 12/40 | 26/40 |

Nguyên nhân là điểm tuần chỉ tính một nửa tiền dụng cụ (`UPGRADE_AMORTIZE_WEEKS`). Lợi nhuận thật của `f_bad` là 19,5 triệu, nhưng lợi nhuận tính điểm là 24,3 triệu, gần bằng `c_tools` (25,4 triệu). Nếu tuần 1 tính đủ tiền dụng cụ và mục tiêu là 25 triệu, hai bot còn 4/10 và 5/10. Khi đó b–e được 31/40 và 40/40. Số này chấm lại từ log, chưa chạy thật. Cách đó bỏ luật E-11 ở tuần 1 của Dễ, nên cần chủ quán quyết.

Mức 28 triệu lấy của b–e 17 ván 3 cúp trên 80, nhưng chỉ lấy của hai bot kia 3 ván trên 20. Mức đó làm người chơi hợp lý thiệt nhiều hơn, nên bản này không dùng. Hai bot vẫn lời ít hơn bot a–e tốt nhất.

## Người nổi tiếng

Giá giảm từ 1.500.000 đ xuống 1.200.000 đ. Bảng ghi thay đổi lợi nhuận tuần khi chạy một chiến dịch từ ngày 4, trung bình 6 seed, đơn vị triệu đồng:

| Độ khó, đội | Mạng xã hội | Người nổi tiếng trước | Người nổi tiếng sau |
| --- | --- | --- | --- |
| Dễ, 1 Pha chế | 1,0 | 0,4 | 0,8 |
| Thường, 1 Pha chế | 1,1 | 0,6 | 0,9 |
| Khó, 1 Pha chế | 1,0 | −2,1 | 0,8 |
| Dễ, 2 Pha chế và 1 Phục vụ | 1,9 | 1,7 | 2,0 |
| Thường, 2 Pha chế và 1 Phục vụ | 1,6 | 1,4 | 1,7 |
| Khó, 2 Pha chế và 1 Phục vụ | 1,2 | 0,5 | 1,1 |

Ở Khó, giá cũ làm ba seed thiếu tiền nhập hàng ngày sau, mỗi seed lỗ 3,5–6,5 triệu. Với giá mới, Mạng xã hội lợi hơn khi quán có 1 Pha chế. Người nổi tiếng lợi hơn khi quán có 2 Pha chế ở Dễ và Thường, vì đội đủ sức phục vụ thêm khách. Cột "trước" của Dễ đo với tốc độ thấp nhất 0,90. Ở giá 1.000.000 đ, Người nổi tiếng thắng ở mọi mức khi quán có 2 Pha chế, nên bản này không giảm tới đó.

## Test

| Test | Kiểm gì |
| --- | --- |
| `tests/sim/second-barista-tip.test.ts` | Mọi điều kiện của gợi ý, chữ ở hai ngôn ngữ, vai của người mới thuê |
| `tests/sim/candidate-speed.test.ts` | Tốc độ thấp nhất ở Dễ, ngày 1 và mỗi sáng; Thường và Khó giữ nguyên |
| `tests/longsim/tap-normal.sim.ts`, `tap-easy.sim.ts` | Biên của người chơi đều tay, từng seed |
| `tests/integration/p22-strategies.test.ts` | `f_split`, mức trần 3 cúp của hai bot, Người nổi tiếng lãi ở cả ba mức |
| `npm run layout`, phần `report` | Câu gợi ý hiện đủ chữ ở 360, 390, 768 và 1280 px |
