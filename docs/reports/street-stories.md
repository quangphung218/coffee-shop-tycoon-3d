# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **tắt**. Khi tắt, mọi ván chạy đúng như trước.

## Kết quả

Trên seed 161–190, cả 19 tiêu chí đều đạt.

Ba số nằm sát trần. Tuần 3–6 là 73 % và tuần 8–12 là 71 %, trần 75 %. Tuần 7 là 80 %, trần 80 %. Trên seed 101–130, ba số này là 64 %, 60 % và 67 %. Hai nhóm 30 seed lệch nhau tới 13 điểm.

**Độ khó chênh nhiều theo chuyện.** Ở tuần chỉ có `rush`, người giỏi được 3 cúp ở 8 % số tuần. Ở tuần `feast` hoặc `rival`, tỉ lệ này là 89 %. Các tiêu chí gộp mọi chuyện nên không thấy điều đó. Xem [Kết quả theo từng chuyện](#kết-quả-theo-từng-chuyện).

Người chơi trong bảng là bot (`tests/longsim/street.ts`). Chưa có người thật nào chơi thử luật này.

## Cách đo

1. Chỉnh số trên seed 101–130.
2. Chốt số trong code.
3. Chạy seed 161–190 một lần. Không sửa số nào sau lượt đó.

Mỗi ván dài 12 tuần. Các người chơi chính:

| Người chơi | Cách chơi |
| --- | --- |
| Giỏi (`good`) | Làm một việc mỗi phút game, thuê 4 người, mua mọi nâng cấp đủ tiền, luôn chạy chiến dịch. Đọc số ở màn thứ Hai để chọn cách bán. |
| Bình thường (`casual`) | Làm một việc mỗi 10 phút game, thuê 2 người, ít nâng cấp, không chiến dịch. Không bao giờ chọn cách bán. |
| Ngừng nâng cấp (`stops`) | Như người giỏi, nhưng không mua nâng cấp sau tuần 1. |
| Một cách bán | Như người giỏi, nhưng tuần nào cũng chọn cùng một cách. |
| Thuộc bảng | Như người giỏi, nhưng chọn theo chuyện mà không nhìn cỡ quán. |

Bot giỏi được chỉnh theo quán trong ảnh ngày 29 của issue, không theo tiêu chí. Sức làm là 386 so với 390 khách. Tiền là 374 so với 388 triệu.

## Tiêu chí

| Tiêu chí | Giới hạn | Seed 161–190 | Đạt |
| --- | --- | --- | --- |
| Tuần 3–6, giỏi, 3 cúp | 50–75 % | 73 % | Có |
| Tuần 3–6, giỏi, từ 2 cúp | ≥ 85 % | 100 % | Có |
| Tuần 3–6, bình thường, từ 1 cúp | ≥ 80 % | 99 % | Có |
| Tuần 8–12, giỏi, 3 cúp | 40–75 % | 71 % | Có |
| Tuần 8, 10, 12 (một chuyện), giỏi, 3 cúp | 35–80 % | 71 % | Có |
| Tuần 9, 11 (hai chuyện), giỏi, 3 cúp | 35–80 % | 70 % | Có |
| Tuần 7, giỏi, 3 cúp | ≤ 80 % | 80 % | Có |
| Tuần 8–12, bình thường, từ 1 cúp | ≥ 75 % | 100 % | Có |
| Tuần hai chuyện, bình thường, từ 1 cúp | ≥ 80 % | 100 % | Có |
| Tuần 3–6, cách bán hay nhất chiếm nhiều nhất | ≤ 60 % | 46 % | Có |
| Tuần 4–6, lãi thêm so với cách hay nhất tuần trước (trung vị) | ≥ 5 % | 30 % | Có |
| Hai chuyện, 6 quán, cách bán chiếm nhiều nhất | ≤ 60 % | 50 % | Có |
| Hai chuyện, 6 quán, theo từng cặp chuyện | ≤ 80 % | 66 %; 59 %; 70 % | Có |
| Hai chuyện, 3 cúp: đọc quán so với thuộc bảng | ≥ +10 điểm | 62 % / 48 % | Có |
| Tuần 3–6, 3 cúp: giỏi so với cách bán cố định tốt nhất | ≥ +15 điểm | 73 % / 43 % | Có |
| Số cúp trung bình: giỏi so với ngừng nâng cấp | không thấp hơn | 2,72 / 2,20 | Có |
| Dễ: giỏi 3 cúp (tuần 3–6); bình thường từ 1 cúp | ≥ Thường; ≥ 90 % | 96 %; 100 % | Có |
| Khó: giỏi 3 cúp (tuần 3–6) | < Thường | 38 % | Có |
| Phá sản, mọi bot, 12 tuần | 0 | 0 | Có |

Tiêu chí "hai chuyện, ≤ 60 %" tính trên cả 6 quán. Tính riêng quán của người chơi giỏi thì con số là 78 %. Lý do: hai trong ba cặp chuyện có `feast`, và quán lớn hợp với giá cao ở cả hai cặp đó.

## Tắt và bật ở ba mức khó

Cùng seed 161–190, 30 ván mỗi dòng. Cột cúp là tỉ lệ tuần.

| Mức | Người chơi | Luật | Tuần 3–6: 3 cúp / từ 2 / từ 1 | Tuần 8–12: 3 cúp / từ 2 / từ 1 | Cúp trung bình | Tiền cuối tuần 12 (triệu) |
| --- | --- | --- | --- | --- | --- | --- |
| Dễ | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.480 |
| Dễ | Giỏi | Bật | 96 % / 100 % / 100 % | 99 % / 100 % / 100 % | 2,98 | 4.352 |
| Dễ | Bình thường | Tắt | 0 % / 25 % / 100 % | 0 % / 9 % / 100 % | 1,16 | 398 |
| Dễ | Bình thường | Bật | 0 % / 1 % / 100 % | 0 % / 11 % / 100 % | 1,07 | 355 |
| Thường | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 3.849 |
| Thường | Giỏi | Bật | 73 % / 100 % / 100 % | 71 % / 100 % / 100 % | 2,72 | 3.616 |
| Thường | Bình thường | Tắt | 0 % / 39 % / 100 % | 0 % / 35 % / 100 % | 1,36 | 337 |
| Thường | Bình thường | Bật | 0 % / 0 % / 99 % | 0 % / 0 % / 100 % | 1,00 | 287 |
| Khó | Giỏi | Tắt | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 2.898 |
| Khó | Giỏi | Bật | 38 % / 100 % / 100 % | 56 % / 100 % / 100 % | 2,51 | 2.864 |
| Khó | Bình thường | Tắt | 0 % / 30 % / 100 % | 0 % / 53 % / 100 % | 1,42 | 253 |
| Khó | Bình thường | Bật | 0 % / 0 % / 78 % | 0 % / 0 % / 97 % | 0,89 | 206 |

Khi tắt, bot giỏi đạt 3 cúp ở mọi tuần 8–12. Bản thử trong issue đo 42 % ở mốc này. Bot ở đây chơi mạnh hơn, nên cột "tắt" chỉ dùng để so với cột "bật" cùng bảng.

## Kết quả theo từng chuyện

Bảng ghi tỉ lệ tuần được 3 cúp của người chơi giỏi, seed 161–190, tuần 3–12.

| Chuyện | Số tuần | Dễ | Thường | Khó |
| --- | --- | --- | --- | --- |
| `feast` | 76 | 100 % | 89 % | 50 % |
| `rival` | 56 | 100 % | 89 % | 43 % |
| `rush` | 48 | 88 % | 8 % | 4 % |
| `feast` + `rival` | 58 | 100 % | 83 % | 98 % |
| `feast` + `rush` | 38 | 100 % | 97 % | 26 % |
| `rival` + `rush` | 24 | 100 % | 42 % | 88 % |

Seed 101–130 cho kết quả tương tự ở mức Thường: `rush` 5 %, `feast` 89 %, `rival` 94 %.

Ở tuần `rush`, người giỏi luôn chọn đúng cách hay nhất (`hands`, 48/48 tuần). Người này vẫn chỉ đạt trung bình 0,78 lần mục tiêu lãi. Ở tuần `feast` con số là 0,93. Vậy mục tiêu của tuần `rush` quá cao, không phải người chơi chọn sai.

Hướng sửa: thêm hệ số mục tiêu riêng cho từng chuyện, rồi chỉnh trên seed 101–130. Lượt kiểm sau đó cần một nhóm seed mới, vì seed 161–190 đã dùng.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm. Giới hạn là +5.

| Mẹo | Tuần 3–6 | Tuần 8–12 | Tuần 3–12 |
| --- | --- | --- | --- |
| Cho nhân viên nghỉ rồi gọi lại | −40,0 | −42,7 | −41,3 |
| Sa thải rồi thuê lại | −37,5 | −29,3 | −33,0 |
| Để dành tiền tới thứ Hai | −0,8 | +2,0 | +0,7 |
| Để dành tiền tới thứ Ba | −3,3 | −1,3 | −2,3 |

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 161–190.

| Chuyện | Trung bình | Tuần cao nhất |
| --- | --- | --- |
| `feast` | 0,05 % | 1,0 % |
| `feast` + `rival` | 0,21 % | 1,2 % |
| `feast` + `rush` | 0,12 % | 1,2 % |
| `rival` | 0,08 % | 0,8 % |
| `rival` + `rush` | 0,17 % | 1,2 % |
| `rush` | 0,05 % | 0,8 % |

Cách cũ nhập theo số bán của hôm qua. Với cách đó, vài tuần hai chuyện có tới 16,6 % khách gặp món hết hàng.

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Hệ số khách trong mục tiêu | 1,2 | 1 | Quán ít khách chỉ phục vụ khoảng 0,9 lần số khách của ngày trung tính. Hệ số 1,2 làm các tuần đó khó hơn hẳn tuần quán kín. |
| Mũ của cỡ quán | −0,08 | 0,04 | Quán lớn vượt sức làm nhiều hơn quán nhỏ (1,19 so với 1,07 lần). Với −0,08, hai quán ít nâng cấp chỉ được 3 cúp ở 1 trên 600 tuần. |
| Tỉ lệ tuần 3; tuần 4 | 1,20; 1,20 | 1,17; 1,19 | Chỉnh lại theo hai số trên. |
| Tỉ lệ từ tuần 5, một chuyện | 1,20–1,26 | 1,21 | Như trên. Một số cho mọi tuần. |
| Tỉ lệ từ tuần 5, hai chuyện | 1,22–1,36 | 1,12 | Như trên. |
| Mức Khó | 0,99 | 1,03 | Với 0,99, người giỏi ở mức Khó được nhiều cúp hơn mức Thường từ tuần 8. |

Với số gốc của issue, người giỏi được 3 cúp ở 90 % tuần một chuyện và 22 % tuần hai chuyện từ tuần 7. Khi đó số ở màn thứ Hai chỉ đúng cách tốt nhất ở khoảng 90 % tuần.

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Giới hạn đã biết

- Ở mức Khó, người chơi bình thường không có cúp nào ở 22 % số tuần 3–6. Khi tắt luật, tỉ lệ này là 0 %. Phần lớn là tuần `rival`: 23 trên 25 tuần không có cúp.
- Người chơi bình thường được ít cúp hơn trước, vì người này không chọn cách bán.
- Giá riêng từng món không nằm trong mục tiêu.
- Tuần sau tuần 12 chưa đo.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Đặt `STREET_SEEDS=161-190` để đổi seed.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
