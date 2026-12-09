# Sự kiện chọn thành quyết định thật (follow-up #150)

Báo cáo này ghi luật mới của 3 sự kiện chọn (#133), dòng "Sự kiện" ở báo cáo ngày và số probe trước và sau.
Luật và con số của từng sự kiện ở [spec/week-7-days.md](../spec/week-7-days.md#sự-kiện-và-thời-tiết).
Code ở [architecture.md](../architecture.md#sự-kiện-ngày-133).

## Kết quả

- Mỗi sự kiện chọn lời ở 48–52% số ngày qua 4 seed × 4 kiểu quán. Trước đây Nhận quầy lễ hội lời 71% ngày, còn chào hàng chỉ lời về tiền mặt.
- Lời hay lỗ đổi theo tình trạng quán. Quầy lễ hội lời 63% ở quán 4 nhân viên và 40% ở quán 2 nhân viên. Khách đoàn lời 66% ở quán 2 nhân viên và 31% ở quán 4 nhân viên, vì quán 4 người đã kín chỗ buổi sáng.
- Dòng "Sự kiện" ghi một đại lượng cho mọi sự kiện chọn: lợi nhuận chênh ước tính so với Bỏ qua.
- Câu hỏi chưa trả lời là một mục Việc. Nút Mở cửa hỏi lại trước khi mở.
- Bot `sim:long` không trả lời sự kiện, nên số `sim:long` không đổi.

## Luật mới

| Sự kiện | Nhận | Lời khi | Lỗ khi |
| --- | --- | --- | --- |
| Khách đoàn | Thu trước 12 ly giá đoàn (−20%). Đoàn tới 09:00–09:45. Khách đoàn bỏ về hay không vào được: hoàn 150% giá đoàn mỗi người. | Quán đủ người và còn chỗ buổi sáng. | Quán kín khách: đoàn chiếm chỗ của khách trả đủ giá. Thiếu người: hoàn tiền kèm bồi thường. |
| Quầy lễ hội | Người vào làm sau cùng đứng quầy cả ngày. Quầy bán khoảng 30% số ly mỗi ngày của một đồ uống, lấy từ kho. Phí 6% doanh thu trung bình 7 ngày. | Quán dư người và đủ kho cho cả quầy. | Quán cần mọi người, hay quầy làm quán hết món. |
| Chào hàng | Lô cận hạn giảm 40%, đủ 50% số ly mỗi ngày gần đây. Quán dùng lô trước hàng trong kho; cuối ngày phần dư bỏ đi. | Nhiều món dùng nguyên liệu đó: quán dùng hơn 60% lô. | Nguyên liệu ít món dùng: phần lớn lô bỏ đi. |

Giá vốn phần lô đã dùng tính theo giá đã trả, nên lợi nhuận ngày thấy cả phần tiết kiệm lẫn phần bỏ đi.

## Probe trước và sau

Lệnh: `npm run probe:events` (40 tuần, Thường, seed 1, 42, 7, 2026).
Mỗi ngày có sự kiện chọn, probe chơi ngày đó hai lần từ cùng một state: một lần Nhận, một lần Bỏ qua.
Mỗi ngày chạy 2 cặp, cặp thứ hai bắt đầu từ một RNG khác, rồi lấy trung bình.
"Lời" nghĩa là lợi nhuận ngày khi Nhận cao hơn khi Bỏ qua.
"Sai dấu" đếm ngày mà dòng báo cáo và lợi nhuận chênh thật khác dấu, khi chênh thật trên 20.000 đ.
"Trước" chạy bằng cùng probe trên bản `git archive` của `0ae91d6`.

| Sự kiện | Nhận lời (trước) | Nhận lời (sau) | Lợi nhuận chênh TB (trước → sau) | Dòng báo cáo TB (trước → sau) | Sai dấu (trước → sau) |
| --- | --- | --- | --- | --- | --- |
| Khách đoàn | 121/199 (61%) | 96/199 (48%) | +19.063 → −131.042 | +882.519 → −164.373 | 76 → 48 |
| Quầy lễ hội | 74/104 (71%) | 54/104 (52%) | +947.821 → +189.543 | −200.000 → −38.207 | 72 → 17 |
| Chào hàng | 10/140 (7%) | 72/140 (51%) | +12.598 → −207.606 | +101.518 → −220.204 | 6 → 1 |

Trước đây chào hàng "lời" 7% vì lợi nhuận ngày không tính phần tiết kiệm; chỉ tiền mặt thấy nó.

Theo kiểu quán (sau):

| Sự kiện | `a2` (2 người) | `b_steady2` (2 người) | `d_manage` (4 người) | `c4_set` (4 người) |
| --- | --- | --- | --- | --- |
| Khách đoàn | 76% | 56% | 26% | 36% |
| Quầy lễ hội | 58% | 23% | 73% | 54% |
| Chào hàng | 40% | 60% | 51% | 54% |

### Ước tính khách đoàn

Bản đầu tính mọi khách lẻ không vào được lúc đoàn ở quán là khách mất.
Ở quán 4 người, dòng báo cáo ghi lỗ gấp khoảng 3 lần lỗ thật.
Bản sửa (review #153 🟠2) tính khách lẻ mất do đoàn theo hai phần:

- Mỗi khách đoàn đã phục vụ chiếm khoảng 0,27 chỗ của một khách lẻ (`GROUP_MEMBER_PUSH`).
- Khoảng 45% khách lẻ bị chặn ở cửa là khách mất (`GROUP_TURNED_LOST`). Số còn lại vào lại sau, hoặc quán kín sẵn cũng không phục vụ kịp.

Hai số này lấy từ probe. Probe ghi từng thành phần của ước tính cho mỗi ngày.
Cặp số được chọn làm dòng báo cáo TB gần lợi nhuận chênh TB nhất ở cả 4 bot.
Đổi `GROUP_MEMBER_PUSH` thêm hay bớt 0,01 thì độ lệch lớn nhất vẫn dưới 1,4 lần.

| Bot | Lợi nhuận chênh TB | Dòng báo cáo TB (trước) | Dòng báo cáo TB (sau) | Sai dấu (trước → sau) |
| --- | --- | --- | --- | --- |
| `a2` | +97.146 | +140.940 | +76.500 | 9 → 10 |
| `b_steady2` | −61.524 | −142.914 | −52.705 | 16 → 14 |
| `d_manage` | −403.351 | −1.135.316 | −481.101 | 11 → 9 |
| `c4_set` | −151.875 | −506.838 | −195.367 | 13 → 15 |
| Tất cả | −131.042 | −413.806 | −164.373 | 49 → 48 |

Dòng báo cáo TB giờ lệch 0,79–1,29 lần so với lợi nhuận chênh TB ở mọi bot; trước đây lệch tới 3,34 lần.
Sai dấu vẫn khoảng 24% số ngày nhận.
Những ngày này có lợi nhuận chênh nhỏ, nên một khác biệt nhỏ giữa hai lần chơi đổi dấu.
Ước tính chỉ là "khoảng"; dòng báo cáo ghi rõ chữ đó.

## Không để lỡ câu hỏi

- Ngày có sự kiện chọn chưa trả lời, bảng Việc có mục "Trả lời <tên sự kiện>". Huy hiệu Việc tăng 1.
- Nút Mở cửa ở bảng Việc và ở HUD hỏi: "Chưa trả lời <tên>: mở cửa là Bỏ qua". Nút "Trả lời" đưa focus tới nút Nhận.
- Số liệu chơi ghi dòng `event_answer` với `answer` là `accepted`, `declined` hay `missed`.

## Khác

- Người đứng quầy không giữ vai nào trong quán hôm đó (`staffOnFloor`). Nếu người phục vụ duy nhất đi đứng quầy, pha chế tự bưng đồ uống. Người tiếp thị ở quầy không kéo thêm khách. Tua cuối ngày báo thiếu vai.

- Khách đoàn không còn làm mất khách VIP: VIP và KOL là khách lẻ đầu tiên từ giờ của họ (`walkInArrivalsInHour`).
- Probe `npm run probe:events` không nằm trong `npm run check` hay `sim:long`. Test tất định trong `tests/sim/day-events.test.ts` giữ hành vi "đủ thì lời, thiếu thì lỗ" cho từng sự kiện.

## Chưa làm

- Cảnh 3D chưa vẽ quầy trước cửa. Người đứng quầy vẫn hiện ở chỗ làm trong quán, nhưng không nhận việc và không giữ vai nào hôm đó.
- Chào hàng lỗ trung bình nếu luôn Nhận. Người chơi chỉ nên Nhận khi nhiều món dùng nguyên liệu đó.
- Lời chào chưa hiện số ly mỗi ngày quán dùng nguyên liệu đó.
