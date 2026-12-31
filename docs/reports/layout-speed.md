# Đo layout nhanh hơn trên CI

Trang này ghi thời gian trước và sau, và cách kiểm bộ đo mới có bắt đủ lỗi như bộ cũ. Trang dành cho người sửa `scripts/check-layout.mjs`.

## 1. Thời gian trên CI

Mỗi job đo 1.246 phép (1.248 từ PR #297). Thời gian tính cả cài đặt và build.

| Job | Bộ cũ (`2c68245`) | Không vẽ 3D (`4874d2d`) | 6 phần cùng lúc (`956394b`) | Bỏ đoạn đi vào quán (`972be77`) |
| --- | --- | --- | --- | --- |
| `layout (vi, small)` | 33 phút 45 giây | 7 phút 18 giây | 5 phút 44 giây | 4 phút 40 giây |
| `layout (vi, large)` | 30 phút 30 giây | 8 phút 4 giây | 5 phút 5 giây | 4 phút 44 giây |
| `layout (en, small)` | 47 phút 18 giây | 7 phút 23 giây | 4 phút 56 giây | 4 phút 44 giây |
| `layout (en, large)` | 47 phút 20 giây | 7 phút 42 giây | 5 phút 10 giây | 4 phút 41 giây |

Mọi push chạy đủ bộ. Vì vậy, CI không cần chia thêm job, và 4 tên job bắt buộc giữ nguyên.

## 2. Vì sao nhanh hơn

1. Trên CI, WebGL vẽ bằng CPU. Mỗi khung hình chiếm nhân mà phép đo cần. `skipDrawing` thay các lệnh vẽ của WebGL2 bằng hàm rỗng. Một trang mở trong 0,48 giây thay vì 2,07 giây.
2. Khi không vẽ, phần lớn thời gian của một phần là chờ. Runner 4 nhân chạy được 6 phần cùng lúc.
3. Script chạm một lần để bỏ đoạn camera đi vào quán. Đoạn này dài 1,2–2,35 giây ở mỗi trang và không có phép đo nào.
4. Script chờ camera đứng yên 12 khung hình, thay cho khoảng chờ cố định 900 ms.

## 3. So với bộ cũ

Bốn lượt CI của bộ mới được so từng hàng với bộ cũ, ở cả 4 job:

- 0 hàng thiếu, 0 hàng thừa, 0 phép đo đổi kết quả đạt hoặc trượt.
- 83–93 hàng mỗi job có số khác trong cột chi tiết. Ví dụ: đồng hồ 12:30 so với 12:31, góc camera lúc đo nhãn khách.

Hai phép đo giờ luôn đo một trạng thái cố định. Trước đây trạng thái phụ thuộc tốc độ máy:

- "Rail: mở cửa" luôn đo lúc có cả thông báo và gợi ý phục vụ.
- "Việc P27" luôn đo lúc sắp hết ly, là lúc bước nhập hàng có chữ dài nhất. Bước nhập hàng khi đủ ly do phần `prep` đo, sau khi bấm Nhập gợi ý (thêm ở PR #297).

Phép đo nhãn khách có tên từng phụ thuộc đồng hồ của máy, ở cả bộ cũ. Script giữ phím xoay trong 600 ms, nên camera xoay nhiều hơn khi máy bận. Nhãn lệch tới 77 px giữa hai lượt, và một lượt CI đã đỏ vì lệch 1 px. Giờ mỗi khung hình là 1/60 giây và phím được giữ theo số khung hình. Hai lượt liên tiếp cho cùng 72 vị trí.

## 4. Quyết định

| Hướng | Quyết định | Lý do |
| --- | --- | --- |
| Dùng chung trang giữa các khổ | Không làm | Mở trang chỉ còn 0,48 giây. Dùng chung trang làm trạng thái của khổ trước lẫn sang khổ sau. |
| Chia bộ đo cho nhiều job | Không làm | Mỗi job đã xong trong khoảng 5 phút. |
| Playwright Test | Không đưa vào | Phần `street`: 48,7 giây với 1 worker, script hiện tại 47,6 giây. Với 4 worker là 30,7 giây, do chạy các khổ song song. Script làm được như vậy khi tách phần, như `guests:phone`. |
| Bề rộng chữ như CI trên Mac | Làm bằng `letter-spacing` | Cờ font của Chrome không đổi số nào trên Mac. Sai số nằm ở [media.md](../media.md#kiểm-khoảng-dư-cho-linux). |

Về độ khó đọc: Playwright Test in 32 dòng cho một lỗi, gồm mảng so sánh, đoạn code và stack. Script in một dòng khổ và màn, và một dòng lỗi.
