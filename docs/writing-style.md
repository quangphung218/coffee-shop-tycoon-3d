# Văn phong viết docs

Trang này ghi luật viết docs cho repo, gồm `README.md` và `docs/`.
Trang dành cho người đóng góp viết hoặc sửa tài liệu.

Nguồn: [ASD-STE100 Simplified Technical English](https://www.asd-ste100.org/) (luật câu) và [Google developer documentation style guide](https://developers.google.com/style) (luật trang). Khi hai nguồn khác nhau, STE quyết định câu hướng dẫn và cảnh báo. Google quyết định cấu trúc trang, link, code và heading.

## Câu

- Câu hướng dẫn tối đa **20 từ**. Câu mô tả tối đa **25 từ**. Đếm theo tiếng, không đếm code.
- Một câu một thao tác.
- Câu hướng dẫn bắt đầu bằng động từ: "Chạy `npm run check`." Không viết "Bạn nên chạy…".
- Điều kiện đặt trước: "Nếu build lỗi, chạy `npm ci`."
- Mỗi đoạn một ý, tối đa 6 câu. Câu đầu nêu ý chính.

## Từ

- Một khái niệm một tên trên mọi trang. Ví dụ: đã dùng "cấp quán" thì không đổi sang "level quán".
- Giữ nguyên thuật ngữ kỹ thuật tiếng Anh: `commit`, `branch`, `deploy`, `save`.
- Bỏ từ thừa: "việc", "sự", "tiến hành", "thực hiện", "một cách".
- Không viết "vd", "v.v.", "đơn giản", "chỉ cần", "dễ dàng". Viết "ví dụ" và nêu đủ các mục.
- Không dùng ẩn dụ. Tả trạng thái thật: "Chrome vẫn chạy sau khi lệnh thoát", không viết "Chrome mồ côi".

## Trang

- Mở đầu bằng 1–2 câu: trang giúp làm gì, và dành cho ai.
- Đặt điều kiện cần (mục "Trước khi bắt đầu" hoặc "Yêu cầu") trước các bước.
- Các bước có thứ tự dùng danh sách đánh số. Mỗi bước một thao tác. Ghi kết quả cần kiểm sau thao tác.
- Mục không thứ tự dùng gạch đầu dòng. Mục có từ 2 thuộc tính trở lên dùng bảng.
- Heading viết hoa chữ đầu. Heading hướng dẫn bắt đầu bằng động từ ("Tạo tag gốc lần đầu"). Heading khái niệm là cụm danh từ ("Vòng ngày").
- Không đổi tên heading mà trang khác hoặc `CLAUDE.md` trỏ tới. Đổi tên làm hỏng link `#anchor`.
- Lệnh, đường dẫn, biến môi trường, giá trị đặt trong `code`. Tên nút, tên bảng trong game in **đậm**.
- Link có chữ mô tả: "xem [Lỗi hay gặp](deploy.md#lỗi-hay-gặp)". Không viết "bấm vào đây".

## Cảnh báo

Viết lệnh trước, lý do sau:

> **Cảnh báo:** không chạy `scripts/deploy-pages.sh`. Script này đưa bản build lên production.

Chọn đúng mức:

| Mức | Khi nào |
| --- | --- |
| **Cảnh báo** | Có thể mất dữ liệu, ví dụ save của người chơi. |
| **Chú ý** | Có thể hỏng repo, file hoặc bản deploy. |
| **Ghi chú** | Thông tin có ích, không có rủi ro. |

Không giấu hướng dẫn trong ghi chú.

## Kiểm câu dài

Chạy script sau trên file vừa sửa:

```sh
python3 scripts/check-doc-sentences.py README.md docs/deploy.md
```

Script in các câu dài hơn 25 từ và thoát mã 1 nếu có. Để kiểm giới hạn câu hướng dẫn, thêm `--max 20`.

Script bỏ qua code, bảng, heading và trích dẫn. Một danh sách không có dấu chấm cuối mục được tính là một câu. Nếu script báo câu như vậy, thêm dấu chấm cuối mỗi mục.

## Kiểm trước khi gửi

1. Mỗi câu hướng dẫn ≤ 20 từ, mỗi câu mô tả ≤ 25 từ?
2. Câu hướng dẫn ở thể mệnh lệnh, điều kiện đặt trước?
3. Mỗi khái niệm chỉ một tên trên cả trang?
4. Cảnh báo có lệnh trước, lý do sau, đúng mức?
5. Mỗi lệnh trong docs đã chạy thử hoặc đã kiểm là có thật?
6. Trang mở đầu bằng mục đích và đối tượng?
