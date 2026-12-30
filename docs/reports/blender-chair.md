# Ghế Blender (#266, phần 1)

Trang này ghi số đo của ghế làm bằng Blender so với `06391c8`. Trang dành cho người quyết định có làm tiếp máy pha và mái tóc hay không. Cách dựng mẫu: [media.md](../media.md#mẫu-blender). Cách game tải mẫu: [architecture.md](../architecture.md#mẫu-blender-266).

## Kết luận

- **Nhìn gần, ghế khác rõ**: chân vuốt, mặt ghế bo tròn, lưng có nan.
- **Ở khoảng cách chơi bình thường, khác biệt nhỏ.** Trên điện thoại, người chơi thấy lưng ghế hở thay vì một tấm đặc. Trên màn 1440×900, phải so hai ảnh cạnh nhau mới thấy.
- Game mở nhanh như trước. Khung hình không chậm hơn.

## Dung lượng và tam giác

| Mục | Trước | Sau | Trần |
| --- | --- | --- | --- |
| File mẫu, thô | 0 | 12.300 byte | 20.000 byte |
| File mẫu, gzip | 0 | 6.305 byte | 10.000 byte |
| Bộ đọc, gzip | 0 | 1,6 kB | `GLTFLoader`: 14,3 kB |
| Một ghế bậc 1 | 136 tam giác | 430, thêm 60 trong shadow map | 1.400 |
| Một ghế bậc 2 và 3 | 180 và 192 tam giác | 548, thêm 60 trong shadow map | 1.400 |

Tam giác mỗi khung ở 1440×900, gồm cả lượt vẽ shadow map. Số draw call không đổi ở mọi dòng.

| Cảnh | Mức | Trước | Sau |
| --- | --- | --- | --- |
| Trưa, 3 bàn | Thấp | 20.782 | 20.782 |
| Trưa, 3 bàn | Vừa | 87.580 | 88.888 |
| Trưa, 3 bàn | Cao | 142.722 | 144.030 |
| Quán đủ bàn, bậc 3 | Vừa | 129.618 | 140.818 |
| Quán đủ bàn, bậc 3 | Cao | 186.402 | 197.602 |

Trần của issue là 150.000 tam giác cho cảnh trưa. Quán đủ bàn ở mức Cao đã vượt số đó từ trước.

## Thời gian mở game

`node scripts/measure-repeat.mjs --runs 5 --profile phone --base 06391c8`. Số giữa là trung vị, trong ngoặc là nhỏ nhất và lớn nhất, đơn vị ms.

| Lần mở | Bản | Main Menu | Cảnh 3D |
| --- | --- | --- | --- |
| Lần đầu | Trước | 745 (741–755) | 3.915 (3.839–3.950) |
| Lần đầu | Sau | 746 (744–803) | 3.852 (3.840–3.909) |
| Sau 10 phút | Trước | 132 (126–216) | 626 (607–984) |
| Sau 10 phút | Sau | 128 (123–150) | 635 (617–656) |
| Mất mạng | Trước | 132 (127–156) | 620 (614–689) |
| Mất mạng | Sau | 130 (123–139) | 620 (607–652) |

Trang xin file mẫu khoảng 0,3–0,4 giây sau `cst:world`. Khi CPU chậm 4 lần, không có long task nào trên 50 ms lúc ghế đổi hình (`npm run opening`, ca `models`).

## Khung hình

`node scripts/measure-frames.mjs --base 06391c8 --scene <cảnh>`, ba lượt mỗi ô, 1280×800, mức đồ họa mặc định. Mỗi lượt ghi 5 giây sau khi mẫu đã vào cảnh.

| Cảnh | CPU | p95 trước | p95 sau | Khung trên 50 ms, long task |
| --- | --- | --- | --- | --- |
| `noon-sunny` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |
| `dusk-rain` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |
| `full-shop` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |

Chrome vẽ tối đa 60 khung mỗi giây, nên 17 ms là số nhỏ nhất đo được. Máy đo là Mac M2. Kết quả này không cho biết GPU của điện thoại còn dư bao nhiêu.

Năm giây đầu sau `cst:world` (`node scripts/measure-frames.mjs --base 06391c8`) có cả lúc ghế đổi hình. Khung dài nhất là 17 ms ở cả hai bản, không có long task.

## Nếu làm đủ ba món

- Trần của issue cho ba món là 126 KB thô và 64 KB gzip. Ghế dùng 12,3 KB thô và 6,3 KB gzip.
- Cảnh trưa ở mức Cao còn khoảng 6.000 tam giác trước trần 150.000. Máy pha và tóc phải nằm trong số đó, gồm cả lượt vẽ bóng.
- Hình thô cho shadow map cần dùng lại cho hai món sau. Nếu không, mỗi tam giác tính hai lần ở mức Cao.

## Chưa thử

- Android và iPhone thật.
- Nhiệt độ và pin sau 15 phút chơi.
- `npm run models` trên Linux và Windows.
