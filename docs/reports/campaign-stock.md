# Gợi ý nhập tính cả khách của chiến dịch

Trang này ghi cách tính mới của **Nhập gợi ý** khi quán bật chiến dịch buổi sáng, và số đo cân bằng trước/sau.
Trang dành cho người sửa `src/sim/inventory.ts` hoặc số của chiến dịch.

## Lỗi

Gợi ý chỉ theo số bán hôm trước. Quán bật chiến dịch rồi nhập đúng gợi ý vẫn hết hàng. Trên code cũ, 8 ca trong `tests/sim/restock-covers-the-day.test.ts` mất 10–20% đơn ở seed 7.

## Cách tính

1. Lúc mở cửa, `openShop` ghi `today.campaignMult`: hệ số khách của chiến dịch mạnh nhất.
2. Sáng hôm sau, quán chia hệ số hôm nay cho hệ số của ngày tham chiếu. Kết quả là **sức kéo** (`campaignPull`).
3. Nếu sức kéo lớn hơn 1 và đội không thêm người, nhu cầu là số bán nhân sức kéo. Nhu cầu không vượt tổng của `modelDemand`, trừ khi số bán đã cao hơn.
4. Nếu sáng nay cũng thêm người, nhu cầu nhân lên cho bằng tổng của `modelDemand`, như ca chỉ thêm người (#232).
5. Nếu sức kéo bằng 1, nhu cầu chỉ theo số bán và đội như trước.

Bước 4 không cần chặn riêng phần chiến dịch. `modelDemand` là số nhỏ hơn giữa lượng khách đến và sức phục vụ của đội. Chiến dịch chỉ nhân lượng khách đến với sức kéo. Vì vậy phần chiến dịch thêm vào không vượt sức kéo.

Bản đầu (#255) nhân nhu cầu lên bằng `modelDemand` ở mọi ca. Hàm này tính sức phục vụ tối đa của một người. Người chơi một mình bán ít hơn mức đó, nên bị gợi ý nhập gấp 2–4 lần số bán.

Danh sách nhập làm tròn lên cả gói. Với quán bán ít, tờ rơi thêm 20% số ly nhưng tiền nhập cho kho trống tăng tới 41%.

## Khi thiếu tiền

Khi tiền không đủ cho danh sách dài thêm, `restockPlan` bớt phần thêm đều ở mọi dòng. Bản thử đầu tiên mua lần lượt từng dòng và bỏ hẳn dòng Ly. Ở Khó, seed 9001, quán thiếu khoảng 160.000 đ, chỉ bán 33 ly và mất 146 đơn.

`restockPlan` trả `short`: số tiền còn thiếu để mua cả gợi ý. Bảng Kho và bảng Việc hiện số này trước và sau khi nhập. Nút **Nhập gợi ý** chỉ khoá khi có dòng bị bỏ. Lời mời **Bán thử** chỉ hiện khi tiền đủ cho cả gợi ý kèm món mới.

## Lãi của một chiến dịch

Bảng ghi thay đổi lợi nhuận tuần khi chạy một chiến dịch từ ngày 4. Số là trung bình 24 seed, đơn vị triệu đồng. Dạng số: trước #255 → #255 → bản này.

- "Một mình, 5 phút" là người chơi không thuê ai, không mua dụng cụ và làm một việc mỗi 5 phút game.
- Đội 3 người gồm 2 Pha chế và 1 Phục vụ. Ở hai loại đội có nhân viên, người chơi làm một việc mỗi phút.
- Seed không đủ tiền bật chiến dịch thì không tính. Ca này chỉ có ở Khó. Đội 3 người thiếu 1 seed Mạng xã hội và 2 seed Người nổi tiếng. Một mình, 10 phút thiếu 1 seed Người nổi tiếng.

| Độ khó, đội | Phát tờ rơi | Giờ vàng | Mạng xã hội | Người nổi tiếng |
| --- | --- | --- | --- | --- |
| Dễ, một mình, 5 phút | −0,15 → −0,10 → −0,12 | −0,29 → −0,28 → −0,29 | −0,55 → −0,54 → −0,54 | −1,20 → −1,16 → −1,18 |
| Dễ, một mình, 10 phút | −0,16 → −0,14 → −0,15 | −0,32 → −0,29 → −0,32 | −0,62 → −0,60 → −0,61 | −1,20 → −1,20 → −1,19 |
| Dễ, 1 Pha chế | 0,01 → 0,23 → 0,21 | 0,31 → 0,53 → 0,56 | 0,63 → 0,91 → 0,91 | 0,36 → 0,64 → 0,66 |
| Dễ, 3 người | 0,36 → 1,00 → 0,80 | 0,90 → 1,73 → 1,62 | 1,69 → 2,62 → 2,44 | 1,64 → 2,81 → 2,55 |
| Thường, một mình, 5 phút | −0,14 → −0,08 → −0,13 | −0,29 → −0,29 → −0,31 | −0,61 → −0,56 → −0,59 | −1,19 → −1,19 → −1,20 |
| Thường, một mình, 10 phút | −0,14 → −0,15 → −0,15 | −0,31 → −0,31 → −0,31 | −0,59 → −0,59 → −0,59 | −1,22 → −1,21 → −1,22 |
| Thường, 1 Pha chế | 0,12 → 0,36 → 0,25 | 0,47 → 0,76 → 0,68 | 0,80 → 1,25 → 1,12 | 0,43 → 0,92 → 0,85 |
| Thường, 3 người | 0,26 → 0,94 → 0,63 | 0,69 → 1,60 → 1,22 | 1,44 → 2,28 → 2,05 | 1,40 → 2,53 → 2,28 |
| Khó, một mình, 5 phút | −0,13 → −0,14 → −0,13 | −0,27 → −0,25 → −0,26 | −0,57 → −0,56 → −0,59 | −1,13 → −1,14 → −1,15 |
| Khó, một mình, 10 phút | −0,13 → −0,12 → −0,13 | −0,29 → −0,30 → −0,30 | −0,57 → −0,56 → −0,57 | −1,36 → −1,35 → −1,35 |
| Khó, 1 Pha chế | 0,20 → 0,57 → 0,47 | 0,35 → 0,77 → 0,70 | 0,39 → 0,91 → 0,82 | 0,00 → 0,67 → 0,55 |
| Khó, 3 người | 0,18 → 0,81 → 0,47 | 0,51 → 1,14 → 0,89 | 0,91 → 1,77 → 1,55 | 0,94 → 1,79 → 1,61 |

Sai số chuẩn của mỗi số từ 0,02 tới 0,27 triệu.

- Với quán có nhân viên, lãi vẫn cao hơn bản trước #255 ở mọi ô. So với #255, lãi đội 3 người giảm 0,11–0,38 triệu, vì hết hàng nhiều hơn. Ví dụ ở Thường, Người nổi tiếng, số đơn mất trong bốn ngày là 69 → 19 → 29.
- Với người chơi một mình, mọi chiến dịch đều lỗ ở cả ba bản. Người chơi đã hết sức phục vụ, nên khách thêm không thành doanh thu. Cách tính gợi ý không đổi được điều này.

## Tiền thấp nhất sau khi nhập

Bảng ghi số tiền thấp nhất ngay sau khi nhập, từ ngày 4 tới ngày 7. Số là trung bình 24 seed, đơn vị triệu đồng, dạng #255 → bản này.

| Độ khó, đội | Không chiến dịch | Phát tờ rơi | Giờ vàng | Mạng xã hội | Người nổi tiếng |
| --- | --- | --- | --- | --- | --- |
| Dễ, một mình, 5 phút | 5,70 | 4,93 → 5,46 | 4,78 → 5,26 | 4,48 → 4,90 | 3,88 → 4,23 |
| Dễ, một mình, 10 phút | 4,34 | 3,31 → 4,14 | 3,14 → 3,99 | 2,83 → 3,68 | 2,23 → 3,05 |
| Dễ, 1 Pha chế | 9,58 | 8,94 → 9,20 | 8,78 → 8,98 | 8,46 → 8,61 | 7,83 → 7,93 |
| Dễ, 3 người | 9,91 | 9,01 → 9,51 | 8,78 → 9,28 | 8,36 → 8,90 | 7,56 → 8,15 |
| Thường, một mình, 5 phút | 3,89 | 3,10 → 3,62 | 2,93 → 3,45 | 2,61 → 3,11 | 2,00 → 2,38 |
| Thường, một mình, 10 phút | 2,68 | 1,64 → 2,48 | 1,47 → 2,31 | 1,17 → 2,00 | 0,54 → 1,36 |
| Thường, 1 Pha chế | 5,55 | 4,83 → 5,19 | 4,63 → 4,98 | 4,30 → 4,62 | 3,63 → 3,87 |
| Thường, 3 người | 5,75 | 4,92 → 5,40 | 4,66 → 5,17 | 4,29 → 4,80 | 3,51 → 4,05 |
| Khó, một mình, 5 phút | 2,19 | 1,42 → 1,90 | 1,25 → 1,71 | 0,93 → 1,38 | 0,35 → 0,71 |
| Khó, một mình, 10 phút | 1,06 | 0,29 → 0,87 | 0,17 → 0,69 | 0,08 → 0,37 | −0,12 → −0,11 |
| Khó, 1 Pha chế | 2,07 | 1,47 → 1,88 | 1,26 → 1,64 | 0,94 → 1,33 | 0,49 → 0,77 |
| Khó, 3 người | 2,00 | 1,61 → 1,91 | 1,40 → 1,78 | 1,18 → 1,59 | 0,69 → 0,99 |

## Cốc tuần 1

Bot b–e là chơi cẩn thận. Bot `f_bad` và `f_split` thuê hết và bật mọi chiến dịch. Cả hai nhóm bán món mới ngay sáng món mở. Bảng đo 24 seed, dạng trước #255 → #255. Hàng "nhập lại" có thêm số thứ ba là bản này.

Thứ tự "nhập lại" là: thuê, nhập, bật chiến dịch, rồi nhập lần nữa. Hai thứ tự cũ bật chiến dịch sau lần nhập cuối, nên số không đổi.

| Độ khó, thứ tự | b–e, từ 2 cốc | b–e, 3 cốc | `f_bad`, 3 cốc | `f_split`, 3 cốc |
| --- | --- | --- | --- | --- |
| Dễ, nhập trước | 100% → 100% | 89% → 89% | 0% → 0% | 0% → 0% |
| Dễ, thuê trước | 100% → 100% | 100% → 100% | 96% → 96% | 96% → 96% |
| Dễ, nhập lại | 100% → 100% → 100% | 100% → 100% → 100% | 96% → 96% → 96% | 96% → 96% → 96% |
| Thường, nhập trước | 100% → 100% | 57% → 57% | 0% → 0% | 0% → 0% |
| Thường, thuê trước | 100% → 100% | 80% → 80% | 8% → 8% | 17% → 17% |
| Thường, nhập lại | 100% → 100% → 100% | 81% → 81% → 81% | 8% → 8% → 13% | 17% → 17% → 21% |
| Khó, nhập trước | 94% → 94% | 40% → 40% | 0% → 0% | 0% → 0% |
| Khó, thuê trước | 100% → 100% | 67% → 67% | 0% → 0% | 4% → 4% |
| Khó, nhập lại | 100% → 100% → 100% | 66% → 70% → 69% | 0% → 0% → 0% | 4% → 0% → 4% |

Lợi nhuận trung bình của b–e cao hơn hai bot kia ở mọi ô. Ví dụ ở Thường, thứ tự nhập lại: b–e 17,7 triệu, `f_split` 9,7 triệu. So với #255, `f_bad` và `f_split` mỗi bot thêm 1 ván 3 cốc ở Thường; số này vẫn trong biên của `p22-strategies.test.ts`.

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

Hai kết quả này **không đo được** thay đổi của gợi ý nhập. Bot của `sim:long` nhập hàng trước rồi mới bật chiến dịch (`playWeeks` trong `tests/longsim/run.ts`), và bot `tap-*` không bật chiến dịch. Vì vậy số khớp với bản cũ chỉ cho biết ngày không có chiến dịch mới giữ nguyên.

## Test

| Test | Kiểm gì |
| --- | --- |
| `tests/sim/restock-covers-the-day.test.ts` | Bốn chiến dịch, ba độ khó, 5 seed; kết hợp với người vừa thuê và quầy lễ hội |
| `tests/sim/restock-campaign.test.ts` | Bật sau khi nhập, không tính hai lần, yếu sang mạnh, một mình, thêm người cùng sáng, ít tiền, save cũ |
| `tests/ui/restock-short.test.ts` | Kho và Việc báo số tiền còn thiếu trước và sau khi nhập; câu theo chiến dịch, đội và quầy lễ hội; vi và en |
| `tests/sim/new-item.test.ts` | Bán thử chỉ hiện khi tiền đủ cho cả gợi ý |
| `tests/integration/p22-strategies.test.ts` | Thứ tự nhập lại sau khi bật chiến dịch |
| `npm run layout`, phần `prep` | Bảng Kho sáng có chiến dịch và người mới; Kho và Việc khi thiếu tiền; sáu cỡ màn |
