# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **bật**. Tuần đã bắt đầu trước khi bật giữ luật cũ tới hết tuần.

## Kết quả

Trên seed 481–540, **mọi gate đạt**, nên công tắc bật. Hai gate trượt ở vòng 3 nay cách ngưỡng xa.

| Gate | Cần | Vòng 3, seed 361–420 | Lượt 1, seed 421–480 | Lượt 2, seed 481–540 |
| --- | --- | --- | --- | --- |
| Số màn thứ Hai so với chơi thật: quán hai nhân viên, `feast` + `rival` | ≥ 90 % số tuần mất ≤ 7 % | 87 % | 98 % (85 tuần) | 100 % (103 tuần) |
| Tuần hai chuyện, 6 quán: một cách bán hay nhất ở `feast` + `rush` | ≤ 80 % số tuần | 80,04 % | 63,7 % (302/474 tuần) | 63,4 % (354/558 tuần) |
| Tuần hai chuyện, 6 quán: đọc số so với thuộc bảng, tỉ lệ 3 cúp | ≥ +10 điểm | +13,3 điểm | +17,1 điểm | +19,6 điểm |
| Người giỏi, `rival`, 3 cúp | 40–75 % | 64 % | **76,3 %, trượt** | 72,2 % (70/97 tuần) |

