# #133 Sự kiện ngày mới, có sự kiện cho người chơi chọn

Báo cáo này ghi 6 sự kiện ngày mới từ tuần 3, luật rút lịch tuần mới, và số `sim:long` trước và sau.
Luật và con số của từng sự kiện ở [spec/week-7-days.md](../spec/week-7-days.md#sự-kiện-và-thời-tiết).
Code và trạng thái ở [architecture.md](../architecture.md#sự-kiện-ngày-133).

## Kết quả

- Tuần 1–2 của mọi seed giữ lịch cũ. Test so 207 seed với lịch rút ở commit `3f2e288` (`tests/sim/fixtures/week12-plans.json`).
- Từ tuần 3, qua 40 tuần và 4 seed (1, 42, 7, 2026), cả 6 sự kiện mới đều xuất hiện trên mỗi seed. Không tuần nào lặp tập sự kiện của tuần trước.
- Bot `sim:long` không trả lời sự kiện. Mọi band giữ nguyên, không nới band nào. 36/36 test pass cả trước và sau.

## Sự kiện mới

| Sự kiện | Loại | Hook trong sim |
| --- | --- | --- |
| Cúp điện | Tự động | Máy pha dừng 60 phút; việc khác vẫn chạy. |
| KOL ghé quán | Tự động | Phục vụ KOL trong 15 phút: điểm ngày +0,3 sao; chậm: −0,3 sao. |
| Kiểm tra vệ sinh | Tự động | Mỗi bàn bẩn −0,1 sao điểm ngày (tối đa −0,5); quán sạch +2 Tem. |
| Khách đoàn | Chọn | Giữ kho 12 ly, thu trước 80%, đoàn tới 09:00–10:30. |
| Quầy lễ hội | Chọn | Trả phí, lượt ghé +25%, kiên nhẫn −15%. |
| Nhà cung cấp chào hàng | Chọn | Mua ngay 5 gói một nguyên liệu, giảm 30%. |

Người chơi trả lời bằng nút Nhận hoặc Bỏ qua ở bảng Việc, trong giờ chuẩn bị.
Không trả lời thì tính là Bỏ qua.
Báo cáo ngày có dòng "Sự kiện: <tên> (Đã nhận/Bỏ qua) → +X đ / −Y★".

## Tần suất sự kiện

Bảng dưới đếm số ngày mỗi tuần, trung bình tuần 3–40 của seed 1, 42, 7, 2026.

| Sự kiện | Trước #133 | Sau #133 |
| --- | --- | --- |
| Hội chợ | 2,68 | 2,39 |
| Tăng giá nhập | 2,69 | 2,43 |
| Ngày thường | 1,63 | 0,14 |
| Cúp điện | 0 | 0,49 |
| KOL ghé quán | 0 | 0,37 |
| Kiểm tra vệ sinh | 0 | 0,46 |
| Khách đoàn | 0 | 0,33 |
| Quầy lễ hội | 0 | 0,17 |
| Chào hàng | 0 | 0,23 |
| Tuần lặp tập sự kiện tuần trước | 148/152 | 0/152 |

Bản đầu dùng tỉ lệ hội chợ 25% và tăng giá 20%.
Khi đó hội chợ còn 1,76 ngày và tăng giá còn 1,41 ngày mỗi tuần.
Ba test cân bằng lệch biên: `e05-payback`, `e16-challenges`, `p23-long-run`.
Bản cuối giữ hội chợ và tăng giá ở 37% mỗi loại, nên doanh thu và chi phí tuần gần như cũ.
Ba test đó pass mà không đổi biên.

## `sim:long` trước và sau

Lệnh: `VITEST_MAX_WORKERS=2 npm run sim:long`.
"Trước" chạy trên bản `git archive` của `3f2e288`, "sau" chạy trên bản sao của nhánh này.
Bảng ghi trung bình 4 seed.

| Độ khó | Bot | Số đo | Band | Trước | Sau |
| --- | --- | --- | --- | --- | --- |
| Thường | `b2_hi_weekly` | 3 cúp tuần 21–40 | ≥ 70% | 91,3% | 91,3% |
| Thường | `b2_nodecor` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 11,7% / 0% | 11,7% / 0,8% |
| Thường | `b2_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 10,2% / 0% | 8,6% / 0% |
| Thường | `b2_wage_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 30% / ≤ 10% | 10,2% / 0% | 9,4% / 0% |
| Thường | `b2_spend_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 30% / ≤ 10% | 17,2% / 0% | 18,8% / 0% |
| Thường | `b2_price130` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 11,7% / 0,8% | 14,1% / 0% |
| Thường | `b2_price150` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 15% | 5,5% / 7% | 5,5% / 5,5% |
| Thường | `b2_price70` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 5% / ≤ 80% | 0% / 61,7% | 0% / 67,2% |
| Thường | `d_manage`, `c4_set` | 3 cúp tuần 21–40 | ≥ 70% | 100% | 100% |
| Thường | `b_steady2` | thử thách tuần 21–40 | 40–70% | 69% | 66% |
| Thường | `d_manage` | thử thách tuần 21–40 | 70–95% | 93% | 91% |
| Dễ | `b2_hi_weekly` | 3 cúp tuần 21–40 | ≥ 70% | 73,7% | 72,5% |
| Dễ | `b2_nodecor` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 7% / 1,6% | 3,1% / 0,8% |
| Dễ | `b2_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 3,9% / 0% | 5,5% / 0% |
| Dễ | `b2_wage_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 30% / ≤ 10% | 6,3% / 0% | 7% / 0% |
| Dễ | `b2_spend_train` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 30% / ≤ 10% | 9,4% / 0% | 7,8% / 0% |
| Dễ | `b2_price130` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 10% | 6,3% / 0% | 6,3% / 0% |
| Dễ | `b2_price150` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 20% / ≤ 15% | 2,3% / 1,6% | 1,6% / 0,8% |
| Dễ | `b2_price70` | 3 cúp / dưới 2 cúp tuần 9–40 | ≤ 5% / ≤ 80% | 0% / 60,2% | 0% / 64,1% |
| Dễ | `d_manage`, `c4_set` | 3 cúp tuần 21–40 | ≥ 70% | 100% | 100% |
| Dễ | `b_steady2` | thử thách tuần 21–40 | 40–70% | 66% | 65% |
| Dễ | `d_manage` | thử thách tuần 21–40 | 70–95% | 81% | 79% |

Lời hứa E-21 theo từng seed cũng giữ.
`b_steady2` được đúng 2 cúp ở 100% tuần 21–40 trên cả 8 lượt (2 độ khó × 4 seed), trước và sau.
`a2` và `a_manage` không có tuần 3 cúp nào.
Điểm trung bình tuần 21–40 của mọi bot đổi dưới 1 điểm.

## Ngoài `sim:long`

| Lệnh | Trước | Sau |
| --- | --- | --- |
| `npm run sim:long:s2` | 4/4 pass; tuần 40–60 có mốc khách quen: 19, 15, 18, 15 trên 21 tuần (seed 1, 42, 7, 2026) | 4/4 pass; 18, 15, 17, 15 trên 21 tuần |
| `npm run sim:long:s3` | 4/4 pass; tuần 60–100 có mốc: 32, 33, 38, 31 trên 41 tuần | 4/4 pass; 35, 33, 37, 31 trên 41 tuần |
| `npm run sim:long:tem` | 4/4 pass; kiểu quán mua tuần 41–60: 4, 4, 3, 3 | 4/4 pass; 4, 4, 3, 3 |

`sim:long:s3` in cúp `b_steady2` tới tuần 100: trước và sau đều là 2 cúp từ tuần 14 trở đi trên cả 4 seed.

## Chưa làm

- Bot `sim:long` không bao giờ trả lời sự kiện, nên chưa có số đo cho người chơi luôn Nhận.
- Khách đoàn không thành khách VIP. Nếu một khách đoàn vào cửa trong 10:00–10:30 trước mọi khách khác, hôm đó không có VIP (`isNextArrivalVip` đọc `arrivalsByHour`, có cả khách đoàn). Chỉ xảy ra ở ngày đã Nhận khách đoàn.
