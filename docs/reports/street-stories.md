# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **tắt**. Khi tắt, mọi ván chạy đúng như trước.

## Kết quả

@@RESULT@@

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

@@CRITERIA@@

Người chơi giỏi tính riêng thì có một cách bán hay nhất ở @@GOODPAIR@@ số tuần hai chuyện. Tiêu chí 60 % tính trên cả 6 quán.

## Tắt và bật ở ba mức khó

Cùng seed 161–190, 30 ván mỗi dòng. Cột cúp là tỉ lệ tuần.

@@OFFON@@

Khi tắt, bot giỏi đạt 3 cúp ở mọi tuần 8–12. Bản thử trong issue đo 42 % ở mốc này. Bot ở đây chơi mạnh hơn, nên cột "tắt" chỉ dùng để so với cột "bật" cùng bảng.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm. Giới hạn là +5.

@@TRICKS@@

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 161–190.

@@STOCK@@

Cách cũ nhập theo số bán của hôm qua. Với cách đó, vài tuần hai chuyện có tới 16,6 % khách gặp món hết hàng.

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Hệ số khách trong mục tiêu | 1,2 | 1 | Quán ít khách chỉ phục vụ khoảng 0,9 lần số khách của ngày trung tính. Hệ số 1,2 làm các tuần đó khó hơn hẳn tuần quán kín. |
| Mũ của cỡ quán | −0,08 | 0,04 | Quán lớn vượt sức làm nhiều hơn quán nhỏ (1,19 so với 1,07 lần). Với −0,08, quán nhỏ không bao giờ được 3 cúp, dù chọn đúng. |
| Tỉ lệ tuần 3; tuần 4 | 1,20; 1,20 | 1,17; 1,19 | Chỉnh lại theo hai số trên. |
| Tỉ lệ từ tuần 5, một chuyện | 1,20–1,26 | 1,21 | Như trên. Một số cho mọi tuần. |
| Tỉ lệ từ tuần 5, hai chuyện | 1,22–1,36 | 1,12 | Như trên. |
| Mức Khó | 0,99 | 1,03 | Với 0,99, người giỏi ở mức Khó được nhiều cúp hơn mức Thường từ tuần 8. |

Với số gốc của issue, người giỏi được 3 cúp ở 90 % tuần một chuyện và 22 % tuần hai chuyện từ tuần 7. Khi đó số ở màn thứ Hai chỉ đúng cách tốt nhất ở khoảng 90 % tuần.

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Giới hạn đã biết

- Loại chuyện quyết định nhiều tới độ khó. Người giỏi vượt mục tiêu dễ nhất ở tuần `feast`, khó nhất ở tuần `rush` và `rival` + `rush`.
- Người chơi bình thường được ít cúp hơn trước, vì người này không chọn cách bán.
- Giá riêng từng món không nằm trong mục tiêu.
- Tuần sau tuần 12 chưa đo.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Đặt `STREET_SEEDS=161-190` để đổi seed.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
