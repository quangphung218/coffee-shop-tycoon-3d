# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **tắt**. Khi tắt, mọi ván chạy đúng như trước.

## Kết quả

Trên seed 201–230, 17 trên 18 gate đạt. **Một gate trượt:** ở cặp `rival` + `rush`, người giỏi được 3 cúp ở 76,5 % số tuần (26/34). Trần là 75 %, nên cặp này thừa một tuần.

Không số nào được sửa sau lượt đo này. Nguyên nhân và hướng sửa nằm ở [Gate trượt](#gate-trượt).

Sáu nhóm chuyện nằm trong khoảng 43–76 %. Với bộ số trước, khoảng này là 5–94 % trên seed 101–130.

Người chơi trong bảng là bot (`tests/longsim/street.ts`). Chưa có người thật nào chơi thử luật này.

## Cách đo

1. Chỉnh số trên seed 101–130. Sáu quán có bảng đối chứng được chỉnh trên seed 101–115.
2. Chốt số trong commit `d66c2dc`.
3. Chạy seed 201–230 một lần. Không sửa số nào sau lượt đó.

Seed 161–190 đã dùng cho bộ số trước, nên không dùng lại để kiểm.

Mỗi ván dài 12 tuần. Các người chơi chính:

| Người chơi | Cách chơi |
| --- | --- |
| Giỏi (`good`) | Làm một việc mỗi phút game, thuê 4 người, mua mọi nâng cấp đủ tiền, luôn chạy chiến dịch. Đọc số ở màn thứ Hai để chọn cách bán. |
| Bình thường (`casual`) | Làm một việc mỗi 10 phút game, thuê 2 người, ít nâng cấp, không chiến dịch. Không bao giờ chọn cách bán. |
| Ngừng nâng cấp (`stops`) | Như người giỏi, nhưng không mua nâng cấp sau tuần 1. |
| Một cách bán | Như người giỏi, nhưng tuần nào cũng chọn cùng một cách. |
| Thuộc bảng | Như người giỏi, nhưng chọn theo chuyện mà không nhìn cỡ quán. |

Bot giỏi được chỉnh theo quán trong ảnh ngày 29 của issue, không theo tiêu chí. Sức làm là 386 so với 390 khách. Tiền là 374 so với 388 triệu.

Bot "thuộc bảng" chọn `soft` cho `feast` + `rival`, `high` cho `feast` + `rush`, `hands` cho `rival` + `rush`. Một gate kiểm bảng này khớp cách hay thắng nhất của từng cặp.

## Tiêu chí

Cột "Chỉnh" là seed 101–130. Các dòng 6 quán ở cột này là seed 101–115. Dấu — là chưa đo với bộ số chốt. Cột "Kiểm" là seed 201–230. Cột "Đạt" tính theo cột "Kiểm".

| Tiêu chí | Giới hạn | Chỉnh | Kiểm | Đạt |
| --- | --- | --- | --- | --- |
| Tuần 3–6, giỏi, 3 cúp | 50–75 % | 63 % | 63 % | Có |
| Tuần 3–6, giỏi, từ 2 cúp | ≥ 85 % | 100 % | 100 % | Có |
| Tuần 3–6, bình thường, từ 1 cúp | ≥ 80 % | — | 100 % | Có |
| Tuần 8–12, giỏi, 3 cúp | 40–75 % | 51 % | 52 % | Có |
| Tuần 8, 10, 12 (một chuyện), giỏi, 3 cúp | 35–80 % | 57 % | 59 % | Có |
| Tuần 9, 11 (hai chuyện), giỏi, 3 cúp | 35–80 % | 42 % | 42 % | Có |
| Tuần 7, giỏi, 3 cúp | ≤ 80 % | 70 % | 57 % | Có |
| Tuần 3–12, giỏi, 3 cúp, từng nhóm trong 6 nhóm chuyện | 40–75 % | 54–59 % | 43–76,5 % | **Không** |
| Tuần 7–12, bình thường, từ 1 cúp | ≥ 75 % | — | 100 % | Có |
| Tuần hai chuyện, bình thường, từ 1 cúp | ≥ 80 % | — | 100 % | Có |
| Tuần 3–6, cách bán hay nhất chiếm nhiều nhất | ≤ 60 % | 38 % | 37 % | Có |
| Tuần 4–6, lãi thêm so với cách hay nhất tuần trước (trung vị) | ≥ 5 % | 40 % | 42 % | Có |
| Hai chuyện, quán của người giỏi, cách bán chiếm nhiều nhất | ≤ 60 % | 46 % | 43 % | Có |
| Hai chuyện, 6 quán, cách bán chiếm nhiều nhất | ≤ 60 % | 44 % | 43 % | Có |
| Hai chuyện, 6 quán, theo từng cặp chuyện | ≤ 80 % | 67 %; 68 %; 65 % | 60 %; 71 %; 67 % | Có |
| Hai chuyện, 3 cúp: đọc quán so với thuộc bảng | ≥ +10 điểm | 52 % / 40 % | 63 % / 50 % | Có |
| Số ở màn thứ Hai: lãi của cách được chọn so với cách tốt nhất | ≥ 93 % | 95 % | 95 % | Có |
| Tuần 3–6, 3 cúp: giỏi so với cách bán cố định tốt nhất | ≥ +15 điểm | 63 % / 37 % | 63 % / 27 % | Có |
| Số cúp trung bình: giỏi so với ngừng nâng cấp | không thấp hơn | 2,57 / 2,42 | 2,57 / 2,47 | Có |
| Dễ: giỏi 3 cúp (tuần 3–6); bình thường từ 1 cúp | ≥ Thường; ≥ 90 % | 100 %; — | 100 %; 100 % | Có |
| Khó: giỏi 3 cúp, tuần 3–6; tuần 8–12 | < Thường | 39 %; 44 % | 38 %; 40 % | Có |
| Giỏi, 3 cúp, tuần 3–12: Dễ ≥ Thường ≥ Khó | đúng thứ tự | 99; 57; 44 % | 100; 57; 43 % | Có |
| Khó, bình thường, tuần 3–6, không cúp | < 22 % | 10 % | 7 % | Có |
| Phá sản, mọi bot, 12 tuần | 0 | 0 | 0 | Có |

Bảng có nhiều dòng hơn số gate, vì vài gate kiểm nhiều dòng.

Các cặp theo thứ tự: `feast` + `rival`; `feast` + `rush`; `rival` + `rush`.

Cách tốt nhất của quán giỏi trên seed 201–230:

| Cặp | `soft` | `high` | `hands` |
| --- | --- | --- | --- |
| `feast` + `rival` | 20 | 0 | 15 |
| `feast` + `rush` | 0 | 51 | 0 |
| `rival` + `rush` | 0 | 0 | 34 |

## Gate trượt

Cặp `rival` + `rush` có 34 tuần trên seed 201–230. Người giỏi được 3 cúp ở 26 tuần.

Nguyên nhân: mọi tuần của một cặp dùng chung một tỉ lệ mục tiêu. Tỉ lệ đó quá dễ ở tuần 5 và 7, rồi khó hơn ở tuần 9 và 11.

| Cặp, 3 cúp trên số tuần | Chỉnh: tuần 5, 7 | Chỉnh: tuần 9, 11 | Kiểm: tuần 5, 7 | Kiểm: tuần 9, 11 |
| --- | --- | --- | --- | --- |
| `feast` + `rival` | 24/27 | 6/24 | 9/14 | 6/21 |
| `feast` + `rush` | 8/13 | 9/17 | 16/27 | 10/24 |
| `rival` + `rush` | 13/20 | 10/19 | 17/19 | 9/15 |

Vì vậy kết quả của một cặp phụ thuộc số tuần sớm và muộn trong nhóm seed. Nhóm này có 19 tuần sớm trên 34. Mỗi cặp chỉ có 30–50 tuần, nên sai số chuẩn là khoảng 7–9 điểm.

Hướng sửa:

1. Thêm hệ số cho cặp chuyện ở tuần 5 và 7, khoảng 1,02–1,03. Hạ tỉ lệ của ba cặp để tuần 9 và 11 dễ hơn.
2. Kiểm lại gate "đọc quán so với thuộc bảng". Trên seed chỉnh, hệ số này kéo chênh lệch từ +11 xuống 7–10 điểm.
3. Đo trên ít nhất 60 seed mới. Seed 201–230 đã dùng.

## Tắt và bật ở ba mức khó

Cột cúp là tỉ lệ tuần, 30 ván mỗi dòng. Dòng "Bật" là seed 201–230. Dòng "Tắt" là seed 161–190, đo ở đợt trước. Luật tắt không đổi từ đợt đó, nên không đo lại. Hai loại dòng khác seed, nên chỉ so được mức chênh lớn.

| Mức | Người chơi | Luật | Tuần 3–6: 3 cúp / từ 2 / từ 1 | Tuần 8–12: 3 cúp / từ 2 / từ 1 | Cúp trung bình | Tiền cuối tuần 12 (triệu) |
| --- | --- | --- | --- | --- | --- | --- |
| Dễ | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.480 |
| Dễ | Giỏi | Bật | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.391 |
| Dễ | Bình thường | Tắt | 0 % / 25 % / 100 % | 0 % / 9 % / 100 % | 1,16 | 398 |
| Dễ | Bình thường | Bật | 0 % / 16 % / 100 % | 0 % / 24 % / 100 % | 1,23 | 373 |
| Thường | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 3.849 |
| Thường | Giỏi | Bật | 63 % / 100 % / 100 % | 52 % / 100 % / 100 % | 2,57 | 3.612 |
| Thường | Bình thường | Tắt | 0 % / 39 % / 100 % | 0 % / 35 % / 100 % | 1,36 | 337 |
| Thường | Bình thường | Bật | 0 % / 0 % / 100 % | 0 % / 2 % / 100 % | 1,01 | 306 |
| Khó | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 2.898 |
| Khó | Giỏi | Bật | 38 % / 100 % / 100 % | 40 % / 100 % / 100 % | 2,43 | 2.814 |
| Khó | Bình thường | Tắt | 0 % / 30 % / 100 % | 0 % / 53 % / 100 % | 1,42 | 253 |
| Khó | Bình thường | Bật | 0 % / 0 % / 93 % | 0 % / 0 % / 100 % | 0,97 | 226 |

Khi tắt, ván chơi giống hệt `main`: 30 ván ở ba mức khó, seed 1–5, so state từng ngày.

Khi tắt, bot giỏi đạt 3 cúp ở mọi tuần 8–12. Bản thử trong issue đo 42 % ở mốc này. Bot ở đây chơi mạnh hơn, nên cột "tắt" chỉ dùng để so với cột "bật" cùng bảng.

## Kết quả theo từng chuyện

Bảng ghi tỉ lệ tuần được 3 cúp của người chơi giỏi, tuần 3–12. Cột "Số cũ" là bộ số trước, mức Thường, seed 101–130. Ba cột cuối là seed 201–230.

| Chuyện | Số cũ | Chỉnh, Thường | Số tuần | Dễ | Thường | Khó |
| --- | --- | --- | --- | --- | --- | --- |
| `feast` | 89 % | 58 % | 57 | 100 % | 60 % | 28 % |
| `rival` | 94 % | 58 % | 50 | 100 % | 56 % | 40 % |
| `rush` | 5 % | 54 % | 73 | 100 % | 58 % | 32 % |
| `feast` + `rival` | 80 % | 59 % | 35 | 100 % | 43 % | 69 % |
| `feast` + `rush` | 77 % | 57 % | 51 | 100 % | 51 % | 39 % |
| `rival` + `rush` | 33 % | 59 % | 34 | 100 % | **76,5 %** | 74 % |

Ở mức Khó, `feast` + `rival` dễ hơn mức Thường (69 % so với 43 %). Gate thứ tự độ khó gộp mọi chuyện, nên không thấy điều này.

Người chơi bình thường ở mức Khó, tỉ lệ tuần 3–6 không có cúp nào:

| Chuyện | Seed 101–130 | Seed 201–230 |
| --- | --- | --- |
| `feast` | 0 % | 3 % |
| `rival` | 34 % | 26 % |
| `feast` + `rival` | 7 % | 0 % |
| `rush` và hai cặp còn lại | 0 % | 0 % |
| Gộp | 10 % | 7 % |

Với bộ số trước, số gộp là 32 % trên seed 101–130 và 22 % trên seed 161–190.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm, seed 201–230. Giới hạn là +5.

| Mẹo | Tuần 3–6 | Tuần 8–12 | Tuần 3–12 |
| --- | --- | --- | --- |
| Cho nhân viên nghỉ rồi gọi lại | 0,0 | 0,0 | 0,0 |
| Sa thải rồi thuê lại | −24,2 | −30,7 | −26,7 |
| Để dành tiền tới thứ Hai | +0,8 | 0,0 | +1,0 |
| Để dành tiền tới thứ Ba | +3,3 | 0,0 | +1,7 |

Ở hai mẹo đầu, bot nhập đủ hàng cho cả đội trước khi cho nhân viên nghỉ. Trước đây bot thiếu hàng, nên mẹo đầu ra −41 điểm.

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 201–230.

| Chuyện | Trung bình | Tuần cao nhất |
| --- | --- | --- |
| `feast` | 0,04 % | 0,7 % |
| `feast` + `rival` | 0,15 % | 1,3 % |
| `feast` + `rush` | 0,13 % | 1,2 % |
| `rival` | 0,04 % | 1,2 % |
| `rival` + `rush` | 0,17 % | 0,9 % |
| `rush` | 0,01 % | 0,4 % |

Cách cũ nhập theo số bán của hôm qua. Với cách đó, vài tuần hai chuyện có tới 16,6 % khách gặp món hết hàng.

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Hệ số khách trong mục tiêu | 1,2 | 1 | Quán ít khách chỉ phục vụ khoảng 0,9 lần số khách của ngày trung tính. Hệ số 1,2 làm các tuần đó khó hơn hẳn tuần quán kín. |
| Sức làm: phần của `serviceCapacity` | 0,97 | 1,09 | Quán kín khách lãi gấp 1,10–1,17 lần mô hình cũ. Quán ít khách chỉ 1,04 lần. |
| Sức làm: khách mỗi người phục vụ | 475 | 530 | Cùng lý do. Hai số tăng cùng tỉ lệ 1,12. |
| Sức làm của cách `hands` | ×1,42 | ×1,23 | Đo trên ván chơi: `hands` chỉ thêm khoảng 23 % sức làm. Số cũ làm mục tiêu tuần `rush` quá cao. |
| Khách chịu giá thường, tuần `rival` | 35 % | 44 % | Người bình thường ở mức Khó mất cúp gần như mọi tuần `rival`. |
| Khách chịu giá thường, cặp có `rival` | 26 % | 32 % | Giữ tỉ lệ giữa hai số này gần như cũ (0,73 so với 0,74). |
| Khách không để ý giá, cặp có `feast` | 20 % | 18 % | Quán giỏi chuyển từ `high` sang `soft` ở `feast` + `rival`. |
| Tỉ lệ mục tiêu | 1,20–1,36 theo tuần | 0,94–1,085 theo chuyện | Một tỉ lệ chung cho 3 cúp ở 5 % tuần `rush` và 94 % tuần `rival`. Mô hình mới đúng hơn, nên tỉ lệ gần 1. |
| Tỉ lệ tuần 3 và 4 | 1,20 | ×1,02 của tỉ lệ trên | Nâng cấp mua trong hai tuần này có lời ngay. |
| Mũ của cỡ quán | −0,08 | 0,06 một chuyện; 0,12 hai chuyện | Quán nhỏ chỉ lãi khoảng 0,88 lần mô hình, quán giỏi khoảng 1,00. |
| Mức Khó | 0,99 | 1,04 | Với 0,99, người giỏi ở mức Khó được nhiều cúp hơn mức Thường từ tuần 8. |

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Giới hạn đã biết

- Cặp `rival` + `rush` vượt trần 75 %. Xem [Gate trượt](#gate-trượt).
- Ở tuần hai chuyện, quán giỏi được 3 cúp ít hơn khi đọc số so với khi thuộc bảng: 56 % so với 68 %. Hai quán ít nâng cấp kéo số gộp của 6 quán lên. Phần lệch nằm ở `feast` + `rival`: quán giỏi đọc số được 15/35 tuần, chọn `soft` mọi tuần được 30/35. Số ở màn thứ Hai của hai cách này gần bằng nhau, và quán giỏi chọn `hands` ở 29/35 tuần.
- Ở tuần hai chuyện, quán ngừng nâng cấp được 3 cúp ở 85 % số tuần, quán giỏi 56 %. Tính cả tuần một chuyện thì quán giỏi hơn.
- Ở mức Khó, người chơi bình thường vẫn mất cúp ở 26 % số tuần `rival` trong tuần 3–6.
- Giá riêng từng món không nằm trong mục tiêu. Tuần sau tuần 12 chưa đo.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Đặt `STREET_SEEDS=231-290` để đổi seed.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
