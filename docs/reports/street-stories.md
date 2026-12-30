# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **tắt**. Khi tắt, mọi ván chạy đúng như trước.

## Kết quả

Trên seed 301–360, 50 trên 52 phép kiểm đạt. **Hai gate trượt**, nên công tắc vẫn tắt:

| Gate trượt | Cần | Đo được | Sai số chuẩn |
| --- | --- | --- | --- |
| Số màn thứ Hai so với chơi thật: quán hai nhân viên, `feast` + `rival` | ≥ 90 % số tuần mất ≤ 7 % | 85 % (81/95 tuần) | 3,9 điểm |
| Tuần hai chuyện, 6 quán: đọc số so với thuộc bảng, tỉ lệ 3 cúp | ≥ +10 điểm | +9,4 điểm | 1,1 điểm |

Không số nào được sửa sau lượt đo này. Nguyên nhân và hướng sửa nằm ở [Hai gate trượt](#hai-gate-trượt).

Những phần đạt:

- Số màn thứ Hai chỉ đúng ở 23 trên 24 ô (4 quán × 6 nhóm chuyện). Ở quán giỏi, cả sáu nhóm có ít nhất 98 % số tuần mất ≤ 7 %.
- Người giỏi được 3 cúp ở 51–69 % số tuần của từng nhóm. Giới hạn là 40–75 %.
- Mức Khó không dễ hơn mức Thường ở nhóm nào.

Người chơi trong bảng là bot (`tests/longsim/street.ts`). Chưa có người thật nào chơi thử luật này.

## Cách đo

1. Chỉnh số trên seed 101–160.
2. Chốt số trong commit `2ea5806`.
3. Chạy seed 301–360 đúng một lần bằng lệnh ở [Chạy lại phép đo](#chạy-lại-phép-đo). Không sửa số nào sau lượt đó.

Seed 161–230 đã dùng ở hai vòng trước, nên không dùng để kiểm.

Mỗi ván dài 12 tuần. Các người chơi chính:

| Người chơi | Cách chơi |
| --- | --- |
| Giỏi (`good`) | Làm một việc mỗi phút game, thuê 4 người, mua mọi nâng cấp đủ tiền, luôn chạy chiến dịch. Đọc số ở màn thứ Hai để chọn cách bán. |
| Bình thường (`casual`) | Làm một việc mỗi 10 phút game, thuê 2 người, ít nâng cấp, không chiến dịch. Không bao giờ chọn cách bán. |
| Ngừng nâng cấp (`stops`) | Như người giỏi, nhưng không mua nâng cấp sau tuần 1. |
| Hai nhân viên (`two_staff`) | Như người giỏi, nhưng chỉ thuê một người pha chế và một người phục vụ. |
| Không phục vụ (`no_server`) | Như người giỏi, nhưng chỉ thuê hai người pha chế. |
| Một cách bán | Như người giỏi, nhưng tuần nào cũng chọn cùng một cách. |
| Thuộc bảng | Như người giỏi, nhưng chọn theo chuyện mà không nhìn cỡ quán. |

Bot "thuộc bảng" chọn `soft` cho `feast` + `rival`, `high` cho `feast` + `rush`, `hands` cho `rival` + `rush`. Một gate kiểm bảng này khớp cách hay thắng nhất của từng cặp.

**Lãi thật** của một cách bán đo như sau:

1. Bot chơi tới tối Chủ nhật. Phép đo giữ lại state lúc đó.
2. Từ đúng state đó, bot chơi lại cả tuần ba lần, mỗi lần một cách bán.
3. Cách có lãi tuần cao nhất là cách tốt nhất của tuần.

## Số màn thứ Hai so với chơi thật

Gate: với từng nhóm chuyện, cách mà số màn thứ Hai chỉ vào mất trung vị ≤ 3 % lãi so với cách tốt nhất. Ở ít nhất 90 % số tuần, phần mất ≤ 7 %. Gate chạy cho bốn quán.

| Quán | Chuyện | Số tuần | Mất, trung vị | Tuần mất ≤ 7 % | Mất nhiều nhất | Đạt |
| --- | --- | --- | --- | --- | --- | --- |
| Giỏi | `feast` | 118 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `rival` | 116 | 0,0 % | 100 % | 4,4 % | Có |
| Giỏi | `rush` | 126 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `feast` + `rival` | 95 | 0,0 % | 98 % | 13,8 % | Có |
| Giỏi | `feast` + `rush` | 68 | 0,0 % | 100 % | 3,2 % | Có |
| Giỏi | `rival` + `rush` | 77 | 0,0 % | 99 % | 7,2 % | Có |
| Ngừng nâng cấp | `feast` | 118 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rival` | 116 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rush` | 126 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rival` | 95 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rush` | 68 | 0,0 % | 94 % | 10,7 % | Có |
| Ngừng nâng cấp | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` | 118 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `rival` | 116 | 0,0 % | 100 % | 6,7 % | Có |
| Hai nhân viên | `rush` | 126 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` + `rival` | 95 | 0,0 % | 85 % | 20,6 % | **Không** |
| Hai nhân viên | `feast` + `rush` | 68 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` | 118 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` | 116 | 0,0 % | 98 % | 7,6 % | Có |
| Không phục vụ | `rush` | 126 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` + `rival` | 95 | 0,0 % | 96 % | 10,4 % | Có |
| Không phục vụ | `feast` + `rush` | 68 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |

### Vì sao số cũ chỉ sai

Gate cũ so hai hàm đọc cùng một mô hình, nên không thấy mô hình sai. Mô hình cũ sai ở bốn chỗ:

- **Giờ cao điểm.** Mô hình cũ coi khách tới đều cả ngày. Giờ cao điểm có gấp 2,5 lần khách, nên quán vừa đủ sức vẫn mất khách ở giờ đó.
- **Người phục vụ.** Mô hình cũ lấy người phục vụ làm giới hạn của cả quán. Khi chơi thật, người chơi và người pha chế cũng mang đồ uống.
- **Chỗ ngồi.** Mô hình cũ không tính số ghế. Quán ít bàn hết chỗ trước khi hết sức làm.
- **Giá nguyên liệu và thời tiết.** Mô hình cũ tính một ngày nắng, giá gốc. Trung bình các ngày có giá nguyên liệu cao hơn 8,5 %, và ngày mưa hay hội chợ đổi số khách từ ×0,75 tới ×1,54.

Gate cũ vẫn giữ và luôn đạt. Trong mô hình mới, số khách trong quán nhân `profitPerGuest` luôn xếp ba cách theo đúng thứ tự lãi.

### Đọc theo hình

Màn thứ Hai vẽ số đã làm tròn: 13 cột tới cửa và 10 xu. Bot `drawnWay` đọc đúng hình đó. Phép này không phải gate, vì hình thuộc phần giao diện.

| Quán | Chuyện | Số tuần | Mất, trung vị | Tuần mất ≤ 7 % | Mất nhiều nhất | ≥ 90 % |
| --- | --- | --- | --- | --- | --- | --- |
| Giỏi | `feast` + `rival` | 95 | 0,0 % | 98 % | 13,8 % | Có |
| Giỏi | `rival` + `rush` | 77 | 0,0 % | 96 % | 11,6 % | Có |
| Ngừng nâng cấp | `feast` + `rush` | 68 | 0,0 % | 93 % | 10,7 % | Có |
| Hai nhân viên | `rival` | 116 | 0,0 % | 97 % | 10,0 % | Có |
| Hai nhân viên | `feast` + `rival` | 95 | 0,0 % | 91 % | 15,8 % | Có |
| Không phục vụ | `rival` | 116 | 0,0 % | 97 % | 11,4 % | Có |
| Không phục vụ | `feast` + `rival` | 95 | 0,0 % | 84 % | 21,4 % | Không |

## Hai gate trượt

### Quán hai nhân viên ở `feast` + `rival`

Có 14 trên 95 tuần mất hơn 7 % lãi. Tuần mất nhiều nhất mất 20,6 %.

- Ở 13 tuần, số chỉ vào `high` nhưng `soft` lãi nhất khi chơi thật.
- Ở 12 trên 14 tuần, mô hình cho lãi của `high` và `soft` chênh nhau dưới 7 %.
- Ở 13 tuần đó, lãi thật của `soft` bằng 1,00–1,11 lần mô hình. Lãi thật của `high` chỉ bằng 0,85–0,99 lần.

Quán nhỏ đứng gần điểm đổi giữa hai cách, nên một sai lệch nhỏ của mô hình đủ làm số chỉ nhầm. Trên seed 101–130, ô này đạt 92 %, sát ngưỡng.

Hướng sửa: đo lại số khách chịu giá `high` ở quán hai nhân viên, rồi sửa phần khách của `high` trong mô hình. Không sửa bằng tỉ lệ mục tiêu, vì tỉ lệ đó không đổi thứ tự ba cách.

### Đọc số so với thuộc bảng

Mức hơn gộp 6 quán là +9,4 điểm, thiếu 0,6 điểm. Bảng ở [Tuần hai chuyện](#tuần-hai-chuyện) cho thấy hai quán không góp gì:

- Quán giỏi đọc ra đúng cách trong bảng ở cả 240 tuần, nên mức hơn là 0.
- Quán sáu nhân viên chỉ được 3 cúp ở 11 % số tuần, dù chọn cách nào.

Hướng sửa: hạ mục tiêu của quán sáu nhân viên ở tuần hai chuyện. Khi quán này đủ sức được 3 cúp, chọn đúng cách mới đổi được số cúp.

Sửa xong phải chốt số, rồi đo trên ít nhất 60 seed mới. Seed 301–360 đã dùng.

## Mục tiêu theo thời tiết của ngày

Mục tiêu của ngày đã qua và của hôm nay tính theo thời tiết, hội chợ và giá nguyên liệu thật của ngày đó. Các ngày còn lại tính theo ngày trung bình (`MEAN_DAY`). Số ở màn thứ Hai không đổi theo ngày.

Lý do: trước đây tuần mưa và tuần nhiều hội chợ có cùng mục tiêu, nên thời tiết quyết định cúp thứ ba. Mục tiêu mới giảm sau ngày mưa và tăng sau ngày hội chợ.

Lý do `rain` của báo cáo vẫn giữ. Lý do này nói đúng về số khách, nhưng mục tiêu đã trừ phần mưa. Người làm giao diện nên xem lại câu chữ.

## Tiêu chí

Cột "Kiểm" là seed 301–360, mỗi người chơi 60 ván.

| Tiêu chí | Giới hạn | Kiểm | Đạt |
| --- | --- | --- | --- |
| Tuần 3–6, giỏi, 3 cúp | 50–75 % | 59 % | Có |
| Tuần 3–6, giỏi, từ 2 cúp | ≥ 85 % | 100 % | Có |
| Tuần 3–6, bình thường, từ 1 cúp | ≥ 80 % | 100 % | Có |
| Tuần 8–12, giỏi, 3 cúp | 40–75 % | 57 % | Có |
| Tuần 8–12, giỏi, từ 2 cúp | ≥ 85 % | 100 % | Có |
| Tuần 8, 10, 12 (một chuyện), giỏi, 3 cúp | 35–80 % | 59 % | Có |
| Tuần 9, 11 (hai chuyện), giỏi, 3 cúp | 35–80 % | 54 % | Có |
| Tuần 7, giỏi, 3 cúp | ≤ 80 % | 55 % | Có |
| Tuần 3–12, giỏi, 3 cúp, từng nhóm trong 6 nhóm chuyện | 40–75 % | 51–69 % | Có |
| Tuần 7–12, bình thường, từ 1 cúp | ≥ 75 % | 100 % | Có |
| Tuần hai chuyện, bình thường, từ 1 cúp | ≥ 80 % | 100 % | Có |
| Tuần 3–6, cách bán hay nhất chiếm nhiều nhất | ≤ 60 % | 35 % | Có |
| Tuần 4–6, lãi thêm so với cách hay nhất tuần trước (trung vị) | ≥ 5 % | 35 % | Có |
| Hai chuyện, quán giỏi, một cách bán hay nhất | ≤ 60 % | 40 % | Có |
| Hai chuyện, 6 quán, một cách bán hay nhất | ≤ 60 % | 38 % | Có |
| Hai chuyện, 6 quán, theo từng cặp | ≤ 80 % | 69 %; 74 %; 65 % | Có |
| Bảng của bot "thuộc bảng" là cách hay thắng nhất của từng cặp | đúng cả ba cặp | đúng | Có |
| Hai chuyện, 6 quán, 3 cúp: đọc số so với thuộc bảng | ≥ +10 điểm | 51,2 % / 41,7 % | **Không** |
| Hai chuyện, quán giỏi, 3 cúp: đọc số so với thuộc bảng | không thấp hơn | 56,7 % / 56,7 % | Có |
| Hai chuyện, 3 cúp: giỏi so với ngừng nâng cấp | không thấp hơn | 56,7 % / 39,6 % | Có |
| Số màn thứ Hai so với chơi thật, 4 quán × 6 nhóm | trung vị ≤ 3 %; ≥ 90 % số tuần ≤ 7 % | 23/24 ô đạt | **Không** |
| Trong mô hình: lãi của cách được chọn so với cách tốt nhất | ≥ 93 % | 100 % | Có |
| Tuần 3–6, 3 cúp: giỏi so với cách bán cố định tốt nhất | ≥ +15 điểm | 59 % / 22 % | Có |
| Số cúp trung bình: giỏi so với ngừng nâng cấp | không thấp hơn | 2,58 / 2,36 | Có |
| Dễ: giỏi 3 cúp, tuần 3–6 và 8–12; bình thường từ 1 cúp | ≥ Thường; ≥ 90 % | 100 %; 100 %; 100 % | Có |
| Khó: giỏi 3 cúp, tuần 3–6; tuần 8–12 | < Thường | 28 %; 28 % | Có |
| Giỏi, 3 cúp, tuần 3–12: Dễ ≥ Thường ≥ Khó | đúng thứ tự | 100 %; 58 %; 28 % | Có |
| Khó không dễ hơn Thường ở từng nhóm chuyện | trong sai số đo | 6/6 nhóm đạt | Có |
| Khó, bình thường, tuần 3–6, không cúp | < 22 % | 0,4 % | Có |
| Bốn mẹo hạ mục tiêu, tuần 3–6, 8–12 và 3–12 | ≤ +5 điểm | cao nhất +1,0 | Có |
| Khách gặp món hết hàng, trung bình từng nhóm chuyện | ≤ 5 % | cao nhất 0,25 % | Có |

## Kết quả theo từng chuyện

Tỉ lệ tuần được 3 cúp của người chơi giỏi, tuần 3–12. Sau dấu ± là sai số chuẩn, tính bằng điểm phần trăm.

| Chuyện | Số tuần | Dễ | Thường | Khó | Khó − Thường | Cho phép tới | Đạt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `feast` | 118 | 100 % | 69 % ±4,3 | 31 % ±4,2 | −38,1 | +9,9 | Có |
| `rival` | 116 | 100 % | 56 % ±4,6 | 27 % ±4,1 | −29,3 | +10,1 | Có |
| `rush` | 126 | 100 % | 51 % ±4,5 | 29 % ±4,1 | −21,4 | +9,9 | Có |
| `feast` + `rival` | 95 | 100 % | 56 % ±5,1 | 31 % ±4,7 | −25,3 | +11,4 | Có |
| `feast` + `rush` | 68 | 100 % | 62 % ±5,9 | 34 % ±5,7 | −27,9 | +13,5 | Có |
| `rival` + `rush` | 77 | 100 % | 53 % ±5,7 | 14 % ±4,0 | −39,0 | +11,4 | Có |

## Tuần hai chuyện

Tỉ lệ 3 cúp ở tuần hai chuyện.

| Quán | Đọc số | Thuộc bảng | Chênh (điểm) |
| --- | --- | --- | --- |
| Giỏi | 57 % | 57 % | 0,0 |
| Ngừng nâng cấp | 40 % | 28 % | +12,1 |
| Chậm (`slow`) | 35 % | 30 % | +4,6 |
| Hai nhân viên | 95 % | 85 % | +9,6 |
| Sáu nhân viên | 11 % | 11 % | +0,4 |
| Không phục vụ | 70 % | 40 % | +30,0 |
| **Gộp 6 quán** | 51 % | 42 % | +9,4 |

Cách tốt nhất theo mô hình, số tuần `soft` / `high` / `hands`:

| Cặp | Quán giỏi | 6 quán |
| --- | --- | --- |
| `feast` + `rival` | 95 / 0 / 0 | 393 / 177 / 0 |
| `feast` + `rush` | 0 / 68 / 0 | 0 / 303 / 105 |
| `rival` + `rush` | 0 / 0 / 77 | 160 / 0 / 302 |

## Ba mức khó

Tỉ lệ tuần, luật bật, seed 301–360.

| Mức | Người chơi | Tuần 3–6: 3 cúp / từ 2 / từ 1 | Tuần 8–12: 3 cúp / từ 2 / từ 1 | Cúp trung bình | Tiền cuối tuần 12 (triệu) |
| --- | --- | --- | --- | --- | --- |
| Dễ | Giỏi | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.309 |
| Dễ | Bình thường | 0 % / 2 % / 100 % | 0 % / 21 % / 100 % | 1,13 | 371 |
| Thường | Giỏi | 59 % / 100 % / 100 % | 57 % / 100 % / 100 % | 2,58 | 3.636 |
| Thường | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 304 |
| Khó | Giỏi | 28 % / 100 % / 100 % | 28 % / 100 % / 100 % | 2,28 | 2.774 |
| Khó | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 221 |

Khi tắt, ván chơi giống hệt `main`: 30 ván ở ba mức khó, seed 1–5, so state từng ngày.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm, seed 301–360. Giới hạn là +5.

| Mẹo | Tuần 3–6 | Tuần 8–12 | Tuần 3–12 |
| --- | --- | --- | --- |
| Cho nhân viên nghỉ rồi gọi lại | −0,4 | −1,0 | −0,3 |
| Sa thải rồi thuê lại | −10,8 | −5,3 | −7,2 |
| Để dành tiền tới thứ Hai | −0,8 | +0,7 | +0,3 |
| Để dành tiền tới thứ Ba | −3,3 | +1,0 | −0,5 |

Trên seed chỉnh, "để dành tiền tới thứ Ba" từng được +5,0 điểm ở tuần 3–6. Nguyên nhân: mục tiêu của ngày giữ lần đo có sức làm lớn nhất. Lò bánh làm sức làm giảm vài khách nhưng doanh thu tăng, nên ngày mua lò tính theo quán chưa có lò. Các lần đo trong ngày giờ so bằng doanh thu.

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 301–360.

| Chuyện | Trung bình | Tuần cao nhất |
| --- | --- | --- |
| `feast` | 0,06 % | 1,4 % |
| `rival` | 0,04 % | 0,8 % |
| `rush` | 0,00 % | 0,1 % |
| `feast` + `rival` | 0,25 % | 1,3 % |
| `feast` + `rush` | 0,13 % | 1,3 % |
| `rival` + `rush` | 0,12 % | 1,4 % |

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Số khách phục vụ được | min mềm của cả ngày | Cộng theo từng giờ mở cửa | Giờ cao điểm mất khách dù cả ngày vừa sức. |
| Hệ số khách trong mục tiêu | 1,2 | 1,016, nhân các loại ngày trong `MEAN_DAY` | Trung bình của thời tiết và hội chợ là 1,08. Quán kín khách không lời thêm từ ngày đông. |
| Giá nguyên liệu | Giá gốc | ×1,085 | Một phần ba số ngày có nhà cung cấp tăng giá. |
| Sức làm: phần của `serviceCapacity` | 0,97 | 1,115 | Khớp với ván chơi thật của năm quán. |
| Sức làm: khách mỗi người phục vụ | 475, giới hạn cả quán | 279, phần còn lại người chơi và người pha chế mang | Quán không có người phục vụ vẫn bán được. |
| Sức làm: khách mỗi ghế | Không có | 43 | Quán ít bàn hết chỗ trước. |
| Sức làm của cách `hands` | ×1,42 | ×1,19 | Đi lại, uống và dọn bàn không nhanh hơn. |
| Khách chịu giá thường, tuần `rival` | 35 % | 44 % | Người bình thường ở mức Khó mất cúp gần như mọi tuần `rival`. |
| Khách chịu giá thường, cặp có `rival` | 26 % | 34 % | Với 32 %, `soft` và `hands` lãi gần bằng nhau ở `rival` + `rush`. |
| Khách không để ý giá, cặp có `feast` | 20 % | 18 % | Với 20 %, quán lớn chọn `high` ở cả hai cặp có `feast`. |
| Tỉ lệ mục tiêu | 1,20–1,36 theo tuần | 1,055–1,11 theo chuyện | Mô hình mới gần lãi thật, nên tỉ lệ gần 1. Không cần tách theo tuần. |
| Mũ của cỡ quán | −0,08 | 0,02 một chuyện; 0,05 hai chuyện | Tiền chiến dịch bằng nhau ở mọi quán, nên quán nhỏ giữ được ít lãi hơn. |
| Mức Khó | 0,99 | 1,02 | Để từng nhóm ở mức Khó không dễ hơn mức Thường. |

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Giới hạn đã biết

- Hai gate chưa đạt. Xem [Hai gate trượt](#hai-gate-trượt).
- Với quán giỏi, mỗi cặp chuyện chỉ có một cách tốt nhất ở mọi tuần. Vì vậy quán giỏi đọc số hay thuộc bảng đều ra cùng kết quả (57 %).
- Ở `rival` + `rush`, mô hình không đúng với cách `high`: khi chơi thật, `high` gần như không có lãi. Mô hình vẫn xếp `high` cuối, nên số chỉ cách tốt nhất không sai.
- Quán hai nhân viên được 3 cúp ở 95 % số tuần hai chuyện, quán sáu nhân viên được 11 %. Mục tiêu chưa hợp với cỡ của hai quán này.
- Người chơi bình thường ở mức Thường luôn được đúng một cúp.
- Bot luôn chạy chiến dịch, trừ người chơi bình thường. Chưa đo số màn thứ Hai với quán không quảng cáo.
- Giá riêng từng món không nằm trong mục tiêu. Tuần sau tuần 12 chưa đo.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Để đổi seed, đặt `STREET_SEEDS`:

```sh
STREET_SEEDS=301-360 VITEST_MAX_WORKERS=2 npm run sim:long -- street
```

- 60 seed với 2 worker mất khoảng 70 phút.
- Mỗi ván ghi vào `node_modules/.cache/street-games/`. Lượt bị dừng giữa chừng chạy tiếp từ ván còn thiếu.
- Tên thư mục là mã băm của `src/sim` và bot. Sửa một con số thì mọi ván được chơi lại.

> **Lưu ý:** CI không chạy `sim:long`. Nếu bạn sửa `src/sim/data/street.ts` hoặc mô hình trong `src/sim/streetWeek.ts`, chạy lệnh trên trước khi mở PR.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
