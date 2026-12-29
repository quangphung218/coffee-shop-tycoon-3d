# Gợi ý nhập tính cả khách của chiến dịch

Trang này ghi cách tính mới của **Nhập gợi ý** khi quán bật chiến dịch buổi sáng, và số đo cân bằng trước/sau.
Trang dành cho người sửa `src/sim/inventory.ts` hoặc số của chiến dịch.

## Lỗi

Gợi ý chỉ theo số bán hôm trước. Quán bật chiến dịch rồi nhập đúng gợi ý vẫn hết hàng. Trên code cũ, 8 ca trong `tests/sim/restock-covers-the-day.test.ts` mất 10–20% đơn ở seed 7.

## Cách tính

1. Lúc mở cửa, `openShop` ghi `today.campaignMult`: hệ số khách của chiến dịch mạnh nhất.
2. Sáng hôm sau, quán so hệ số hôm nay với hệ số của ngày tham chiếu.
3. Nếu hôm nay lớn hơn, nhu cầu nhân lên cho bằng tổng của `modelDemand`. Ca vừa thuê người cũng tính như vậy.
4. Nếu không lớn hơn, nhu cầu chỉ theo số bán như trước.

Khi tiền không đủ cho danh sách dài thêm, `restockPlan` bớt phần thêm đều ở mọi dòng. Bản thử đầu tiên mua lần lượt từng dòng và bỏ hẳn dòng Ly. Ở Khó, seed 9001, quán thiếu khoảng 160.000 đ, chỉ bán 33 ly và mất 146 đơn.

## Lãi của một chiến dịch

Bảng ghi thay đổi lợi nhuận tuần khi chạy một chiến dịch từ ngày 4. Số là trung bình 24 seed, đơn vị triệu đồng, dạng trước → sau. Đội 3 người gồm 2 Pha chế và 1 Phục vụ. Seed không đủ tiền bật chiến dịch thì không tính. Ca này chỉ có ở Khó, đội 3 người: 1 seed Mạng xã hội, 2 seed Người nổi tiếng.

| Độ khó, đội | Phát tờ rơi | Giờ vàng | Mạng xã hội | Người nổi tiếng |
| --- | --- | --- | --- | --- |
| Dễ, 1 Pha chế | 0,01 → 0,23 | 0,31 → 0,53 | 0,63 → 0,91 | 0,36 → 0,64 |
| Dễ, 3 người | 0,36 → 1,00 | 0,90 → 1,73 | 1,69 → 2,62 | 1,64 → 2,81 |
| Thường, 1 Pha chế | 0,12 → 0,36 | 0,47 → 0,76 | 0,80 → 1,25 | 0,43 → 0,92 |
| Thường, 3 người | 0,26 → 0,94 | 0,69 → 1,60 | 1,44 → 2,28 | 1,40 → 2,53 |
| Khó, 1 Pha chế | 0,20 → 0,57 | 0,35 → 0,77 | 0,39 → 0,91 | 0,00 → 0,67 |
| Khó, 3 người | 0,19 → 0,81 | 0,51 → 1,14 | 0,91 → 1,77 | 0,94 → 1,80 |

Sai số chuẩn của mỗi số từ 0,06 tới 0,27 triệu.

## Cốc tuần 1

Bot b–e là chơi cẩn thận. Bot `f_bad` và `f_split` thuê hết và bật mọi chiến dịch. Cả hai nhóm bán món mới ngay sáng món mở. Bảng đo 24 seed, dạng trước → sau.

Thứ tự "nhập lại" là: thuê, nhập, bật chiến dịch, rồi nhập lần nữa. Hai thứ tự cũ bật chiến dịch sau lần nhập cuối, nên số không đổi.

| Độ khó, thứ tự | b–e, từ 2 cốc | b–e, 3 cốc | `f_bad`, 3 cốc | `f_split`, 3 cốc |
| --- | --- | --- | --- | --- |
| Dễ, nhập trước | 100% → 100% | 89% → 89% | 0% → 0% | 0% → 0% |
| Dễ, thuê trước | 100% → 100% | 100% → 100% | 96% → 96% | 96% → 96% |
| Dễ, nhập lại | 100% → 100% | 100% → 100% | 96% → 96% | 96% → 96% |
| Thường, nhập trước | 100% → 100% | 57% → 57% | 0% → 0% | 0% → 0% |
| Thường, thuê trước | 100% → 100% | 80% → 80% | 8% → 8% | 17% → 17% |
| Thường, nhập lại | 100% → 100% | 81% → 81% | 8% → 8% | 17% → 17% |
| Khó, nhập trước | 94% → 94% | 40% → 40% | 0% → 0% | 0% → 0% |
| Khó, thuê trước | 100% → 100% | 67% → 67% | 0% → 0% | 4% → 4% |
| Khó, nhập lại | 100% → 100% | 66% → 70% | 0% → 0% | 4% → 0% |

Lợi nhuận trung bình của b–e cao hơn hai bot kia ở mọi ô. Ví dụ ở Thường, thứ tự nhập lại: b–e 17,8 triệu, `f_split` 9,7 triệu.

## Mục tiêu tuần 1 không đổi

Ở Thường, b–e được 3 cốc ở 80–81% ván với 24 seed. Mức này cao hơn trần 75%, nhưng bản cũ cũng vậy. Với 10 seed của `p22-strategies.test.ts`, số này là 72,5% và 75,0%.

Bảng dưới ghi tỉ lệ 3 cốc của b–e khi đổi mục tiêu lợi nhuận tuần 1 của Thường, 24 seed:

| Mục tiêu | Nhập trước, cần ≥ 50% | Thuê trước, cần ≤ 75% | Nhập lại, cần ≤ 75% |
| --- | --- | --- | --- |
| 21 triệu (đang dùng) | 57,3% | 80,2% | 81,3% |
| 21,5 triệu | 49,0% | 79,2% | 81,3% |
| 22 triệu | 40,6% | 69,8% | 72,9% |

Không mức nào đạt cả hai biên. Bản này không làm tỉ lệ tăng, nên `WEEK_GOALS` và số của chiến dịch giữ nguyên. Ván đang chơi không bị ảnh hưởng.

## Chơi dài hạn

`tap-easy` và `tap-normal` của `npm run sim:long` đều đạt. Người chơi đều tay vẫn được từ 2 cốc ở 100% tuần 21–40.

## Test

| Test | Kiểm gì |
| --- | --- |
| `tests/sim/restock-covers-the-day.test.ts` | Bốn chiến dịch, ba độ khó, 5 seed; kết hợp với người vừa thuê và quầy lễ hội |
| `tests/sim/restock-campaign.test.ts` | Bật sau khi nhập, không tính hai lần, yếu sang mạnh, ít tiền, save cũ |
| `tests/integration/p22-strategies.test.ts` | Thứ tự nhập lại sau khi bật chiến dịch |
| `npm run layout`, phần `prep` | Bảng Kho sáng có chiến dịch và người mới, sáu cỡ màn |
