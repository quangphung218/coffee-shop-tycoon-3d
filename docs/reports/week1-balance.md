# Cân tuần 1: thuê hết đội và chạy mọi chiến dịch

Trước bản này, bot `f_bad` của `tests/integration/p22-strategies.test.ts` thắng mọi cách chơi khác nếu thuê người trước khi nhập kho. Bot này thuê hết ứng viên làm Pha chế, chạy mọi chiến dịch mỗi ngày, bán giá Thấp và mua hết dụng cụ. Bản này sửa luật chiến dịch, luật Pha chế và mục tiêu tuần 1.

## Luật mới

| Chỗ sửa | Trước | Sau |
| --- | --- | --- |
| Nhiều chiến dịch cùng chạy | Nhân các hệ số với nhau | Chỉ tính chiến dịch mạnh nhất |
| Phát tờ rơi / Giờ vàng / Mạng xã hội / Người nổi tiếng | +20 / 30 / 40 / 80% khách | +20 / 25 / 30 / 40% khách |
| Tốc độ các Pha chế trong quán | Ai cũng 100% | Nhanh nhất 100%, thứ hai 50%, từ thứ ba 25% |
| Mục tiêu tuần 1 Dễ (doanh thu / lợi nhuận) | 35 / 20,7 triệu | 36 / 26 triệu, sau đó là [36 / 28 triệu](steady-30.md#tuần-1-ở-dễ) |
| Mục tiêu tuần 1 Thường | 32 / 16 triệu | 36 / 21 triệu |
| Mục tiêu tuần 1 Khó | 33 / 11,6 triệu | 36 / 12,5 triệu |

Giá Thấp, dụng cụ và mục tiêu từ tuần 2 không đổi. Tuần đang chơi giữ mục tiêu đã lưu. Gợi ý nhập kho dùng cùng công thức với số khách và tốc độ thật.

## Bot `f_bad`

Trung bình 6 seed, tắt món mới, đơn vị triệu đồng.

| Độ khó, thứ tự | Lợi nhuận trước | Lợi nhuận sau | Bot a–e tốt nhất | 3 cúp trước | 3 cúp sau |
| --- | --- | --- | --- | --- | --- |
| Dễ, nhập trước | −2,1 | 2,8 | 18,7 | 0/6 | 0/6 |
| Dễ, thuê trước | 30,5 | 14,4 | 21,0 | 6/6 | 1/6 |
| Thường, nhập trước | −3,4 | −2,2 | 14,2 | 0/6 | 0/6 |
| Thường, thuê trước | 21,9 | 5,4 | 15,5 | 6/6 | 0/6 |
| Khó, nhập trước | −3,5 | −3,7 | 8,1 | 0/6 | 0/6 |
| Khó, thuê trước | 3,5 | 2,8 | 9,1 | 2/6 | 0/6 |

Doanh thu của `f_bad` khi thuê trước, tắt món mới, đơn vị triệu đồng:

| Độ khó | `f_bad` | Bot a–e tốt nhất |
| --- | --- | --- |
| Dễ | 54,0 | 38,9 |
| Thường | 43,5 | 33,7 |
| Khó | 30,6 | 27,2 |

Doanh thu cao mà lợi nhuận thấp vì `f_bad` trả khoảng 16 triệu mỗi tuần cho chiến dịch và dụng cụ. Bot này cũng trả lương cả đội và bán giá Thấp. Khi nhập trước, doanh thu của `f_bad` thấp hơn bot tốt nhất ở cả ba mức.

Khi bật món mới, `f_bad` được 3 cúp ở 5/6 ván Dễ nếu thuê trước. Con số này trước là 4/6. Các ô khác đều 0/6. Bot b–e được 40/40 ở cùng ô Dễ đó.

## Bot chơi hợp lý

Mỗi ô ghi hai thứ tự: nhập trước / thuê trước.

| Số ván 3 cúp | Dễ | Thường | Khó |
| --- | --- | --- | --- |
| a–e, tắt món mới, trên 30, trước | 21 / 24 | 12 / 22 | 0 / 4 |
| a–e, tắt món mới, trên 30, sau | 3 / 13 | 0 / 2 | 0 / 1 |
| a–e, bật món mới, trên 30, trước | 24 / 24 | 24 / 24 | 9 / 17 |
| a–e, bật món mới, trên 30, sau | 18 / 24 | 9 / 14 | 5 / 12 |
| b–e, bật món mới, 10 seed, trước | 100 / 100% | 100 / 100% | 52,5 / 82,5% |
| b–e, bật món mới, 10 seed, sau | 85 / 100% | 55 / 72,5% | 37,5 / 65% |

Mục tiêu cũ quá thấp: ở Thường, b–e bật món mới thắng 3 cúp mọi ván. Vì vậy biên của p22 đặt lại theo mục tiêu mới.

## Lời khuyên của game vẫn đúng

- Thuê từng người theo gợi ý (Pha chế, Phục vụ, Dọn dẹp, Pha chế thứ hai) được điểm cao hơn không thuê. Điểm trung bình: Dễ 91 so với 65, Thường 80 so với 63, Khó 68 so với 62.
- Một chiến dịch Mạng xã hội từ ngày 4 làm lợi nhuận tuần tăng ở 18/18 ván, từ 0,3 tới 2,0 triệu.

## Chơi dài hạn

`npm run sim:long` chạy đủ trên bản cũ và bản mới: cả hai đều đạt 36 test, bỏ qua 1. Lượt này đo Dễ và Thường, 4 seed. Số cúp của mọi bot giống nhau ở cả 40 tuần. `b_steady2` vẫn được đúng 2 cúp ở 100% tuần 21–40. Chỉ điểm tuần 1 đổi, nên điểm trung bình 40 tuần lệch nhiều nhất 0,2.

Các bot cũ thuê nhiều nhất một Pha chế, nên không chạm vào luật dùng chung máy. Bot mới `d_two_baristas` thuê Pha chế thứ hai làm người thứ tư. Bot này được 3 cúp ở 100% tuần 9–40, trước và sau, ở Dễ và Thường. Doanh thu tuần 9–40 ở Thường (seed 1 và 42) giảm khoảng 7%.

## Test đổi nghĩa

Test cũ đòi `f_bad` phá sản ở ít nhất 3/6 seed Thường khi nhập trước. Trước bản này là 6/6, nay là 0/6: ít khách hơn nên kho không cạn nhanh như trước. Test mới đòi ở mọi seed Thường: tiền xuống dưới 0 và dưới 2 cúp. Ở Khó, test phá sản giữ nguyên và vẫn đạt 6/6.