- Lượt 1 trượt một gate. Nguyên nhân và cách sửa nằm ở [Cách đo](#cách-đo).
- Ba nhóm chuyện nằm sát trần 75 % ở lượt 2: `feast` 73 %, `rival` 72 %, `feast` + `rival` 72 %. Khoảng cách tới trần chỉ 0,3–0,5 sai số chuẩn, nên một lượt seed khác có thể vượt.
- Số và hình màn thứ Hai chỉ đúng ở cả 24 ô (4 quán × 6 nhóm chuyện), ở cả hai lượt.

Người chơi trong bảng là bot (`tests/longsim/street.ts`). Chưa có người thật nào chơi thử luật này.

## Cách đo

1. Chỉnh số trên seed 101–260, đã dùng ở các vòng trước. Mọi gate được chấm trên 40 seed. Người giỏi ở mức Thường được chấm trên 160 seed.
2. Chốt số trong commit `882af28`. Chạy seed 421–480 đúng một lần. Một trên 172 phép so trượt: `rival`, người giỏi được 3 cúp 76,3 % (87 trên 114 tuần), trần 75 %.
3. Tìm nguyên nhân. Mục tiêu của `rival` hơi thấp: 160 seed đầu cho 62 %, 60 seed sau cho 76 %, gộp lại 66 %.
4. Khớp lại tỉ lệ mục tiêu trên cả 220 seed. Ba tỉ lệ tăng 0,002–0,004: `rival`, `feast`, `rival` + `rush`. Không sửa gate nào.
5. Chốt số trong commit `6b9b58f`. Chạy seed 481–540 đúng một lần.

Sai số chuẩn tính bằng bootstrap theo seed, vì các tuần của một ván không độc lập.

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
| Giỏi | `feast` | 112 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `rival` | 97 | 0,0 % | 100 % | 1,7 % | Có |
| Giỏi | `rush` | 151 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `feast` + `rival` | 103 | 0,0 % | 100 % | 4,4 % | Có |
| Giỏi | `feast` + `rush` | 93 | 0,0 % | 99 % | 7,3 % | Có |
| Giỏi | `rival` + `rush` | 44 | 0,0 % | 100 % | 1,7 % | Có |
| Ngừng nâng cấp | `feast` | 112 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rival` | 97 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rush` | 151 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rival` | 103 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rush` | 93 | 0,0 % | 100 % | 3,3 % | Có |
| Ngừng nâng cấp | `rival` + `rush` | 44 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` | 112 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `rival` | 97 | 0,0 % | 100 % | 0,3 % | Có |
| Hai nhân viên | `rush` | 151 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` + `rival` | 103 | 0,0 % | 100 % | 6,0 % | Có |
| Hai nhân viên | `feast` + `rush` | 93 | 0,0 % | 100 % | 2,3 % | Có |
| Hai nhân viên | `rival` + `rush` | 44 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` | 112 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` | 97 | 0,0 % | 100 % | 4,3 % | Có |
| Không phục vụ | `rush` | 151 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` + `rival` | 103 | 0,0 % | 99 % | 7,3 % | Có |
| Không phục vụ | `feast` + `rush` | 93 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` + `rush` | 44 | 0,0 % | 100 % | 0,0 % | Có |

### Vì sao số cũ chỉ sai

Gate cũ so hai hàm đọc cùng một mô hình, nên không thấy mô hình sai. Mô hình cũ sai ở bốn chỗ:

- **Giờ cao điểm.** Mô hình cũ coi khách tới đều cả ngày. Giờ cao điểm có gấp 2,5 lần khách, nên quán vừa đủ sức vẫn mất khách ở giờ đó.
- **Người phục vụ.** Mô hình cũ lấy người phục vụ làm giới hạn của cả quán. Khi chơi thật, người chơi và người pha chế cũng mang đồ uống.
- **Chỗ ngồi.** Mô hình cũ không tính số ghế. Quán ít bàn hết chỗ trước khi hết sức làm.
- **Giá nguyên liệu và thời tiết.** Mô hình cũ tính một ngày nắng, giá gốc. Trung bình các ngày có giá nguyên liệu cao hơn 8,5 %, và ngày mưa hay hội chợ đổi số khách từ ×0,75 tới ×1,54.

Gate cũ vẫn giữ và luôn đạt. Trong mô hình mới, số khách trong quán nhân `profitPerGuest` luôn xếp ba cách theo đúng thứ tự lãi.

### Đã sửa gì trong mô hình

Vòng 3 sửa hai sai lệch nhỏ cùng đẩy số về phía `high`:

- **Quán còn chỗ:** `GOAL_DEMAND_MULT` từ 1,016 xuống 0,994. Quán thật phục vụ 0,98–0,995 lần số khách của mô hình.
- **Quán kín khách:** `HOUR_CARRY_GUESTS` cho tối đa 4 khách chưa kịp phục vụ chờ sang giờ sau.

Vòng 4 sửa hai chỗ:

- **Lịch của tuần:** mô hình tính từng ngày theo `state.week.plan`, rồi lấy trung bình bảy ngày. Trước đó mô hình đọc một ngày trung bình.
- **Quán không có người phục vụ:** cách `hands` nhân sức làm với 1,15 (`HANDS_ALONE_CAPACITY_MULT`), không phải 1,195. Người pha chế phải tự mang đồ uống.

### Đọc theo hình

Hình làm tròn số khách tới một phần 13 sức làm lớn nhất. Chiều cao chồng xu bù phần làm tròn đó, nên diện tích xu bằng tiền của cách bán, sai số khoảng 1 %. Bot `drawnWay` đọc đúng hình đó. Bảng ghi các ô dưới 99,5 %; các ô còn lại đạt 100 %.

| Quán | Chuyện | Số tuần | Mất, trung vị | Tuần mất ≤ 7 % | Mất nhiều nhất | Đạt |
| --- | --- | --- | --- | --- | --- | --- |
| Giỏi | `feast` + `rush` | 93 | 0,0 % | 99 % | 7,3 % | Có |
| Không phục vụ | `feast` + `rival` | 103 | 0,0 % | 99 % | 7,3 % | Có |

## Hai luật đổi ở vòng 4

Ở vòng 3 (seed 361–420), hai gate trượt. Chủ sản phẩm đồng ý đổi hai luật.

### Số màn thứ Hai theo lịch của tuần

Quán hai nhân viên ở `feast` + `rival` có hai cách lãi gần bằng nhau. Cách `high` còn chỗ, nên lãi tăng giảm theo số khách của tuần. Số cũ đọc một ngày trung bình, nên chỉ nhầm ở tuần mưa nhiều.

Lịch thời tiết và sự kiện đã rút xong từ sáng thứ Hai. Số, hình và mục tiêu nay đọc lịch đó. Hộp ba nút có câu "Số khách và lãi đã tính thời tiết, hội chợ và giá nhập của tuần này."

### Giá cao +50 % ở tuần `feast` + `rush`

Với giá +60 %, `high` là cách tốt nhất của 80 % số tuần ở cặp này. Bốn trên sáu quán luôn chọn `high`. Quán nhỏ không có lý do để chọn cách khác.

Giá cao ở cặp này nay là +50 % (`FEAST_RUSH_HIGH_PRICE_MULT`). Nút hiện +50 %. Hộp có câu "Hội có nhiều hàng quán, nên Giá cao tuần này chỉ +50% (tuần lĩnh thưởng khác: +60%)."

## Mục tiêu theo lịch của tuần

Mục tiêu cộng bảy ngày của lịch tuần. Mỗi ngày tính theo thời tiết, hội chợ và giá nguyên liệu của ngày đó. Vì vậy mục tiêu sáng thứ Hai đã gồm ngày mưa và ngày hội chợ.

Mục tiêu chỉ đổi khi cỡ quán hoặc số sao đổi. Bảng Việc có câu nói điều này. Báo cáo tuần không còn lý do `rain`, vì mục tiêu đã trừ phần mưa.

## Mục tiêu theo cỡ quán

Mô hình trừ tiền chiến dịch, vì đã cộng khách của chiến dịch. Trước đây mô hình bỏ qua khoản này. Quán nhỏ khi đó giữ được ít lãi hơn mô hình, và mục tiêu phải bù bằng mũ của cỡ quán.

- Tuần một chuyện: mọi quán có cùng tỉ lệ mục tiêu.
- Tuần hai chuyện: mũ 0,01 thay cho 0,05. Quán sáu nhân viên được 3 cúp ở 70 % số tuần, vòng 2 là 11 %.

Mức hơn của đọc số tới từ `stops`, `slow`, `two_staff` và `no_server`. Quán giỏi và quán sáu nhân viên gần như luôn có cách tốt nhất trùng với bảng.

## Tiêu chí

Cột "Kiểm" là seed 481–540, mỗi người chơi 60 ván.

| Tiêu chí | Giới hạn | Kiểm | Đạt |
| --- | --- | --- | --- |
| Tuần 3–6, giỏi, 3 cúp | 50–75 % | 63,7 % | Có |
| Tuần 3–6, giỏi, từ 2 cúp | ≥ 85 % | 100,0 % | Có |
| Tuần 3–6, bình thường, từ 1 cúp | ≥ 80 % | 100,0 % | Có |
| Tuần 8–12, giỏi, 3 cúp | 40–75 % | 69,3 % | Có |
| Tuần 8–12, giỏi, từ 2 cúp | ≥ 85 % | 100,0 % | Có |
| Tuần 8, 10, 12 (một chuyện), giỏi, 3 cúp | 35–80 % | 68,9 % | Có |
| Tuần 9, 11 (hai chuyện), giỏi, 3 cúp | 35–80 % | 70,0 % | Có |
| Tuần 7, giỏi, 3 cúp | ≤ 80 % | 70,0 % | Có |
| Tuần 3–12, giỏi, 3 cúp, từng nhóm trong 6 nhóm chuyện | 40–75 % | 59–73 % | Có |
| Tuần 7–12, bình thường, từ 1 cúp | ≥ 75 % | 100,0 % | Có |
| Tuần hai chuyện, bình thường, từ 1 cúp | ≥ 80 % | 100,0 % | Có |
| Tuần 3–6, cách bán hay nhất chiếm nhiều nhất | ≤ 60 % | 35,4 % | Có |
| Tuần 4–6, lãi thêm so với cách hay nhất tuần trước (trung vị) | ≥ 5 % | 37,2 % | Có |
| Hai chuyện, quán giỏi, một cách bán hay nhất | ≤ 60 % | 42,1 % | Có |
| Hai chuyện, 6 quán, một cách bán hay nhất | ≤ 60 % | 38,7 % | Có |
| Hai chuyện, 6 quán, theo từng cặp | ≤ 80 % | 73,0 %; 63,4 %; 59,8 % | Có |
| Hai chuyện, 6 quán, 3 cúp: đọc số so với thuộc bảng | ≥ +10 điểm | 74,4 % / 54,9 % | Có |
| Hai chuyện, quán giỏi, 3 cúp: đọc số so với thuộc bảng | không thấp hơn | 66,7 % / 61,3 % | Có |
| Hai chuyện, 3 cúp: giỏi so với ngừng nâng cấp | không thấp hơn | 66,7 % / 54,2 % | Có |
| Số màn thứ Hai so với chơi thật, 4 quán × 6 nhóm | trung vị ≤ 3 %; ≥ 90 % số tuần ≤ 7 % | 24/24 ô đạt | Có |
| Hình ba nút so với chơi thật, 4 quán × 6 nhóm | như trên | 24/24 ô đạt | Có |
| Trong mô hình: lãi của cách được chọn so với cách tốt nhất | ≥ 93 % | 100,0 % | Có |
| Tuần 3–6, 3 cúp: giỏi so với cách bán cố định tốt nhất | ≥ +15 điểm | 63,7 % / 23,3 % | Có |
| Số cúp trung bình: giỏi so với ngừng nâng cấp | không thấp hơn | 2,67 / 2,58 | Có |
| Dễ: giỏi 3 cúp, tuần 3–6 và 8–12; bình thường từ 1 cúp | ≥ Thường; ≥ 90 % | 100 %; 100 %; 100 % | Có |
| Khó: giỏi 3 cúp, tuần 3–6; tuần 8–12 | < Thường | 47 %; 49 % | Có |
| Giỏi, 3 cúp, tuần 3–12: Dễ ≥ Thường ≥ Khó | đúng thứ tự | 100 %; 67 %; 48 % | Có |
| Khó không dễ hơn Thường ở từng nhóm chuyện | trong sai số đo | 6/6 nhóm đạt | Có |
| Khó, bình thường, tuần 3–6, không cúp | < 22 % | 0,4 % | Có |
| Bốn mẹo hạ mục tiêu, tuần 3–6, 8–12 và 3–12 | ≤ +5 điểm | cao nhất +0,3 | Có |
| Khách gặp món hết hàng, trung bình từng nhóm chuyện | ≤ 5 % | cao nhất 0,23 % | Có |
| Quán phá sản | không có | 0 | Có |

## Kết quả theo từng chuyện

Tỉ lệ tuần được 3 cúp của người chơi giỏi, tuần 3–12. Sau dấu ± là sai số chuẩn, tính bằng điểm phần trăm.

| Chuyện | Số tuần | Dễ | Thường | Khó | Khó − Thường | Cho phép tới | Đạt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `feast` | 112 | 100 % | 73 % ±4,2 | 54 % ±4,7 | −19,6 | +10,3 | Có |
| `rival` | 97 | 100 % | 72 % ±4,6 | 54 % ±5,1 | −18,6 | +11,2 | Có |
| `rush` | 151 | 100 % | 60 % ±4,0 | 47 % ±4,1 | −13,2 | +9,3 | Có |
| `feast` + `rival` | 103 | 100 % | 72 % ±4,4 | 53 % ±4,9 | −18,4 | +10,9 | Có |
| `feast` + `rush` | 93 | 100 % | 65 % ±5,0 | 45 % ±5,2 | −19,4 | +11,7 | Có |
| `rival` + `rush` | 44 | 100 % | 59 % ±7,4 | 18 % ±5,8 | −40,9 | +15,4 | Có |

## Tuần hai chuyện

Tỉ lệ 3 cúp ở tuần hai chuyện.

| Quán | Đọc số | Thuộc bảng | Chênh (điểm) |
| --- | --- | --- | --- |
| Giỏi | 67 % | 61 % | +5,4 |
| Ngừng nâng cấp | 54 % | 27 % | +27,1 |
| Chậm (`slow`) | 61 % | 32 % | +29,6 |
| Hai nhân viên | 93 % | 78 % | +15,0 |
| Sáu nhân viên | 79 % | 68 % | +11,2 |
| Không phục vụ | 93 % | 63 % | +29,2 |
| **Gộp 6 quán** | 74 % | 55 % | +19,6 |

Cách tốt nhất theo mô hình, số tuần `soft` / `high` / `hands`:

| Cặp | Quán giỏi | 6 quán |
| --- | --- | --- |
| `feast` + `rival` | 94 / 8 / 1 | 451 / 163 / 4 |
| `feast` + `rush` | 0 / 84 / 9 | 0 / 354 / 204 |
| `rival` + `rush` | 7 / 0 / 37 | 106 / 0 / 158 |

## Ba mức khó

Tỉ lệ tuần, luật bật, seed 481–540.

| Mức | Người chơi | Tuần 3–6: 3 cúp / từ 2 / từ 1 | Tuần 8–12: 3 cúp / từ 2 / từ 1 | Cúp trung bình | Tiền cuối tuần 12 (triệu) |
| --- | --- | --- | --- | --- | --- |
| Dễ | Giỏi | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.327 |
| Dễ | Bình thường | 0 % / 9 % / 100 % | 0 % / 20 % / 100 % | 1,16 | 380 |
| Thường | Giỏi | 64 % / 100 % / 100 % | 69 % / 100 % / 100 % | 2,67 | 3.670 |
| Thường | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 312 |
| Khó | Giỏi | 47 % / 100 % / 100 % | 49 % / 100 % / 100 % | 2,48 | 2.851 |
| Khó | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 229 |

Ván tắt luật (`streetStories = false`) chạy như trước #268. `tests/integration/street-stories.test.ts` so tiền, khách và mục tiêu của 5 tuần ở ba mức khó với số ghi từ v0.62.0.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm, seed 481–540. Giới hạn là +5.

| Mẹo | Tuần 3–6 | Tuần 8–12 | Tuần 3–12 |
| --- | --- | --- | --- |
| Cho nhân viên nghỉ rồi gọi lại | +0,0 | +0,3 | +0,2 |
| Sa thải rồi thuê lại | −15,0 | −12,0 | −14,2 |
| Để dành tiền tới thứ Hai | −0,8 | −1,7 | −1,2 |
| Để dành tiền tới thứ Ba | −1,2 | −1,3 | −1,8 |

Trong giờ mở cửa, mục tiêu của ngày giữ lần đo có doanh thu lớn nhất. Trước giờ mở cửa, mục tiêu theo quán lúc đó. Vì vậy thuê người rồi cho nghỉ trước giờ mở cửa thì mục tiêu không đổi.

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 481–540.

| Chuyện | Trung bình | Tuần cao nhất |
| --- | --- | --- |
| `feast` | 0,04 % | 1,2 % |
| `rival` | 0,02 % | 0,2 % |
| `rush` | 0,02 % | 0,8 % |
| `feast` + `rival` | 0,23 % | 1,3 % |
| `feast` + `rush` | 0,16 % | 1,2 % |
| `rival` + `rush` | 0,16 % | 1,2 % |

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Số khách phục vụ được | min mềm của cả ngày | Cộng theo từng giờ, tối đa 4 khách chờ sang giờ sau | Giờ cao điểm mất khách dù cả ngày vừa sức. |
| Hệ số khách trong mục tiêu | 1,2 | 0,994, nhân thời tiết và hội chợ của từng ngày | Lịch của tuần đã rút xong từ sáng thứ Hai. |
| Giá nguyên liệu | Giá gốc | Giá của từng ngày trong lịch | Ngày nhà cung cấp tăng giá lãi ít hơn. |
| Giá cao, tuần `feast` + `rush` | +60 % | +50 % | Với +60 %, quán nhỏ cũng chọn `high`. |
| Tiền chiến dịch | Không trừ | Trừ 400.000đ một ngày | Mô hình đã cộng khách của chiến dịch. |
| Sức làm: phần của `serviceCapacity` | 0,97 | 1,115 | Khớp với ván chơi thật của sáu quán. |
| Sức làm: khách mỗi người phục vụ | 475, giới hạn cả quán | 300, phần còn lại người chơi và người pha chế mang | Quán không có người phục vụ vẫn bán được. |
| Sức làm: khách mỗi ghế | Không có | 34 | Quán ít bàn hết chỗ trước. |
| Sức làm của cách `hands` | ×1,42 | ×1,195; ×1,15 khi không có người phục vụ | Đi lại, uống và dọn bàn không nhanh hơn. |
| Khách chịu giá thường, tuần `rival` | 35 % | 44 % | Người bình thường ở mức Khó mất cúp gần như mọi tuần `rival`. |
| Khách chịu giá thường, cặp có `rival` | 26 % | 34 % | Với 32 %, `soft` và `hands` lãi gần bằng nhau ở `rival` + `rush`. |
| Khách không để ý giá, cặp có `feast` | 20 % | 18 % | Với 20 %, quán lớn chọn `high` ở cả hai cặp có `feast`. |
| Tỉ lệ mục tiêu | 1,20–1,36 theo tuần | 1,106–1,131 theo chuyện | Mô hình gần lãi thật, nên sáu tỉ lệ gần bằng nhau. |
| Mũ của cỡ quán | −0,08 | 0 một chuyện; 0,01 hai chuyện | Mô hình đã trừ tiền chiến dịch. |
| Mức Khó | 0,99 | 1,02 | Để từng nhóm ở mức Khó không dễ hơn mức Thường. |

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Thử thách tuần và người không chọn cách bán

**Thử thách tuần (E-16).** Mốc của `sell_item` tăng từ 300 lên 330 ly. Trước đó người chơi đều hoàn thành mẫu này ở 17 trên 19 tuần. Bảng ghi tỉ lệ hoàn thành, tuần 5–20, seed 1 và 42. Trần của người chơi đều là 70 %.

| Người chơi | Tắt chuyện của phố | Bật chuyện của phố |
| --- | --- | --- |
| Chơi đều (`b_steady`) | 63 % (20/32) | 69 % (22/32) |
| Tiêu tiền (`c_spend`) | 84 % (27/32) | 78 % (25/32) |

Mốc 330 cũng là mức sàn của tuần 21–40. `npm run sim:long -- challenges-normal` và `challenges-easy` vẫn đạt.

**Ván dài (`p23-long-run`).** Các phép so cũ trượt khi bật luật, vì chúng tả mục tiêu tăng theo số tuần. Mục tiêu mới tăng theo cỡ quán. Vì vậy người mua nhiều nâng cấp không còn được nhiều cúp hơn chỉ nhờ mua.

Test nay có hai khối. Khối cũ chơi với luật tắt. Khối mới chơi với luật bật và kiểm người không chọn cách bán:

- Quán không phá sản và tiền không âm.
- Mỗi tuần có lãi và được ít nhất một cúp.
- Người đọc số được nhiều cúp và nhiều tiền hơn người không chọn.

## Giới hạn đã biết

- Quán không có người phục vụ nay được 3 cúp ở phần lớn số tuần `rush`; vòng 3 là 2 %. Đó là lỗi của mục tiêu, không phải thiết kế: mục tiêu đòi số khách mà quán không phục vụ kịp.
- Quán hai nhân viên và quán không có người phục vụ được 3 cúp dễ hơn quán giỏi. Chưa có gate cho mức trên của hai quán này.
- Quán ngừng nâng cấp ít khi được 3 cúp ở `rival` + `rush`.
- Người chơi bình thường ở mức Thường luôn được đúng một cúp.
- Bot luôn chạy chiến dịch, trừ người chơi bình thường. Chưa đo số màn thứ Hai với quán không quảng cáo.
- Khách đoàn, máy hỏng và các sự kiện chọn khác không nằm trong số màn thứ Hai.
- Giá riêng từng món không nằm trong mục tiêu. Tuần sau tuần 12 chưa đo với luật bật.
- Người chơi trong báo cáo là bot. Chưa có người thật nào chơi thử luật này.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Để đổi seed, đặt `STREET_SEEDS`:

```sh
STREET_SEEDS=481-540 VITEST_MAX_WORKERS=2 npm run sim:long -- street
```

- 60 seed với 2 worker mất khoảng 70 phút.
- Mỗi ván ghi vào `~/.cache/coffee-street-games/`. Biến `STREET_GAMES` đổi thư mục này. Lượt bị dừng giữa chừng chạy tiếp từ ván còn thiếu.
- Tên thư mục là mã băm của `src/sim` và bot. Sửa một con số thì mọi ván được chơi lại.

> **Lưu ý:** CI không chạy `sim:long`. Nếu bạn sửa `src/sim/data/street.ts` hoặc mô hình trong `src/sim/streetWeek.ts`, chạy lệnh trên trước khi mở PR.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
