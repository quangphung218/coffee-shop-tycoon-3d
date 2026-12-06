# PO v0.47.1 việc 1: đào tạo nâng mục tiêu tuần theo đúng phần nó làm thêm

Báo cáo PO v0.47.1 (06/12/2026) nêu hai chỗ lệch cùng gốc. Bấm "Đào tạo" khi quán chưa mua đủ thì 29–40% số tuần 21–40 rơi xuống 1 cúp (`b2_train`). Mua hết nâng cấp rồi đào tạo thì được 3 cúp 72–91% số tuần mà không phải làm gì hằng tuần (`b2_spend_train`). Anh chốt sửa cả hai chiều: đào tạo là đòn bẩy làm một lần, không đáng thêm cúp.

## Nguyên nhân

E-29 cộng mỗi cấp đào tạo thành một hàng `SIZE_GOAL` (`TRAINING_ROW_LEVELS = 1`), rồi chặn chỉ số hàng ở 77.

- Đo theo cặp (cùng seed, cùng tổng cấp nâng cấp, tuần 9–40): đào tạo 8 cấp (2 người lên cấp 5) làm doanh thu tăng 7,0% và lãi tăng 7,4% ở Thường (`b2_train` so với `b_steady2`). Ở Dễ, mức tăng là 11,0% / 11,6%. Quán đủ 77 cấp tăng 9,8% / 9,7% ở Thường và 12,9% / 12,9% ở Dễ (`b2_spend_train` so với `b2_spend`).
- Bảng tăng 0–20% mỗi hàng. Ở hàng 50–58 (Thường), 8 hàng là +65% mục tiêu, trong khi đào tạo chỉ làm thêm khoảng 7%. Kết quả: `b2_train` 1 cúp liền tuần 13–28.
- Hàng 71–77 bằng nhau, và chỉ số hàng chặn ở 77. Quán đủ cấp đào tạo thêm thì mục tiêu không tăng, mà doanh thu tăng khoảng 10%, nên điểm vượt 90.

Không hệ số k nào khớp được cả hai đoạn bảng, vì độ dốc bảng thay đổi theo hàng còn phần tăng của đào tạo tính theo phần trăm.

## Sửa

- Chỉ số hàng không còn cộng cấp đào tạo (`sizeGoalRowIndex`, `src/sim/data/week.ts`).
- Mục tiêu doanh thu và lãi của hàng nhân với `1 + TRAINING_GOAL_STEP × cấp đào tạo`, với `TRAINING_GOAL_STEP = 0,01`, làm tròn 100.000 đồng (`sizeGoalTargets`). `nextWeekGoal` (`src/sim/week.ts`) đọc mục tiêu từ đây.
- Bảng `SIZE_GOAL` hàng 0..77 giữ nguyên. Không chạy lại `scripts/gen-size-goal.mjs`, chỉ sửa comment.
- Thử thách tuần vẫn đọc chỉ số hàng (`challengeSize` → `sizeGoalRowOf`), nên không còn tăng theo đào tạo. Trước đây quán 2 người đào tạo đủ nhận thử thách cao hơn tới 8 hàng.
- Save cũ không cần migration. Mục tiêu tuần đang chạy nằm trong `week.goal`, tuần sau mới tính theo luật mới.

Khác brief: brief đề xuất nối dài bảng qua hàng 77 và chấm lại k. Hàng qua 77 phải tự chế số (b_steady2 không bao giờ tới đó), còn k không khớp được cả hai chiều như đã nêu ở mục trên. Nhân theo phần trăm thì cho cùng ý đồ: cấp đào tạo vẫn được tính khi quán đã đủ cấp, và mỗi cấp đẩy mục tiêu lên bằng phần nó làm thêm.

## Chọn hệ số

Đầu tiên chạy mỗi bot một lần (seed 1/42/7/2026, Thường và Dễ) và ghi doanh thu, lãi, sao, cấp nâng cấp và cấp đào tạo của từng tuần. Sau đó tính lại điểm mọi tuần theo từng hệ số. Phép tính lại với luật cũ khớp đúng 100% số tuần chạy thật.

Tuần 21–40, trung bình 4 seed, 3 cúp / dưới 2 cúp:

