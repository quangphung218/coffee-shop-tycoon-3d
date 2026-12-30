# Chuyện của phố và cách bán của tuần (#268)

Trang này ghi số đo của luật "chuyện của phố" và lý do chọn các con số. Trang dành cho người chỉnh cân bằng và người làm giao diện của luật này. Luật và hàm đọc nằm ở [architecture.md](../architecture.md#chuyện-của-phố-268).

Công tắc `STREET_STORIES` đang **tắt**. Khi tắt, mọi ván chạy đúng như trước.

## Kết quả

Trên seed 361–420, **hai gate trượt**, nên công tắc vẫn tắt. Một gate trượt từ vòng 2. Một gate trước đây đạt nay vượt giới hạn 0,04 điểm. Gate đọc số so với thuộc bảng nay đạt.

| Gate | Cần | Vòng 2, seed 301–360 | Vòng 3, seed 361–420 | Sai số chuẩn | Đạt |
| --- | --- | --- | --- | --- | --- |
| Số màn thứ Hai so với chơi thật: quán hai nhân viên, `feast` + `rival` | ≥ 90 % số tuần mất ≤ 7 % | 85 % (81/95 tuần) | 87 % (76/87 tuần) | 4,1 điểm | **Không** |
| Tuần hai chuyện, 6 quán: đọc số so với thuộc bảng, tỉ lệ 3 cúp | ≥ +10 điểm | +9,4 điểm | +13,3 điểm | 1,1 điểm | Có |
| Tuần hai chuyện, 6 quán: một cách bán hay nhất ở `feast` + `rush` | ≤ 80 % số tuần | 74 % | 80,04 % (365/456 tuần) | 1,1 điểm | **Không** |

Không số nào được sửa sau lượt đo này. Nguyên nhân nằm ở [Vì sao gate quán hai nhân viên trượt](#vì-sao-gate-quán-hai-nhân-viên-trượt) và [Vì sao `feast` + `rush` quá nghiêng về một cách](#vì-sao-feast--rush-quá-nghiêng-về-một-cách).

- Số màn thứ Hai chỉ đúng ở 23 trên 24 ô (4 quán × 6 nhóm chuyện).
- Hình ba nút dẫn tới cách đúng ở 23 trên 24 ô. Hình nay cũng là gate, và trượt ở cùng ô đó.
- Người giỏi được 3 cúp ở 57–73 % số tuần của từng nhóm. Giới hạn là 40–75 %.

Người chơi trong bảng là bot (`tests/longsim/street.ts`). Chưa có người thật nào chơi thử luật này.

## Cách đo

1. Chỉnh số trên seed 101–185. Mỗi quán có 25–85 ván, mỗi tuần chơi lại với cả ba cách bán.
2. Chốt số trong commit `b317730`. Lúc đó hai gate vượt ngưỡng 2,9 và khoảng 3,5 sai số chuẩn.
3. Chạy seed 361–420 đúng một lần bằng lệnh ở [Chạy lại phép đo](#chạy-lại-phép-đo). Không sửa số nào sau lượt đó.

Lượt đo dừng vài lần để máy chạy bộ test. Ván đã chơi nằm trong bộ lưu, nên không ván nào chơi lại.

Sai số chuẩn trong bảng Kết quả tính bằng bootstrap theo seed, vì các tuần của một ván không độc lập. Seed 101–360 đã dùng ở các vòng trước, nên không dùng để kiểm.

Trên seed chỉnh, một ô nằm sát ngưỡng dưới một sai số chuẩn: quán ngừng nâng cấp ở `feast` + `rush` (93 %, 29 tuần).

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
| Giỏi | `feast` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `rival` | 112 | 0,0 % | 100 % | 1,6 % | Có |
| Giỏi | `rush` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Giỏi | `feast` + `rival` | 87 | 0,0 % | 99 % | 8,8 % | Có |
| Giỏi | `feast` + `rush` | 76 | 0,0 % | 100 % | 3,2 % | Có |
| Giỏi | `rival` + `rush` | 77 | 0,0 % | 100 % | 6,8 % | Có |
| Ngừng nâng cấp | `feast` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rival` | 112 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `rush` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rival` | 87 | 0,0 % | 100 % | 0,0 % | Có |
| Ngừng nâng cấp | `feast` + `rush` | 76 | 0,0 % | 93 % | 13,2 % | Có |
| Ngừng nâng cấp | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `rival` | 112 | 0,0 % | 99 % | 7,3 % | Có |
| Hai nhân viên | `rush` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `feast` + `rival` | 87 | 0,0 % | 87 % | 23,1 % | **Không** |
| Hai nhân viên | `feast` + `rush` | 76 | 0,0 % | 100 % | 0,0 % | Có |
| Hai nhân viên | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` | 112 | 0,0 % | 100 % | 4,9 % | Có |
| Không phục vụ | `rush` | 124 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `feast` + `rival` | 87 | 0,0 % | 100 % | 4,9 % | Có |
| Không phục vụ | `feast` + `rush` | 76 | 0,0 % | 100 % | 0,0 % | Có |
| Không phục vụ | `rival` + `rush` | 77 | 0,0 % | 100 % | 0,0 % | Có |

### Vì sao số cũ chỉ sai

Gate cũ so hai hàm đọc cùng một mô hình, nên không thấy mô hình sai. Mô hình cũ sai ở bốn chỗ:

- **Giờ cao điểm.** Mô hình cũ coi khách tới đều cả ngày. Giờ cao điểm có gấp 2,5 lần khách, nên quán vừa đủ sức vẫn mất khách ở giờ đó.
- **Người phục vụ.** Mô hình cũ lấy người phục vụ làm giới hạn của cả quán. Khi chơi thật, người chơi và người pha chế cũng mang đồ uống.
- **Chỗ ngồi.** Mô hình cũ không tính số ghế. Quán ít bàn hết chỗ trước khi hết sức làm.
- **Giá nguyên liệu và thời tiết.** Mô hình cũ tính một ngày nắng, giá gốc. Trung bình các ngày có giá nguyên liệu cao hơn 8,5 %, và ngày mưa hay hội chợ đổi số khách từ ×0,75 tới ×1,54.

Gate cũ vẫn giữ và luôn đạt. Trong mô hình mới, số khách trong quán nhân `profitPerGuest` luôn xếp ba cách theo đúng thứ tự lãi.

### Đã sửa gì trong mô hình ở vòng 3

Ở vòng 2, hai sai lệch nhỏ của mô hình cùng đẩy số về phía `high`:

- **Quán còn chỗ:** mô hình nhân số khách với 1,016, nhưng quán thật phục vụ 0,98–0,995 lần. Cách `high` ít khách, nên được tính dư khoảng 2 %.
- **Quán kín khách:** quán hai nhân viên phục vụ hơn mô hình 2–3 %. Cách `soft` kín khách, nên bị tính thiếu.

Cách sửa, chung cho mọi quán:

- `GOAL_DEMAND_MULT` từ 1,016 xuống 0,994.
- `HOUR_CARRY_GUESTS`: tối đa 4 khách chưa kịp phục vụ chờ sang giờ sau.
- Khớp lại sức làm: `CAPACITY_PER_SERVER`, `CAPACITY_PER_SEAT`, `SOFT_MIN_POWER`, `HOUR_MIN_POWER`, `HANDS_CAPACITY_MULT`.

### Đọc theo hình

Hình làm tròn số khách tới một phần 13 sức làm lớn nhất. Chiều cao chồng xu bù phần làm tròn đó, nên diện tích xu bằng tiền của cách bán, sai số khoảng 1 %. Bot `drawnWay` đọc đúng hình đó. Bảng ghi các ô dưới 99,5 %; các ô còn lại đạt 100 %.

| Quán | Chuyện | Số tuần | Mất, trung vị | Tuần mất ≤ 7 % | Mất nhiều nhất | Đạt |
| --- | --- | --- | --- | --- | --- | --- |
| Giỏi | `feast` + `rival` | 87 | 0,0 % | 99 % | 8,8 % | Có |
| Ngừng nâng cấp | `feast` + `rush` | 76 | 0,0 % | 95 % | 13,2 % | Có |
| Hai nhân viên | `rival` | 112 | 0,0 % | 99 % | 7,3 % | Có |
| Hai nhân viên | `feast` + `rival` | 87 | 0,0 % | 87 % | 23,1 % | **Không** |

## Vì sao gate quán hai nhân viên trượt

Nguyên nhân gốc là **thời tiết của tuần**, không còn là mô hình quán:

1. Quán hai nhân viên ở `feast` + `rival` có hai cách lãi gần bằng nhau. Ở 77 % số tuần, số màn thứ Hai cho `high` và `soft` chênh nhau dưới 7 %.
2. Cách `high` còn chỗ, nên lãi tăng giảm theo số khách của tuần. Cách `soft` kín khách, nên lãi gần như không đổi.
3. Số màn thứ Hai tính theo ngày trung bình (`MEAN_DAY`). Khi tuần mưa nhiều, `high` kém đi và số chỉ nhầm.

Bằng chứng từ 112 tuần trên seed chỉnh:

| Phép thử | Số tuần chỉ đúng |
| --- | --- |
| Mô hình đọc ngày trung bình, như trong game | 107/112 |
| Riêng tuần đông khách bằng hoặc hơn mức thường | 95/95 |
| Riêng tuần vắng hơn mức thường | 12/17 |
| Cùng mô hình, đọc thời tiết và sự kiện thật của tuần | 112/112 |

Phép thử cuối làm trên cả sáu quán và sáu nhóm chuyện: 2.624 trên 2.625 tuần chỉ đúng.

**Gate này có đạt chắc được không nếu giữ thiết kế hiện tại?** Không. Gộp seed chỉnh và seed kiểm (199 tuần), tỉ lệ là 92 %, sai số chuẩn 2,2 điểm. Một lượt 60 seed dao động khoảng ±4 điểm, nên lượt nào cũng có thể trượt. Dời riêng điểm đổi giữa `high` và `soft` cũng chỉ đưa tỉ lệ lên khoảng 95 %, và là hệ số riêng cho một ô.

Hướng sửa cần chủ sản phẩm quyết: cho số màn thứ Hai đọc lịch thật của tuần (`state.week.plan`). Lịch này đã rút xong từ sáng thứ Hai. Khi đó số và hình phản ánh thời tiết sắp tới, nên màn này cũng phải nói cho người chơi biết. Sửa xong phải đo trên seed mới; seed 101–420 đã dùng.

## Vì sao `feast` + `rush` quá nghiêng về một cách

Bốn trên sáu quán luôn có `high` là cách tốt nhất ở cặp này. Bốn quán đó đã chiếm 67 % số tuần, nên chỉ `slow` và `stops` giữ tỉ lệ dưới 80 %.

Mô hình mới chuyển thêm tuần của hai quán này sang `high`: `slow` 52 trên 76 tuần, `stops` 9 trên 76 tuần. Trên seed chỉnh, tỉ lệ là 77 %, vòng 2 là 74 %. Tiêu chí này không được chấm trước khi chốt số.

Hai gate kéo theo hai hướng khác nhau. Mô hình sát ván thật hơn thì cặp này nghiêng về `high` hơn. Muốn kéo lại phải đổi luật khách của cặp, ví dụ `FEAST_HIGH_PRICE_MULT` hoặc `FEAST_PAIR_CAREFREE`, không phải mô hình.

## Mục tiêu theo thời tiết của ngày

Mục tiêu của ngày đã qua và của hôm nay tính theo thời tiết, hội chợ và giá nguyên liệu thật của ngày đó. Các ngày còn lại tính theo ngày trung bình (`MEAN_DAY`). Số ở màn thứ Hai không đổi theo ngày.

Lý do: trước đây tuần mưa và tuần nhiều hội chợ có cùng mục tiêu, nên thời tiết quyết định cúp thứ ba. Mục tiêu mới giảm sau ngày mưa và tăng sau ngày hội chợ.

Bảng Việc có một câu nói mục tiêu đổi theo ngày. Báo cáo tuần không còn lý do `rain`, vì mục tiêu đã trừ phần mưa.

## Mục tiêu theo cỡ quán

Mô hình trừ tiền chiến dịch, vì đã cộng khách của chiến dịch. Trước đây mô hình bỏ qua khoản này. Quán nhỏ khi đó giữ được ít lãi hơn mô hình, và mục tiêu phải bù bằng mũ của cỡ quán.

- Tuần một chuyện: mọi quán có cùng tỉ lệ mục tiêu.
- Tuần hai chuyện: mũ 0,01 thay cho 0,05. Quán sáu nhân viên được 3 cúp ở 70 % số tuần, vòng 2 là 11 %.

Mức hơn của đọc số tới từ `stops`, `slow`, `two_staff` và `no_server`. Quán giỏi và quán sáu nhân viên gần như luôn có cách tốt nhất trùng với bảng.

## Tiêu chí

Cột "Kiểm" là seed 361–420, mỗi người chơi 60 ván.

| Tiêu chí | Giới hạn | Kiểm | Đạt |
| --- | --- | --- | --- |
| Tuần 3–6, giỏi, 3 cúp | 50–75 % | 63 % | Có |
| Tuần 3–6, giỏi, từ 2 cúp | ≥ 85 % | 100 % | Có |
| Tuần 3–6, bình thường, từ 1 cúp | ≥ 80 % | 100 % | Có |
| Tuần 8–12, giỏi, 3 cúp | 40–75 % | 65 % | Có |
| Tuần 8–12, giỏi, từ 2 cúp | ≥ 85 % | 100 % | Có |
| Tuần 8, 10, 12 (một chuyện), giỏi, 3 cúp | 35–80 % | 65 % | Có |
| Tuần 9, 11 (hai chuyện), giỏi, 3 cúp | 35–80 % | 64 % | Có |
| Tuần 7, giỏi, 3 cúp | ≤ 80 % | 62 % | Có |
| Tuần 3–12, giỏi, 3 cúp, từng nhóm trong 6 nhóm chuyện | 40–75 % | 57–73 % | Có |
| Tuần 7–12, bình thường, từ 1 cúp | ≥ 75 % | 100 % | Có |
| Tuần hai chuyện, bình thường, từ 1 cúp | ≥ 80 % | 100 % | Có |
| Tuần 3–6, cách bán hay nhất chiếm nhiều nhất | ≤ 60 % | 34 % | Có |
| Tuần 4–6, lãi thêm so với cách hay nhất tuần trước (trung vị) | ≥ 5 % | 38 % | Có |
| Hai chuyện, quán giỏi, một cách bán hay nhất | ≤ 60 % | 36 % | Có |
| Hai chuyện, 6 quán, một cách bán hay nhất | ≤ 60 % | 36 % | Có |
| Hai chuyện, 6 quán, theo từng cặp | ≤ 80 % | 68,6 %; 80,0 %; 66,0 % | **Không** |
| Hai chuyện, 6 quán, 3 cúp: đọc số so với thuộc bảng | ≥ +10 điểm | 65,3 % / 52,1 % | Có |
| Hai chuyện, quán giỏi, 3 cúp: đọc số so với thuộc bảng | không thấp hơn | 59,6 % / 59,6 % | Có |
| Hai chuyện, 3 cúp: giỏi so với ngừng nâng cấp | không thấp hơn | 59,6 % / 45,4 % | Có |
| Số màn thứ Hai so với chơi thật, 4 quán × 6 nhóm | trung vị ≤ 3 %; ≥ 90 % số tuần ≤ 7 % | 23/24 ô đạt | **Không** |
| Hình ba nút so với chơi thật, 4 quán × 6 nhóm | như trên | 23/24 ô đạt | **Không** |
| Trong mô hình: lãi của cách được chọn so với cách tốt nhất | ≥ 93 % | 100 % | Có |
| Tuần 3–6, 3 cúp: giỏi so với cách bán cố định tốt nhất | ≥ +15 điểm | 63 % / 25 % | Có |
| Số cúp trung bình: giỏi so với ngừng nâng cấp | không thấp hơn | 2,64 / 2,56 | Có |
| Dễ: giỏi 3 cúp, tuần 3–6 và 8–12; bình thường từ 1 cúp | ≥ Thường; ≥ 90 % | 100 %; 100 %; 100 % | Có |
| Khó: giỏi 3 cúp, tuần 3–6; tuần 8–12 | < Thường | 41 %; 44 % | Có |
| Giỏi, 3 cúp, tuần 3–12: Dễ ≥ Thường ≥ Khó | đúng thứ tự | 100 %; 64 %; 42 % | Có |
| Khó không dễ hơn Thường ở từng nhóm chuyện | trong sai số đo | 6/6 nhóm đạt | Có |
| Khó, bình thường, tuần 3–6, không cúp | < 22 % | 0,0 % | Có |
| Bốn mẹo hạ mục tiêu, tuần 3–6, 8–12 và 3–12 | ≤ +5 điểm | cao nhất +1,7 | Có |
| Khách gặp món hết hàng, trung bình từng nhóm chuyện | ≤ 5 % | cao nhất 0,21 % | Có |
| Quán phá sản | không có | 0 | Có |

## Kết quả theo từng chuyện

Tỉ lệ tuần được 3 cúp của người chơi giỏi, tuần 3–12. Sau dấu ± là sai số chuẩn, tính bằng điểm phần trăm.

| Chuyện | Số tuần | Dễ | Thường | Khó | Khó − Thường | Cho phép tới | Đạt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `feast` | 124 | 100 % | 73 % ±4,0 | 52 % ±4,5 | −20,2 | +9,9 | Có |
| `rival` | 112 | 100 % | 64 % ±4,5 | 49 % ±4,7 | −15,2 | +10,7 | Có |
| `rush` | 124 | 100 % | 62 % ±4,4 | 41 % ±4,4 | −21,0 | +10,2 | Có |
| `feast` + `rival` | 87 | 100 % | 57 % ±5,3 | 45 % ±5,3 | −12,6 | +12,3 | Có |
| `feast` + `rush` | 76 | 100 % | 58 % ±5,7 | 28 % ±5,1 | −30,3 | +12,5 | Có |
| `rival` + `rush` | 77 | 100 % | 64 % ±5,5 | 23 % ±4,8 | −40,3 | +12,0 | Có |

## Tuần hai chuyện

Tỉ lệ 3 cúp ở tuần hai chuyện.

| Quán | Đọc số | Thuộc bảng | Chênh (điểm) |
| --- | --- | --- | --- |
| Giỏi | 60 % | 60 % | +0,0 |
| Ngừng nâng cấp | 45 % | 25 % | +20,0 |
| Chậm (`slow`) | 58 % | 40 % | +17,9 |
| Hai nhân viên | 90 % | 77 % | +12,9 |
| Sáu nhân viên | 70 % | 70 % | -0,8 |
| Không phục vụ | 70 % | 40 % | +29,6 |
| **Gộp 6 quán** | 65 % | 52 % | +13,3 |

Cách tốt nhất theo mô hình, số tuần `soft` / `high` / `hands`:

| Cặp | Quán giỏi | 6 quán |
| --- | --- | --- |
| `feast` + `rival` | 87 / 0 / 0 | 358 / 158 / 6 |
| `feast` + `rush` | 0 / 76 / 0 | 0 / 365 / 91 |
| `rival` + `rush` | 0 / 0 / 77 | 157 / 0 / 305 |

## Ba mức khó

Tỉ lệ tuần, luật bật, seed 361–420.

| Mức | Người chơi | Tuần 3–6: 3 cúp / từ 2 / từ 1 | Tuần 8–12: 3 cúp / từ 2 / từ 1 | Cúp trung bình | Tiền cuối tuần 12 (triệu) |
| --- | --- | --- | --- | --- | --- |
| Dễ | Giỏi | 100 % / 100 % / 100 % | 100 % / 100 % / 100 % | 3,00 | 4.381 |
| Dễ | Bình thường | 0 % / 8 % / 100 % | 0 % / 20 % / 100 % | 1,17 | 375 |
| Thường | Giỏi | 63 % / 100 % / 100 % | 65 % / 100 % / 100 % | 2,64 | 3.666 |
| Thường | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 309 |
| Khó | Giỏi | 41 % / 100 % / 100 % | 44 % / 100 % / 100 % | 2,42 | 2.798 |
| Khó | Bình thường | 0 % / 0 % / 100 % | 0 % / 0 % / 100 % | 1,00 | 225 |

Ván tắt luật (`streetStories = false`) chạy như trước #268. `tests/integration/street-stories.test.ts` so tiền, khách và mục tiêu của 5 tuần ở ba mức khó với số ghi từ v0.62.0.

## Bốn mẹo hạ mục tiêu

Số trong bảng là chênh lệch tỉ lệ 3 cúp so với người chơi giỏi, tính bằng điểm phần trăm, seed 361–420. Giới hạn là +5.

| Mẹo | Tuần 3–6 | Tuần 8–12 | Tuần 3–12 |
| --- | --- | --- | --- |
| Cho nhân viên nghỉ rồi gọi lại | −0,4 | +0,7 | +0,2 |
| Sa thải rồi thuê lại | −11,2 | −6,3 | −8,5 |
| Để dành tiền tới thứ Hai | −1,7 | +1,7 | +0,2 |
| Để dành tiền tới thứ Ba | +0,8 | +1,3 | +0,7 |

Trong giờ mở cửa, mục tiêu của ngày giữ lần đo có doanh thu lớn nhất. Trước giờ mở cửa, mục tiêu theo quán lúc đó. Vì vậy thuê người rồi cho nghỉ trước giờ mở cửa thì mục tiêu không đổi.

## Khách gặp món hết hàng

"Nhập gợi ý" tính theo khách của ngày: chuyện, cách bán, thời tiết và sự kiện. Bảng ghi tỉ lệ khách gặp món hết hàng của người chơi giỏi, seed 361–420.

| Chuyện | Trung bình | Tuần cao nhất |
| --- | --- | --- |
| `feast` | 0,03 % | 0,6 % |
| `rival` | 0,04 % | 1,2 % |
| `rush` | 0,02 % | 1,0 % |
| `feast` + `rival` | 0,21 % | 1,5 % |
| `feast` + `rush` | 0,14 % | 1,4 % |
| `rival` + `rush` | 0,15 % | 1,1 % |

## Khác với issue

| Con số | Issue | Trong code | Lý do |
| --- | --- | --- | --- |
| Số khách phục vụ được | min mềm của cả ngày | Cộng theo từng giờ, tối đa 4 khách chờ sang giờ sau | Giờ cao điểm mất khách dù cả ngày vừa sức. |
| Hệ số khách trong mục tiêu | 1,2 | 0,994, nhân các loại ngày trong `MEAN_DAY` | Trung bình của thời tiết và hội chợ là 1,08. Quán kín khách không lời thêm từ ngày đông. |
| Giá nguyên liệu | Giá gốc | ×1,085 | Một phần ba số ngày có nhà cung cấp tăng giá. |
| Tiền chiến dịch | Không trừ | Trừ 400.000đ một ngày | Mô hình đã cộng khách của chiến dịch. |
| Sức làm: phần của `serviceCapacity` | 0,97 | 1,115 | Khớp với ván chơi thật của sáu quán. |
| Sức làm: khách mỗi người phục vụ | 475, giới hạn cả quán | 300, phần còn lại người chơi và người pha chế mang | Quán không có người phục vụ vẫn bán được. |
| Sức làm: khách mỗi ghế | Không có | 34 | Quán ít bàn hết chỗ trước. |
| Sức làm của cách `hands` | ×1,42 | ×1,195 | Đi lại, uống và dọn bàn không nhanh hơn. |
| Khách chịu giá thường, tuần `rival` | 35 % | 44 % | Người bình thường ở mức Khó mất cúp gần như mọi tuần `rival`. |
| Khách chịu giá thường, cặp có `rival` | 26 % | 34 % | Với 32 %, `soft` và `hands` lãi gần bằng nhau ở `rival` + `rush`. |
| Khách không để ý giá, cặp có `feast` | 20 % | 18 % | Với 20 %, quán lớn chọn `high` ở cả hai cặp có `feast`. |
| Tỉ lệ mục tiêu | 1,20–1,36 theo tuần | 1,108–1,132 theo chuyện | Mô hình gần lãi thật, nên sáu tỉ lệ gần bằng nhau. |
| Mũ của cỡ quán | −0,08 | 0 một chuyện; 0,01 hai chuyện | Mô hình đã trừ tiền chiến dịch. |
| Mức Khó | 0,99 | 1,02 | Để từng nhóm ở mức Khó không dễ hơn mức Thường. |

Hai luật không có trong issue:

- Mục tiêu lãi thấp nhất là 10 % mục tiêu doanh thu. Nếu thiếu sàn này, quán đang lỗ có mục tiêu lãi âm.
- Nếu sáng thứ Hai đã nhận khách đoàn mà chưa chọn cách bán, người chơi chọn được vào sáng hôm sau.

## Giới hạn đã biết

- Quán không có người phục vụ được 3 cúp ở 2 % số tuần `rush` và 10 % số tuần `rival` + `rush`. Mô hình tính dư khoảng 4 % sức làm của cách `hands` ở quán này. Số vẫn chỉ đúng cách bán.
- Với quán giỏi, mỗi cặp chuyện chỉ có một cách tốt nhất ở mọi tuần. Vì vậy quán giỏi đọc số hay thuộc bảng đều ra cùng kết quả (60 %).
- Quán hai nhân viên được 3 cúp ở 90 % số tuần hai chuyện, quán ngừng nâng cấp được 45 %.
- Người chơi bình thường ở mức Thường luôn được đúng một cúp.
- Hai gate chưa đạt. Xem mục [Kết quả](#kết-quả).
- Thử thách tuần (E-16) chưa đo lại với luật này. Khi bật luật, bot chơi đều hoàn thành 72 % thử thách; trần của E-16 là 70 %.
- Bot luôn chạy chiến dịch, trừ người chơi bình thường. Chưa đo số màn thứ Hai với quán không quảng cáo.
- Giá riêng từng món không nằm trong mục tiêu. Tuần sau tuần 12 chưa đo.

## Chạy lại phép đo

Chạy `npm run sim:long -- street`. Lệnh chơi seed 101–130 và kiểm mọi tiêu chí. Để đổi seed, đặt `STREET_SEEDS`:

```sh
STREET_SEEDS=361-420 VITEST_MAX_WORKERS=2 npm run sim:long -- street
```

- 60 seed với 2 worker mất khoảng 70 phút.
- Mỗi ván ghi vào `node_modules/.cache/street-games/`. Lượt bị dừng giữa chừng chạy tiếp từ ván còn thiếu.
- Tên thư mục là mã băm của `src/sim` và bot. Sửa một con số thì mọi ván được chơi lại.

> **Lưu ý:** CI không chạy `sim:long`. Nếu bạn sửa `src/sim/data/street.ts` hoặc mô hình trong `src/sim/streetWeek.ts`, chạy lệnh trên trước khi mở PR.

`npm run check` chỉ chạy một mẫu nhỏ (`tests/integration/street-stories.test.ts`).
