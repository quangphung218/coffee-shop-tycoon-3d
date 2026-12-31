# Tóc và máy pha Blender (#266, phần 2 và 3)

Trang này ghi số đo của bốn kiểu tóc và máy pha espresso làm bằng Blender. Bản gốc để so là `76456dd` (main trước PR) và `e42fa33` (v0.63.0). Phần ghế: [blender-chair.md](blender-chair.md). Cách dựng mẫu: [media.md](../media.md#mẫu-blender). Cách game tải mẫu: [architecture.md](../architecture.md#mẫu-blender-266).

## Kết luận

- **Nhìn gần, tóc và máy khác rõ.** Tóc có lọn và viền mềm. Máy có thân bo tròn, hai đầu pha, giá cốc và ống hơi.
- Bốn cấp máy vẫn phân biệt được bằng màu, phễu, đế và sao.
- Game mở nhanh như trước. Khung hình không chậm hơn.

## Dung lượng và tam giác

| Mục | Trước | Sau | Trần |
| --- | --- | --- | --- |
| Cả file, thô | 12.300 byte | 84.004 byte | 126.000 byte |
| Cả file, gzip | 6.305 byte | 46.065 byte | 64.000 byte |
| Tóc short, bob, bun, curly: tam giác | 274, 418, 322, 850 | 459, 460, 480, 559 | 700 mỗi kiểu |
| Máy pha: tam giác, mọi phần trong file | 448–622 từ code | 2.184 | 3.400 |

Tam giác mỗi khung ở 1440×900, gồm cả lượt vẽ shadow map. Số draw call không đổi ở mọi dòng.

| Cảnh | Mức | Trước | Sau | Draw call |
| --- | --- | --- | --- | --- |
| Trưa, 3 bàn | Thấp | 20.782 | 20.782 | 103 |
| Trưa, 3 bàn | Vừa | 88.888 | 89.428 | 153 |
| Trưa, 3 bàn | Cao | 144.030 | 145.231 | 204 |
| Quán đủ bàn | Vừa | 140.818 | 141.928 | 182 |
| Quán đủ bàn | Cao | 197.602 | 199.637 | 224 |

Trần của cảnh trưa ở mức Cao là 150.000. Quán đủ bàn ở mức Cao tăng 1,0 %, trần là 5 %. Hình từ code của các món khác giữ nguyên.

## Thời gian mở game

Số giữa là trung vị, trong ngoặc là nhỏ nhất và lớn nhất, đơn vị ms. "Bấm được" là lúc nút vào quán có tác dụng.

`node scripts/measure-repeat.mjs --base e42fa33 --runs 11 --profile phone`, so với v0.63.0. Load của máy đo từ 4,9 tới 7,0:

| Lần mở | Bản | Main Menu | Cảnh 3D | Bấm được |
| --- | --- | --- | --- | --- |
| Lần đầu | Trước | 773 (769–791) | 3.796 (3.713–3.825) | 3.797 (3.713–3.826) |
| Lần đầu | Sau | 763 (760–770) | 3.465 (3.454–3.477) | 3.790 (3.777–3.802) |
| Sau 10 phút | Trước | 143 (125–151) | 666 (641–698) | 667 (642–698) |
| Sau 10 phút | Sau | 139 (134–152) | 654 (638–667) | 681 (666–692) |
| Mất mạng | Trước | 137 (131–147) | 659 (642–703) | 661 (643–704) |
| Mất mạng | Sau | 139 (136–161) | 655 (635–686) | 678 (659–710) |

Cảnh 3D lần đầu nhanh hơn v0.63.0 nhờ PR #289, không phải nhờ mẫu Blender. Cũng từ PR #289, mốc "Bấm được" ở lần mở lại chậm hơn v0.63.0 khoảng 14 ms.

`node scripts/measure-repeat.mjs --base 76456dd --runs 5 --profile phone`, so với main. Load từ 7,0 xuống 4,9:

| Lần mở | Bản | Main Menu | Cảnh 3D | Bấm được |
| --- | --- | --- | --- | --- |
| Lần đầu | Trước | 767 (761–774) | 3.464 (3.438–3.497) | 3.793 (3.778–3.804) |
| Lần đầu | Sau | 766 (759–771) | 3.459 (3.442–3.476) | 3.793 (3.784–3.798) |
| Sau 10 phút | Trước | 135 (132–140) | 656 (622–665) | 680 (645–689) |
| Sau 10 phút | Sau | 136 (132–142) | 647 (626–662) | 672 (651–687) |
| Mất mạng | Trước | 139 (132–156) | 657 (636–703) | 682 (659–727) |
| Mất mạng | Sau | 136 (133–141) | 652 (627–661) | 676 (650–684) |

Trang xin file mẫu khoảng 0,6 giây sau `cst:world`.

Khi CPU chậm 4 lần, không có long task nào trên 50 ms lúc đổi hình (`npm run opening`, ca `models`).

## Khung hình

`node scripts/measure-frames.mjs --base 76456dd --runs 3 --scene <cảnh>`, 1280×800, mức đồ họa mặc định. Load từ 2,9 tới 4,9.

| Cảnh | CPU | p95 trước | p95 sau | Khung trên 50 ms, long task |
| --- | --- | --- | --- | --- |
| `noon-sunny` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |
| `dusk-rain` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |
| `full-shop` | Bình thường và chậm 4 lần | 17 ms | 17 ms | 0 |

Năm giây đầu sau `cst:world` có cả lúc đổi hình. Khung dài nhất là 17 ms khi CPU bình thường, 50 ms khi CPU chậm 4 lần, ở cả hai bản. Trung vị số long task là 0.

Chrome vẽ tối đa 60 khung mỗi giây, nên 17 ms là số nhỏ nhất đo được. Máy đo là Mac M2. Kết quả này không cho biết GPU của điện thoại còn dư bao nhiêu.

## Chỗ khác với mẫu hoặc với bản trước

- Kiểu tóc thứ năm (đuôi ngựa) vẫn từ code. Issue chỉ yêu cầu bốn kiểu.
- Đồng hồ áp suất có ở mọi cấp máy. Trước đây đồng hồ chỉ có từ bậc 2.
- Màu đỏ của máy cấp 1 đổi từ `#e05a4f` sang `#d9483c`, màu viền từ `#f2f2f2` sang `#f4efe6`. Máy pha nhanh và mức Thấp cũng dùng hai màu này. Nhờ vậy, màu không đổi lúc mẫu vào cảnh.
- Hơi nước mờ hơn: độ mờ cao nhất từ 0,8 xuống 0,5. Hơi trên cốc nhân viên bưng cũng vậy.

## Chưa thử

- Android và iPhone thật: tải file, tốc độ khung hình, lúc đổi hình.
- Nhiệt độ và pin sau 15 phút chơi.
- `npm run models` trên Linux và Windows.