| Hệ số | `b2_train` Thường | Dễ | `b2_spend_train` Thường | Dễ | `c4_set` Thường | Dễ |
|---|---|---|---|---|---|---|
| k = 1 hàng (cũ) | 14% / 40% | 19% / 29% | 73% / 0% | 91% / 0% | 100% | 100% |
| bỏ đào tạo khỏi mục tiêu | | | 73% | 91% | | |
| 0,008 | 3% / 0% | | 24% / 0% | | 100% | |
| **0,01 (chọn)** | **0% / 0%** | **6% / 0%** | **16% / 0%** | **6% / 0%** | **100%** | **100%** |
| 0,0125 | 0% / 0% | 1% / 0% | 9% / 0% | 1% / 0% | 99% | 99% |
| 0,015 | 0% / 0% | 1% / 0% | 4% / 0% | 0% / 0% | 93% (s7 70%) | 98% |
| 0,02 | 0% / 0% | | 1% / 0% | | 61% | |

Chọn 0,01 vì nó sát số đo ở Thường (0,9–1,2% mỗi cấp). Ở Dễ, phần tăng đo được là 1,4–1,6% mỗi cấp, nhưng 0,01 vẫn qua mọi chặn. Hệ số cao hơn bắt đầu kéo `c4_set` xuống (quán 4 người, tối đa 16 cấp đào tạo).

## Kết quả `npm run sim:long` (chạy thật, sau sửa)

Trung bình 4 seed, trong ngoặc là từng seed s1/s42/s7/s2026. Số trước mũi tên là luật cũ trên cùng bản v0.47.2 (tính lại, khớp chạy thật).

| Bot | Tuần | Thường: 3 cúp | Thường: dưới 2 | Dễ: 3 cúp | Dễ: dưới 2 |
|---|---|---|---|---|---|
| `b2_spend_train` (mới) | 21–40 | 73% → **16,3%** (45/5/0/15) | 0% | 91% → **6,3%** (5/20/0/0) | 0% |
| `b2_spend_train` | 9–40 | **17,2%** | 0% | **9,4%** | 0% |
| `b2_train` | 21–40 | 14% → **0%** | 40% → **0%** | 19% → **6,3%** | 29% → **0%** |
| `b2_train` | 9–40 | 10,2% | 0% | 6,3% | 0% |
| `b2_wage_train` | 21–40 | 13% → **0%** | 39% → **0%** | 18% → **3,8%** | 29% → **0%** |
| `b2_wage_train` | 9–40 | 10,2% | 0% | 7% | 0% |
| `b_steady2` | 21–40 | 0% (đúng 2 cúp 100%) | 0% | 0% | 0% |
| `d_manage` | 21–40 | 100% | 0% | 100% | 0% |
| `c4_set` | 21–40 | 100% | 0% | 100% | 0% |
| `b2_hi_weekly` | 21–40 | 90% (95/95/90/80) | 0% | 70% (100/90/85/5) | 0% |
| `b2_nodecor` | 9–40 | 11,7% | 0% | 7% | 1,6% |

Tuần 9–20 (tính lại): `b2_spend_train` 3 cúp 79% → 19% (Thường), 90% → 15% (Dễ). `b2_train` dưới 2 cúp 27% → 0% (Thường), 19% → 0% (Dễ).

## Chặn mới trong `sim:long`

- `STRATEGIES.b2_spend_train` (`tests/longsim/run.ts`): 2 người, giá chuẩn, mua mọi nâng cấp đủ tiền (cả decor), đào tạo, không làm gì hằng tuần.
- `THREE_CUP_MEANS.b2_spend_train = [0, 0,3]` (tuần 21–40).
- `TWO_WAY_MEANS` tuần 9–40: `b2_train` 3 cúp ≤ 20%, dưới 2 ≤ 10%; `b2_wage_train` ≤ 30% / ≤ 10%; `b2_spend_train` ≤ 30% / ≤ 10%.
- Không nới band nào. `b2_hi_weekly` Dễ vẫn đúng 70% (sát ngưỡng, không đổi so với trước).

## Còn lại

- Khó: dùng cùng hệ số, chưa đo. `hard.sim.ts` chỉ đo, và các bot có đào tạo không chạy ở đó.
- Hộp xác nhận đào tạo (`src/ui/panels/staff.ts`) chỉ ghi lương và tốc độ, không nói mục tiêu tuần tăng 1% mỗi cấp.
