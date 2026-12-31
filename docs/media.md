# Chụp ảnh, GIF demo và icon 3D

Trang này giúp người đóng góp tạo lại ảnh chụp, đoạn demo, bảng ảnh trước/sau và atlas icon 3D. Đọc trang này khi sửa giao diện, cảnh 3D hay icon và cần ảnh mới cho README hoặc báo cáo.

Mỗi lệnh dưới đây có một mục riêng:

| Lệnh | Tạo ra | Mục |
| --- | --- | --- |
| `npm run media` | Ảnh chụp màn hình, đoạn demo, bảng ảnh trước/sau P18–P19. | [Chạy](#chạy) |
| `npm run media:p20` | Bảng trước/sau P20. | [Ảnh trước/sau P20](#ảnh-trướcsau-p20) |
| `npm run media:p21` | Bảng trước/sau tuần 7 ngày. | [Ảnh trước/sau P21](#ảnh-trướcsau-p21) |
| `npm run review:p22` | Ảnh và số đo khi chơi tuần 7 ngày. | [Review tuần P22](#review-tuần-p22) |
| `npm run media:p22` | Bảng trước/sau so với v0.4.0. | [Ảnh trước/sau P22](#ảnh-trướcsau-p22) |
| `npm run media:p23` | Bảng trước/sau HUD, Daily Report, tổng kết tuần và màn tải so với P22. | [Ảnh trước/sau P23](#ảnh-trướcsau-p23) |
| `npm run media:p24` | Bảng trước/sau HUD, dock, các bảng quản lý, toast nhập hàng, Daily Report và tổng kết tuần so với P23. | [Ảnh trước/sau P24](#ảnh-trướcsau-p24) |
| `npm run media:p25` | Bảng trước/sau Menu gọn, icon và hình 3D theo bậc nâng cấp, hiệu ứng mua, thẻ lên cấp và chấm "Mới" so với P24; số đo khung hình lúc có hiệu ứng. | [Ảnh trước/sau P25](#ảnh-trướcsau-p25) |
| `npm run media:p27` | Ảnh quà ngày, Tem, nhân viên lên cấp, đơn đặc biệt, quán mở rộng và khách VIP. | [Ảnh P27](#ảnh-p27) |
| `npm run media:p29` | Ảnh cảnh quán theo giờ và thời tiết, đồng xu và thẻ Lên cấp. | [Ảnh P29](#ảnh-p29) |
| `npm run media:p30` | Bảng trước/sau biểu cảm khách, đồng phục, mục Đồng phục, thẻ Khách quen và toast. | [Ảnh P30](#ảnh-p30) |
| `npm run media -- --scenario p31` | Bảng trước/sau Tháp cold brew và Lò nướng. | [Ảnh P31](#ảnh-p31) |
| `npm run media -- --scenario e17` | Ảnh Phong cách quán. | [Ảnh E-17 (Phong cách quán)](#ảnh-e-17-phong-cách-quán) |
| `npm run media -- --scenario gifts --out <thư mục>` | Ảnh đồ khách tặng. | [Ảnh đồ khách tặng](#ảnh-đồ-khách-tặng) |
| `npm run media -- --scenario light --base <commit> --out <thư mục>` | Bảng trước/sau bóng và ánh sáng của quán. | [Ảnh #264: bóng và ánh sáng](#ảnh-264-bóng-và-ánh-sáng) |
| `npm run media:loading` | Ảnh màn tải qua mạng chậm và lúc lỗi. | [Ảnh màn tải](#ảnh-màn-tải) |
| `npm run media:street` | Bốn ảnh phố sau Main Menu: `public/street-day.webp`, `public/street-evening.webp` và bản khổ ngang `-wide` của mỗi ảnh. | [Ảnh phố sau menu](#ảnh-phố-sau-menu) |
| `npm run layout` | Kiểm tràn ngang và CLS. | [Kiểm lề và CLS](#kiểm-lề-và-cls) |
| `npm run icons` | Atlas icon 3D. | [Icon 3D](#icon-3d) |
| `npm run models` | Mẫu 3D làm bằng Blender: `src/render/scene/models/shop-models.glb`. | [Mẫu Blender](#mẫu-blender) |
| `npm run media -- --scenario r266 --base <commit> --out <thư mục>` | Ảnh trước/sau của ghế Blender và số tam giác mỗi khung. | [Ảnh #266: ghế Blender](#ảnh-266-ghế-blender) |

## Trước khi bắt đầu

Chuẩn bị các mục sau:

- Playwright (có sẵn trong `devDependencies`) và **Google Chrome cài sẵn**. Cài Playwright bằng lệnh sau:

  ```sh
  npm ci
  ```

- [ffmpeg](https://ffmpeg.org/) trong `PATH` để xuất GIF và mp4. Trên macOS, chạy `brew install ffmpeg`. Trên Debian/Ubuntu, chạy `sudo apt install ffmpeg`. Nếu thiếu ffmpeg, lệnh vẫn chụp ảnh PNG, bỏ qua GIF/mp4 và trả mã lỗi 1.
- Cổng `4173` và `4174` còn trống. Đổi cổng bằng `MEDIA_PORT`; bản P18 chạy ở cổng kế tiếp. Nếu cổng trả về bản build của worktree khác, lệnh dừng và báo đặt `MEDIA_PORT` khác. `perf:frames` dùng cùng cách khởi server nên cũng dừng như vậy.
- Lịch sử git có commit P18 `d643d89`. Nếu bản clone là bản nông, chạy `git fetch --unshallow`.

Mọi script mở Chrome qua `scripts/lib/browser.mjs` ở chế độ headless mới. Script tìm Chrome theo thứ tự: `CHROME_PATH`, các chỗ cài quen thuộc, rồi kênh `chrome` của Playwright. Nhờ vậy WebGL chạy trên GPU (trên Mac: `ANGLE Metal Renderer`).

Mỗi lượt in một dòng `browser: Chrome … WebGL: …`. Dòng đó phải ghi GPU.

Nếu thiếu Chrome, script dùng Chromium headless shell của Playwright (`npx playwright install chromium`). Chromium này vẽ WebGL bằng CPU (SwiftShader): chậm 3 lần và dùng 4–6 lõi. Script in `!! WebGL chạy bằng CPU`. Ảnh lúc đó có thể thiếu khung, số đo không dùng được. Đặt `MEDIA_GPU=require` để lệnh dừng thay vì cảnh báo.

## Chạy

```sh
npm run media
```

Lệnh làm các bước sau:

1. Build bản tĩnh.
2. Xuất commit P18 `d643d89` ra thư mục tạm (`git archive`) và build nó.
3. Mở `vite preview` cho bản hiện tại ở `127.0.0.1:4173` và bản P18 ở `4174`.
4. Chơi ngày 1 trên bản hiện tại bằng Chromium headless, theo kịch bản bên dưới.

Kịch bản ngày 1 trên bản hiện tại:

1. Chụp Main Menu (quán chạy nền phía sau).
2. Bấm **Ván mới**, chọn độ khó Dễ. Mở bảng Menu ở dock và chụp.
3. Mở bảng Nhân viên và tuyển cả 3 ứng viên.
4. Ở bảng Kho, bấm Auto-restock và thêm vài gói cà phê, sữa, chanh, trà, ly. Chụp rồi bấm **Nhập hàng**.
5. Zoom camera gần hơn, bấm **Mở cửa**, chọn tốc độ 4x.
6. Lúc 10:00, zoom và pan tới cửa quán (giữ `A`+`S`). Chụp mặt tiền, rồi bấm `Home` về góc cũ.
7. Lúc 12:00, chụp giờ cao điểm. Zoom gần quầy và chụp hàng chờ.
8. Về tốc độ 1x. Kéo chuột ngang qua cảnh rồi thả giữa chừng. Camera tiếp tục quay theo quán tính và chậm dần, người đi vòng qua góc bàn. Đoạn quay giữ nguyên tốc độ trong khoảng 4 giây này. Rồi về 4x.
9. Lúc 15:00, chụp mặt tiền như bước 6. Lúc 19:30, chụp lại khi đèn sáng đầy (trước 20:00).
10. Khi ngày kết thúc, chụp Daily Report (phần Tổng kết), rồi chụp tab Đánh giá.

Sau ngày chơi, lệnh chạy cùng một kịch bản Kho trên bản hiện tại, rồi trên bản P18. Mỗi bản dùng một ván mới. Trình duyệt này hiện thanh cuộn (Chromium headless mặc định ẩn thanh cuộn).

1. Đặt khổ 390×844 và mở bảng Kho.
2. Đưa chuột ra ngoài bảng, bỏ focus, chụp thanh cuộn lúc đứng yên.
3. Lăn chuột trên bảng và chụp lúc đang cuộn.
4. Cuộn ngang khung bảng hết cỡ và chụp lề ở đầu bảng. Khung chỉ dịch được khi nội dung rộng hơn khung.
5. Cuộn xuống dòng hàng đầu và chụp lại.
6. Cuộn về đầu và chụp khung tổng lúc 0 gói.
7. Bấm + một gói ở dòng đầu và chụp lại. Bấm − để trả về 0.
8. Đặt khổ 1280×720 và tuyển 2 nhân viên. Không nhập hàng, không bấm Gợi ý.
9. Bấm **Mở cửa** ở 4x, chờ tới 10:00, rồi mở bảng Kho.
10. Cuộn tới mặt hàng đầu tiên không "Đủ" của bản hiện tại và chụp. Bản P18 cuộn tới cùng mặt hàng.

Ảnh chụp ẩn toast. Đoạn quay vẫn giữ toast.

Ảnh so sánh trước/sau:

- Lệnh đo mỗi ảnh ngay lúc chụp: khung DOM của bảng Kho, thanh cuộn, từng dòng hàng và huy hiệu dock.
- Ở giờ cao điểm, lệnh dừng vòng khung hình và đọc camera Three.js qua `window.__THREE_DEVTOOLS__`.
- Bàn ghế P18 và P19 lấy từ sim của từng bản (`getShopLayout`, `CHAIR_OFFSET`, `CHAIR_SIZE`, `TABLE_RADIUS`), chiếu qua camera của ảnh cao điểm. Ảnh cao điểm P18 là `docs/media/peak.png` ở `d643d89` (đọc bằng `git show`), cùng góc máy.
- Cuối lệnh, lệnh ghép các cặp ảnh thành bảng `*-p18-p19.png`. Mọi khung trong một bảng cắt cùng một vùng quanh chỗ khoanh (bảng Kho, dock, khu bàn). Bảng được phóng to cho vừa bề rộng 1900 px.
- P18 khoanh nét đứt cam, P19 khoanh nét liền xanh.
- Nhãn đặt tránh mọi vòng khoanh và có đường nối khi nằm xa. Nhãn ghi số đo của lần chụp: px bị cắt hay lòi ra, chiều cao khung tổng, độ rộng lối đi.
- Thanh cuộn nổi (Chromium trên macOS) được khoanh bằng dải 14 px ở mép phải khung bảng.
- Lệnh in số vòng khoanh của từng nhãn. Lệnh cảnh báo `!!` khi một nhãn không có gì để khoanh. Lệnh cũng cảnh báo `!!` khi bản hiện tại còn phần tử lòi khỏi khung bảng.

Đoạn quay và dung lượng:

- Lệnh quay lại cả ngày. ffmpeg nén phần từ mở cửa tới báo cáo còn khoảng 12 giây. Đoạn xoay camera ở 1x giữ nguyên, tổng khoảng 21 giây.
- Cuối cùng, lệnh in dung lượng từng file. File nào trên 5 MB bị đánh dấu `!!` và lệnh trả mã lỗi 1.

## Ảnh phố sau menu

Main Menu hiện một ảnh tĩnh của con phố trong lúc cảnh 3D đang tải. Ảnh dựng từ cảnh 3D thật.

Khi đổi hình quán, con phố hay ánh sáng, chạy:

```sh
npm run media:street
```

Lệnh làm các bước sau:

1. Build game và mở quán ở ngày 2, trời nắng, lúc 11:00 rồi 18:30, như cảnh 3D sau menu.
2. Chụp cảnh phố sau menu của một save, đặt cửa quán đúng chỗ của `#street-door`. Các số nằm ở `FRAME` trong `scripts/capture-street.mjs`.
   Ảnh không có người và xe. Nếu có, xe đứng khác chỗ ở mỗi ảnh và hiện hai lần khi trời sáng dần (#265).
3. Ghi `public/street-day.webp` và `public/street-evening.webp`, khổ 900×1200.
4. Ghi `public/street-day-wide.webp` và `public/street-evening-wide.webp` cho màn ngang, khổ 2060×840.

Ảnh dọc nặng tối đa 20 KB, ảnh ngang tối đa 40 KB. Lệnh chọn chất lượng cao nhất còn vừa mức này. Nếu không có mức nào vừa, lệnh báo lỗi.

Để xem ảnh PNG gốc, đặt `STREET_PNG=<thư mục>`. Service Worker tự giữ bốn ảnh này vì chúng nằm trong `public/`.

## File tạo ra

Tất cả file nằm trong `docs/media/`. Mỗi lần chạy ghi đè các file này.

| File | Nội dung |
| --- | --- |
| `demo.gif` | Một vòng ngày, dùng ở đầu README. Tự giảm khổ và fps cho tới khi dưới 5 MB. |
| `demo.mp4` | Cùng đoạn đó, 1280×720 H.264, để đăng nơi khác. |
| `main-menu.png` | Main Menu. |
| `menu-icons.png` | Pha chuẩn bị, bảng Menu với icon 3D. |
| `prep-inventory.png` | Pha chuẩn bị, bảng Kho. |
| `facade-day.png` | Mặt tiền quán lúc 10:00. |
| `peak.png` | Quán giờ cao điểm. |
| `queue.png` | Gần quầy giờ cao điểm: hàng chờ. |
| `kho-390-p18-p19.png` | Bảng Kho ở 390 px, P18 rồi P19, mỗi bản ở đầu bảng và ở dòng hàng đầu, khung bảng cuộn ngang hết cỡ; khoanh đoạn giới thiệu, nút Auto-restock, nhãn trạng thái và thẻ dòng đầu, nhãn ghi số px bị cắt hay lòi khỏi khung. |
| `kho-foot-p18-p19.png` | Khung tổng lúc 0 gói và 1 gói, P18 rồi P19; vạch vàng ở mép trên khung lúc 0 gói, nhãn ghi chiều cao khung và dòng hướng dẫn. |
| `kho-open-p18-p19.png` | Bảng Kho lúc 10:00, không bấm Gợi ý; khoanh nhãn "Sắp hết"/"Hết" của P19 và cùng mặt hàng ở P18, dòng "đủ khoảng N ly hôm nay" và huy hiệu dock. |
| `scrollbar-p18-p19.png` | Thanh cuộn bảng Kho: P18 đang cuộn, P19 đứng yên và đang cuộn; nhãn ghi độ rộng rãnh khi thanh có rãnh. |
| `peak-p18-p19.png` | Giờ cao điểm P18 cạnh P19; khoanh ghế hai bàn sát nhau (P18), bàn theo lưới (P19) và tô dải sàn của lối đi chính từ hàng bàn tới tường trước (P19). |
| `facade-evening.png` | Mặt tiền quán từ 19:30 tới 20:00, đèn sáng đầy. |
| `facade-day-evening.png` | Mặt tiền cùng góc máy lúc khoảng 15:30 và sau 19:30, cạnh nhau; khoanh và ghi tên chỗ phát sáng ấm (cửa sổ, cửa kính, biển hiệu, đèn thả). Lệnh tìm chỗ phát sáng bằng cách so điểm ảnh hai ảnh tối với ảnh ngày, và trả mã lỗi 1 khi không thấy biển hiệu hay kính. |
| `daily-report.png` | Daily Report. |
| `reviews.png` | Tab Đánh giá trong báo cáo. |

Lệnh không ghi đè `main-menu-p17-p18.png`, `peak-p17-p18.png` và `prep-inventory-p17-p18.png`. Ba file này đặt P17 cạnh P18 và dùng trong [báo cáo P18](reports/p18-collision-shop-icons.md).

## Ảnh trước/sau P20

```sh
npm run media:p20
```

Lệnh làm các bước sau:

1. Build bản hiện tại.
2. Xuất commit P19 `96030ca` ra thư mục tạm và build nó.
3. Chạy `scripts/capture-p20.mjs`. Script này dùng lại bộ dựng bảng của `scripts/capture-media.mjs`: preview, chơi ván mới, khoanh và nhãn.

Mỗi bảng ghép P19 cạnh bản hiện tại, cùng seed và góc máy. P19 khoanh nét đứt cam, P20 khoanh nét liền xanh, nhãn ghi chỗ đã sửa. Yêu cầu giống `npm run media`: Playwright/Chromium, lịch sử git tới `96030ca`, cổng `4173`/`4174` trống.

Bản P20 chơi từ hai ván dựng sẵn, nạp qua **Tiếp tục**:

- Ván ngày 1 thiếu 1 XP tới cấp 2. Hết ngày, băng Lên cấp hiện ra.
- Ván cấp 6 đã mua đủ 5 dụng cụ mới.

Bản P19 chơi ván mới.

Lệnh tạo mười hai bảng trong `docs/media/` và ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `hud-dock-p20.png` | HUD lúc Chuẩn bị, cắt lấy hàng HUD trên và dock: chip "Cấp N" + thanh XP, hai vạch chia nhóm dock. Nhãn nằm ở dải trống ngoài giao diện. |
| `dock-390-p20.png` | Dock ở 390 px: vạch chia không chiếm ô, Đánh giá nhóm riêng. |
| `tasks-missions-p20.png` | Bảng Việc: mục "Nhiệm vụ hôm nay" ba thẻ. |
| `upgrades-locks-p20.png` | Bảng Nâng cấp ở Cấp 1: chia nhóm Dụng cụ / Không gian / Trang trí và nhãn "Mở ở cấp N". |
| `report-insights-p20.png` | Daily Report: tab Tổng kết P19 có số liệu cạnh tab Chỉ số P20 với KPI ngành F&B. |
| `report-levelup-p20.png` | Daily Report: tab Tổng kết P19 cạnh tab Tổng kết P20 có băng "Lên cấp N". |
| `settings-390-p20.png`, `settings-1280-p20.png` | Cài đặt ở 390 px và 1280 px, chụp cả form: nhóm Hiển thị + Giảm chuyển động, nhóm Điều khiển, Phím tắt trong ô xổ. |
| `brew-closeup-p20.png` | Ba khung: P19, P20 lúc tay hạ (khoanh lông mày + miệng), P20 lúc hai tay đưa lên máy (khoanh tay). Camera nhìn thẳng vào mặt nhân viên đứng ở máy espresso, ngang tầm mặt, trên mặt hai quầy; mọi thứ phía trước tay bị cắt bỏ. |
| `customer-mood-p20.png` | Camera nhìn thẳng vào mặt khách giờ cao điểm: mặt vui / sốt ruột. |
| `tools-p20.png` | Quầy sau nhìn thẳng: 5 dụng cụ mới, mỗi cái khoanh kèm tên. |
| `peak-p20.png` | Giờ cao điểm: vân gỗ chỉ trên quầy, bàn, ghế, sàn; máy pha, cỏ, tường trơn màu; env map nhẹ. |

Cách chụp Cài đặt cả form (`captureSettingsForm()` trong `scripts/capture-media.mjs`, dùng cho `media:p20` và `media:p21`):

1. Chèn style tạm để bỏ giới hạn cao của `.settings-sheet` và vùng cuộn `.settings-body`.
2. Kéo cao cửa sổ cho vừa cả form, tối đa 3 lần. Form đổi bố cục khi cửa sổ cao lên.
3. Chụp và đo trong bố cục đó, rồi gỡ style.

Bản cũ không có `.settings-body` vẫn chụp như cũ.

Đổi commit gốc bằng `P20_BASE`, seed bằng `MEDIA_SEED`, cổng bằng `MEDIA_PORT` (xem [Tùy chọn](#tùy-chọn)). Lệnh in dung lượng từng file và cảnh báo `!!` trong các trường hợp sau:

| Cảnh báo | Nghĩa |
| --- | --- |
| `nothing to ring` | Nhãn không có gì để khoanh (phần tử không thấy trên màn hình). |
| `rings something mostly off the frame` | Dưới 60% vòng khoanh nằm trong ảnh: phần tử đã bị cuộn hoặc quay ra ngoài khung. |
| `rings a flat area` | Vòng khoanh nằm trên vùng gần như một màu (độ lệch màu < 8), tức vùng trống. |
| `label covers text` | Nhãn vẫn đè lên chữ của khung dù đã thử cả dải lề bên phải. |
| `no barista brewing`, `no customer with a mood` | Trong 60 s giờ cao điểm không có người phù hợp cho cận cảnh; bảng đó bị bỏ. |
| `the head turns away from the camera` | Ở cận cảnh, hướng đầu lệch hướng camera quá 45° (cos < 0,7). |
| `the face is hidden`, `a hand is hidden` | Ở cận cảnh, dưới 60% ô mặt (dưới 30% ô tay) là của nhân vật: vật khác che. Script vẽ lại khung không có nhân vật và đếm điểm ảnh đổi màu. |

### Đo FPS

```sh
node scripts/measure-startup.mjs --base 96030ca --runs 3 --fps-only
```

`--fps-only` chỉ đo FPS. `--fps` đo cả bảng khởi động.

Mỗi lượt chơi ngày 1 Dễ ở 4x tới giờ cao điểm, chờ trong cửa sổ nhỏ. Sau đó lượt lấy mẫu 10 s ở 1280×800, tỉ lệ điểm ảnh 2, mức Vừa và Cao. Mỗi ô chạy `--runs` lượt, hai bản xen kẽ nhau. `--quality medium` hoặc `--quality high` chỉ đo một mức, để mỗi lệnh ngắn hơn giới hạn thời gian.

| Cột | Nghĩa |
| --- | --- |
| Average FPS | Trung vị qua các lượt của FPS trung bình (số khung / thời gian). |
| Runs | FPS trung bình từng lượt. |
| p5 FPS | FPS của khung chậm thứ 5% trong mọi khung đã lấy. |

Dòng cuối so bản hiện tại với bản gốc và in `!!` khi tụt quá 10%. Chrome headless cấp khung theo bội số nhịp màn hình. Vì vậy FPS từng khung chỉ ra vài mức (20, 15, 7,5…). Dùng cột Average FPS để so.

Lệnh giữ lockfile `cst3d-perf.lock` trong thư mục tạm của máy, chung với `perf:frames`. Code của lock ở `scripts/lib/perf-lock.mjs`. Mọi worktree dùng chung một file lock vì chung GPU.

Lượt đo thứ hai, ở bất kỳ worktree nào, chờ lượt đầu xong và in `waiting for the measurement of pid …`. Thời gian chờ tối đa là `PERF_LOCK_WAIT_S`, mặc định 1800 s. Đặt `PERF_LOCK_WAIT_S=0` để từ chối ngay.

Không chạy hai lượt đo song song. Hai lượt giành GPU và CPU nên số đo nhiễu.

Lệnh dừng khi WebGL chạy bằng phần mềm. Đặt `MEDIA_GPU=any` để vẫn đo.

## Ảnh màn tải

```sh
npm run media:loading
```

Lệnh build rồi mở bản build ở khổ điện thoại 390×844. Mạng giả lập là Slow 4G: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần, không cache. Chunk chính bị giữ 3 s và `three-*.js` bị giữ 11 s để kịp chụp từng trạng thái. Lỗi được giả bằng cách chặn file.

| File | Nội dung |
| --- | --- |
| `loading-boot.png` | Ảnh phố và dãy bóng đèn trước khi có menu. |
| `loading-menu.png` | Main Menu trong lúc tải cảnh 3D: số bóng đèn sáng là tiến độ. |
| `loading-start.png` | Ván mới, cuộn tới cuối form: nút **Bắt đầu ngày 1** đã chạm và ghi "Đang mở cửa…", dòng "Mạng đang chậm…". |
| `loading-error.png` | Main Menu khi `three-*.js` tải lỗi: thông báo, mục **Mã game** báo lỗi kèm nút **Thử lại**. |
| `loading-retried.png` | Cùng trang sau khi bấm **Thử lại** lúc mạng đã có lại: cảnh 3D hiện. |
| `loading-boot-error.png` | Màn chờ khi chunk chính tải lỗi: thông báo và nút **Thử lại**. |

## Ảnh trước/sau P21

```sh
npm run media:p21
```

`scripts/capture-p21.mjs` dùng lại bộ dựng bảng của `scripts/capture-media.mjs` như `media:p20`. Script so bản v0.2.0 `77c8387` với bản hiện tại. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `77c8387`.

1. Sim của bản hiện tại chơi một tuần Vừa, seed `12345`, theo chiến lược của `tests/integration/week.test.ts`. Chiến lược: nhập hàng theo gợi ý, tự phục vụ một mình. Sim in bảng 7 ngày cùng kết quả tuần.
2. Từ tuần đó, lệnh dựng hai ván và nạp vào cả hai bản qua **Tiếp tục**. Ván thứ nhất là sáng ngày đầu tiên từ ngày 2 có hội chợ (hay sự kiện khác), đã mua Cây xanh cấp 1. Ván thứ hai là báo cáo cuối ngày 7.
3. Ở sáng ngày đó, khổ 1280×800: chụp HUD, bảng Việc, bảng Nâng cấp (cuộn tới Cây xanh), bảng Menu.
4. Bản hiện tại mở cửa ở 4x tới giờ cao điểm rồi về Main Menu. Bản này chụp Cài đặt cả form (cách chụp ở [Ảnh trước/sau P20](#ảnh-trướcsau-p20)). Bản này ghi JSON trong Số liệu chơi ra `docs/media/playlog-p21.json`. Bản v0.2.0 chụp Cài đặt từ Main Menu.
5. Ở 1280 px và 390 px, nạp ván cuối ngày 7 và chụp báo cáo ngày 7. Với bản hiện tại, bấm **Xem tổng kết tuần** và chụp màn kết tuần. Cửa sổ được kéo cao cho vừa cả hộp thoại.

Lệnh tạo bảy bảng và một file JSON trong `docs/media/` và ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `hud-week-p21.png` | HUD lúc Chuẩn bị: "Ngày N/7" và chip thời tiết, sự kiện. |
| `tasks-unlocks-p21.png` | Bảng Việc: khối "Hôm nay · Ngày N/7" với dòng "Mới mở khóa hôm nay". |
| `decor-remove-p21.png` | Bảng Nâng cấp: nút "Gỡ (+tiền hoàn)" trên thẻ Cây xanh. |
| `price-policy-p21.png` | Bảng Menu: chọn Mức giá Rẻ / Chuẩn / Cao. |
| `week-end-1280-p21.png`, `week-end-390-p21.png` | Báo cáo ngày 7 của v0.2.0 cạnh màn kết tuần: điểm và cúp, doanh thu và sao so mục tiêu, bảng 7 ngày, nút Chơi lại. |
| `settings-playlog-p21.png` | Cài đặt khổ 1280: nhóm Số liệu chơi với lần dừng gần nhất, Xuất JSON, Xoá. |
| `playlog-p21.json` | File JSON giống nút Xuất JSON, của lượt chơi ở bước 4. |

Cảnh báo `!!` giống [Ảnh trước/sau P20](#ảnh-trướcsau-p20). Để chỉ in bảng tuần, không build hay mở trình duyệt, chạy:

```sh
P21_WEEK_ONLY=1 node scripts/capture-p21.mjs
```

## Review tuần P22

```sh
npm run review:p22
```

Lệnh build bản hiện tại và mở `vite preview` ở một cổng trống. Sau đó `scripts/review-p22.mjs` chơi một tuần Vừa ở hai khổ cùng lúc. Seed lấy từ `MEDIA_SEED`, mặc định `3758375936`. Hai khổ là 390×844 (điện thoại, tỉ lệ điểm ảnh 3, cảm ứng) và 1440×900. Yêu cầu: Playwright/Chromium (không cần ffmpeg).

1. Sim của bản hiện tại dựng ván sáng ngày 2–7 theo chiến lược của `tests/integration/week.test.ts`. Chiến lược: nhập hàng theo gợi ý, tự phục vụ. Sim in bảng 7 ngày.
2. Ngày 1: đo Main Menu lúc `cst:menu` (ô icon trống, atlas đã tải chưa). Bấm **Ván mới**, mở mọi bảng trên dock, **Mở cửa** ở 4x. Chụp cao điểm 11:00, hàng chờ 11:45, rồi các tab Daily Report.
3. Ngày 2–7: nạp ván qua **Tiếp tục**, chụp HUD và bảng Việc. Nhập hàng và thuê 2 nhân viên qua UI, mở cửa ở 4x, chụp cao điểm. Ngày 7 chụp thêm báo cáo và màn kết tuần.
4. Mỗi màn được đo: tràn ngang, vùng bấm < 44 px, chữ < 12 px, phần tử che nhau. Lệnh cũng đếm nút bấm không trúng (bị che) và số toast. Ở cao điểm, lệnh đo FPS 10 s, người bước tại chỗ > 5 s và số kiểu ngoại hình.

File tạo ra nằm trong `.review-p22/` (git bỏ qua) và bị ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `.review-p22/390/*.jpg`, `*.png`, `.review-p22/1440/*.png` | Ảnh từng màn, tên `d<ngày>-<màn>` (`d0` là Main Menu). |
| `.review-p22/metrics.json` | Bảng tuần, số đo Main Menu, từng màn, từng cao điểm, nút bị che, các lượt chạy. |
| `.review-p22/findings.json` | Vấn đề rút từ số đo: `id`, `area`, `title`, `evidence`, `impact`, `effort`, `ratio` (= impact / effort), `high` (ratio ≥ 1,5). |

Để xuất sang `docs/reports/p22-review/` cho [p22-review.md](reports/p22-review.md), dùng một trong hai lệnh:

| Lệnh | Việc |
| --- | --- |
| `npm run review:p22 -- --publish` | Chơi như trên, xong không lỗi thì xuất. |
| `node scripts/review-p22.mjs --publish-only` | Chỉ xuất từ lượt chạy gần nhất trong `.review-p22/`, không build, không chơi. |

Khi xuất, lệnh làm các bước sau:

1. Chép `metrics.json`, `findings.json` sang `docs/reports/p22-review/`.
2. Chỉ lấy ảnh mà `p22-review.md` liên kết (`p22-review/<khổ>/<tên>.png|jpg`). Mã hóa lại ảnh thành `<tên>.jpg`, JPEG chất lượng 75. Nếu ảnh chưa có trong `.review-p22/`, lấy bản đã xuất.
3. Xóa mọi ảnh khác trong `docs/reports/p22-review/390/`, `1440/`.
4. Đổi tham chiếu `<khổ>/<tên>.png` thành `.jpg` trong `p22-review.md` và các file JSON ở `docs/reports/p22-review/`.

Lượt chạy đầu sau khi clone chưa có `.review-p22/metrics.json`. Lượt đó gộp số đo các ngày không chơi từ `docs/reports/p22-review/metrics.json`.

| Biến | Mặc định | Tác dụng |
| --- | --- | --- |
| `REVIEW_TIMEOUT_MS` | `1200000` (20 phút) | Giới hạn cả lượt chạy; quá hạn thì dừng, vẫn ghi `metrics.json` và `findings.json` với `error`. |
| `REVIEW_STEP_MS` | `180000` (3 phút) | Giới hạn một bước; bước chờ đồng hồ game dùng 5 phút (tới cao điểm) và 8 phút (tới báo cáo). |
| `REVIEW_DAYS` | `1-7` | Chỉ chơi một số ngày (`1`, `2-4`); Main Menu đi cùng ngày 1. Ngày khác giữ số đo cũ trong `metrics.json`. |
| `REVIEW_VIEWPORTS` | `390,1440` | Chỉ chơi một khổ (`390` hoặc `1440`); khổ kia giữ số đo cũ. |
| `REVIEW_SERIAL` | (trống) | `1` để chơi hai khổ lần lượt: FPS sạch hơn, lâu gấp đôi. |
| `REVIEW_PORT` | cổng trống | Cố định cổng `vite preview`. |
| `REVIEW_QUALITY` | `medium` | Mức đồ họa của trang. |
| `REVIEW_SIM_ONLY` | (trống) | `1` để chỉ dựng ván và in bảng tuần, không mở trình duyệt. |

Nếu một lượt dài quá giới hạn lệnh, chạy từng phần:

```sh
REVIEW_DAYS=1 npm run review:p22
REVIEW_DAYS=2-4 npm run review:p22
REVIEW_DAYS=5-7 npm run review:p22
```

FPS ở đây đo bằng Chromium headless vẽ WebGL bằng phần mềm (SwiftShader), hai khổ vẽ cùng lúc. Số này chỉ là mức sàn, không so được với máy có GPU. Để so FPS hai bản, dùng `scripts/measure-startup.mjs` ([Đo FPS](#đo-fps)).

## Ảnh trước/sau P22

```sh
npm run media:p22
```

Lệnh build bản hiện tại, xuất v0.4.0 `f720b6f` ra thư mục tạm và build nó. Lệnh mở `vite preview` cho bản hiện tại ở `4173` và v0.4.0 ở `4174`. Sau đó `scripts/capture-p22.mjs` chụp cả hai bản cùng ván, cùng khổ, cùng góc máy. v0.4.0 khoanh nét đứt cam, P22 khoanh nét liền xanh. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `f720b6f`.

1. Sim dựng ván sáng ngày 2 của tuần review (Vừa, seed của `review:p22`).
2. Main Menu ở 390×844 lúc `cst:menu`, atlas icon bị giữ lại như mạng chậm: đếm ô trống và ô chờ.
3. Main Menu ở 390×844, tải không cache trên cấu hình di động của `scripts/measure-startup.mjs`, từng bản một. Cấu hình di động: 150 ms RTT, 1,6 Mbps, CPU 4x. Lệnh chụp lúc mọi ô icon đã vẽ. Lệnh ghi các mốc: `cst:menu`, lúc xin và nhận atlas @1x, `three-*.js` tải xong, lúc xin atlas @2x, `cst:world`. Thứ tự ở bản hiện tại (`src/main.ts`, `src/ui/core/icons.ts`):
   1. Menu vẽ xong (`cst:menu`, `afterPaint()`): xin chunk cảnh `three-*.js`. Ngay sau đó, `watchIconAtlas()` xin atlas @1x (`priority: 'low'`), không chờ chunk cảnh tải xong.
   2. Chunk cảnh xong: `world.prepare()` làm sẵn nhãn 3D. Nhãn gọi `loadIconAtlas()`, nên atlas @2x được xin lúc này, trên mọi màn, trước `cst:world`. Cảnh không chờ @2x.
   3. `cst:world`: trên màn 2x, `enableHdIcons()` dùng lại lần tải @2x đó, giải mã rồi đổi icon UI sang @2x.
4. Bảng Kho ở 390×844, ván ngày 2: chân bảng, nút Gợi ý, nút Nhập hàng, số dòng chạm được.
5. Mở cửa ở 4x tới cao điểm. Tìm khách theo phụ kiện, mặt sốt ruột và lúc đứng yên trong hàng (tối đa 150 s). Chụp cận cả người.

Mỗi mục `fixed` trong `docs/reports/p22-review/fixed-ui.json` và `fixed-actors.json` có một bảng. Nếu một mục không có hàm dựng bảng trong `scripts/capture-p22.mjs`, lệnh dừng trước khi chụp. Các bảng nằm trong `docs/media/` và bị ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `main-menu-icons-p22.png` | Main Menu 390 lúc menu hiện: v0.4.0 ô icon trống, P22 ô chờ. Nhãn ghi thêm mốc ms trên mạng di động (lần tải của bước 3): lúc ô trống hay ô chờ hiện, lúc icon hiện. |
| `main-menu-atlas-390-p22.png` | Main Menu 390 trên mạng di động, lúc icon hiện: nhãn ghi mốc menu hiện, `three-*.js` xong, xin atlas @1x, icon hiện; chú thích thêm `cst:world` và atlas @2x. P22 xin @1x ngay sau khi menu vẽ, sau lệnh xin chunk cảnh. Một lần đo; số trung vị ở [perf.txt](reports/p22-review/perf.txt). |
| `kho-foot-390-p22.png` | Chân bảng Kho 390 lúc vừa mở: chiều cao chân và thân ở v0.4.0; P22 khoanh chân gọn và nút Nhập hàng thấy ngay khi mở. Chân P22 không dính hoặc nút Nhập hàng ngoài tầm chạm lúc vừa mở thì in `!!`, thêm khung cuộn tới cuối thân bảng. |
| `layout-blocked-suggest-390-p22.png` | Bảng Kho 390: v0.4.0 chân bảng dính che nút Gợi ý; P22 nút chạm được, số dòng hàng chạm được khi cuộn (không dòng nào thì khoanh dải thân bảng phía trên chân). |
| `actors-persona-motion-p22.png` | Khách văn phòng và sinh viên đứng chờ: dáng chờ chung ở v0.4.0, cầm điện thoại và tay đút túi ở P22; nhãn ghi góc tay, đầu, thân. |
| `actors-persona-accessory-p22.png` | Khách quen và gia đình: không phụ kiện ở v0.4.0, mũ len và túi vải ở P22; nhãn ghi cỡ phụ kiện. |
| `actors-impatient-silhouette-p22.png` | Khách sốt ruột: tay buông ở v0.4.0, khoanh tay ở P22; nhãn ghi góc tay và nhịp chân. |

Nhãn trên ba bảng nhân vật cao 2,2% bề rộng bảng (tối thiểu 15 px), để đọc được trên điện thoại.

Cảnh báo `!!` giống [Ảnh trước/sau P20](#ảnh-trướcsau-p20), thêm hai trường hợp:

- `no subject within 150 s`: không tìm được khách cho cận cảnh. Khung đó bị bỏ.
- Bảng trên 600 kB sau 4 lần thu nhỏ.

Nếu có `!!`, lệnh kết thúc với mã 1. Sửa rồi chạy lại trước khi dùng bảng.

## Ảnh trước/sau P23

```sh
npm run media:p23
```

Lệnh build bản hiện tại, xuất P22 `f9508d8` ra thư mục tạm và build nó. Lệnh mở `vite preview` cho bản hiện tại ở `4173` và P22 ở `4174`. Sau đó `scripts/capture-p23.mjs` chụp cả hai bản ở 390×844 và 1280×720. P22 khoanh nét đứt cam, P23 khoanh nét liền xanh, nhãn ghi chỗ đã đổi. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `f9508d8`.

1. Sim của mỗi bản chơi ván Vừa của chính nó và in bảng ngày. Ván dùng seed `MEDIA_SEED >>> 0`, nhập hàng theo gợi ý, tự phục vụ. P23 chơi tới ngày 14, P22 tới ngày 7. Ván lưu ở sáng ngày 2, báo cáo ngày 3, báo cáo ngày 7 và (P23) báo cáo ngày 14. Các ván nạp qua **Tiếp tục**.
2. Sáng ngày 2: chụp HUD pha chuẩn bị ở hai khổ. **Mở cửa** ở 4x tới cao điểm, về 1x rồi chụp HUD ở hai khổ.
3. Mở báo cáo ngày 3, cuộn về đầu, không nới cửa sổ. Chụp và đo số px phải cuộn.
4. Báo cáo ngày 7 (và ngày 14) → **Xem tổng kết tuần**. Chụp tổng kết tuần, cửa sổ nới cao cho vừa cả hộp.
5. Main Menu tải không cache qua Slow 4G (150 ms RTT, 1,6 Mbps, CPU 4x), từng bản một. `three-*.js` bị giữ 11 s như `npm run media:loading`. Lệnh chụp lúc cảnh 3D đang tải.

Lệnh tạo mười hai bảng JPEG chất lượng 75 trong `docs/reports/p23-review/` và ghi đè mỗi lần chạy. Trong tên file, `<w>` là `390` hoặc `1280`:

| File | Nội dung |
| --- | --- |
| `hud-prep-<w>-p23.jpg` | HUD pha chuẩn bị: P22 khoanh từng khung pill và dòng ghi chú; P23 khoanh 3 cụm và nút Mở cửa. Nhãn ghi số khung, số cụm và số hàng. |
| `hud-peak-<w>-p23.jpg` | HUD giờ cao điểm: như trên, thêm nút Camera và Cài đặt riêng (P22) cạnh menu gộp (P23). |
| `report-day3-<w>-p23.jpg` | Báo cáo ngày 3: P22 khoanh các khung mục; P23 khoanh 4 ô số chính, dòng Δ so hôm qua, Δ so TB tuần và tiến độ tuần. Nhãn ghi số px phải cuộn hoặc "vừa một màn". |
| `week1-<w>-p23.jpg` | Tổng kết tuần 1: bảng 7 ngày và nút Chơi lại (P22); biểu đồ cột, thưởng cúp, khối tuần sau và nút **Sang tuần 2** (P23). |
| `week2-<w>-p23.jpg` | Màn kết tuần 1 của P22 (ván dừng sau ngày 7) cạnh tổng kết tuần 2 của P23: bảng so với tuần 1 và nút **Sang tuần 3**. |
| `loading-<w>-p23.jpg` | Main Menu đang tải: một thanh % (P22) cạnh danh sách thành phần, mỗi dòng % riêng (P23). |

Ba ảnh P23 không khoanh, khổ 1280, dùng trong README, ghi vào `docs/media/`:

| File | Nội dung |
| --- | --- |
| `hud-1280.jpg` | Giờ cao điểm ngày 2: HUD 3 cụm Hôm nay, Tiến độ, Điều khiển. |
| `report-1280.jpg` | Báo cáo ngày 3: 4 ô số kèm Δ so hôm qua và so trung bình tuần. |
| `week-summary-1280.jpg` | Tổng kết tuần 2: so với tuần 1, doanh thu từng ngày, nút **Sang tuần 3**. |

Bảng trước/sau dùng trong [báo cáo P23 giao diện](reports/p23-ui.md). Cảnh báo `!!` giống [Ảnh trước/sau P20](#ảnh-trướcsau-p20), thêm bảng trên 600 kB. Nếu có `!!`, lệnh kết thúc với mã 1. Để chỉ chơi và in bảng ngày, không mở server hay trình duyệt, chạy:

```sh
P23_SAVES_ONLY=1 node scripts/capture-p23.mjs
```

## Ảnh trước/sau P24

```sh
npm run media:p24
```

Lệnh build bản hiện tại, xuất P23 `3a08fe2` ra thư mục tạm và build nó. Lệnh mở `vite preview` cho bản hiện tại ở `4173` và P23 ở `4174`. Sau đó `scripts/capture-p24.mjs` chụp cả hai bản ở 390×844 và 1280×800. P23 khoanh nét đứt cam, P24 khoanh nét liền xanh. Nhãn ghi chỗ đã đổi và số px đọc từ style tính được của mỗi bản: bóng, viền, cỡ chữ, chiều cao. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `3a08fe2`.

1. Sim của mỗi bản chơi ván Vừa của chính nó tới ngày 7 và in bảng ngày. Ván dùng seed `MEDIA_SEED >>> 0`, nhập hàng theo gợi ý, tự phục vụ.
   - Ván lưu ở sáng ngày 3 và sáng ngày 6, trước khi bật món mới của ngày và nhập hàng.
   - Ván cũng lưu ở báo cáo ngày 3 và báo cáo ngày 7. Mọi ván nạp qua **Tiếp tục**.
   - Sau mỗi save buổi sáng, sim bật Nước cam (ngày 3) hoặc Bánh ngọt (ngày 6). Nhờ vậy các ngày sau có bán.
   - Sim in gợi ý nhập của nó để đối chiếu.
2. Sáng ngày 3: chụp HUD và dock pha chuẩn bị ở hai khổ. **Mở cửa** ở 4x tới cao điểm, về 1x rồi chụp HUD ở hai khổ. Bấm pill pha rồi chụp danh sách pha ở hai khổ.
3. Sáng ngày 3, mỗi khổ:
   - Menu → bấm công tắc **Bán Nước cam** (cuộn tới Nước cam).
   - Mở Nhân viên, Nâng cấp.
   - Kho → **Gợi ý nhập tự động** (cuộn tới Cam).
   - Bấm **Nhập hàng**, thêm 1 gói Ly, bấm **Nhập hàng** lần nữa rồi chụp cả toast.
4. Sáng ngày 6, mỗi khổ: Menu → bấm công tắc **Bán Bánh ngọt**. Kho → **Gợi ý nhập tự động** → **Nhập hàng**. Bước này không chụp.
5. Báo cáo ngày 3 vừa mở, cuộn về đầu, cửa sổ không nới thêm. Báo cáo ngày 7 → **Xem tổng kết tuần**, cửa sổ nới cao cho vừa cả hộp.

Bước 3 và 4 in một dòng `playtest` cho mỗi bản và mỗi khổ. Dòng này ghi: công tắc có bật không, số gói và nhãn "gợi ý" của Cam, Bột bánh, Bơ, các toast "Đã nhập …".

Bản hiện tại phải đạt ba điều sau:

- Bật được công tắc.
- Gắn nhãn "gợi ý" cho Cam (ngày 3), Bột bánh và Bơ (ngày 6).
- Hiện đúng 1 toast mỗi lượt nhập.

Nếu thiếu một điều, lệnh in `!!`.

Lệnh tạo hai mươi bốn bảng JPEG chất lượng 75 trong `docs/reports/p24-review/` và ghi đè mỗi lần chạy. Trong tên file, `<w>` là `390` hoặc `1280`:

| File | Nội dung |
| --- | --- |
| `hud-prep-<w>-p24.jpg`, `hud-peak-<w>-p24.jpg` | HUD pha chuẩn bị và giờ cao điểm: dải chấm pha (P23) cạnh pill tên pha và "tới HH:MM" (P24); viền, bóng và chiều cao cụm Tiến độ. |
| `phases-<w>-p24.jpg` | Giờ cao điểm: dải chấm pha (P23) cạnh danh sách 4 pha kèm giờ mở từ pill (P24). |
| `dock-<w>-p24.jpg` | Dock: chiều cao nút, cỡ chữ nhãn, bóng và viền. |
| `menu-<w>-p24.jpg` | Menu, hàng Nước cam sau khi bấm công tắc: công tắc khóa và "Khóa" (P23) cạnh công tắc bật, "Thiếu Cam" và link "Mở Kho" (P24). |
| `panel-<w>-p24.jpg` | Bảng bên (Menu): bóng và viền khung. |
| `kho-<w>-p24.jpg` | Kho sau Gợi ý, hàng Cam: số ở ô nhập và nhãn "gợi ý" của mỗi bản. |
| `toast-<w>-p24.jpg` | Sau 2 lần Nhập hàng: câu "Đã nhập …" trong bảng (P23) cạnh toast gộp (P24). |
| `staff-<w>-p24.jpg`, `upgrades-<w>-p24.jpg` | Hàng đầu của Nhân viên và Nâng cấp: khung riêng nhiều dòng (P23) cạnh hàng chung một dòng meta (P24). |
| `report-<w>-p24.jpg` | Báo cáo ngày 3: dòng phụ, dải kết quả và nút chính. |
| `week1-<w>-p24.jpg` | Tổng kết tuần 1: viền và bóng hộp, tiêu đề, nút **Sang tuần 2**. |

Bảng trước/sau dùng trong [báo cáo P24](reports/p24-ui.md). Cảnh báo `!!` như [Ảnh trước/sau P23](#ảnh-trướcsau-p23). Nếu có `!!`, lệnh kết thúc với mã 1. Để chỉ chơi, in bảng ngày và gợi ý nhập, không mở server hay trình duyệt, chạy:

```sh
P24_SAVES_ONLY=1 node scripts/capture-p24.mjs
```

## Ảnh trước/sau P25

```sh
npm run media:p25
```

Lệnh build bản hiện tại, xuất P24 `5d33195` ra thư mục tạm và build nó. Lệnh mở `vite preview` cho bản hiện tại ở `MEDIA_PORT` (mặc định `$PORT`, rồi `4173`) và P24 ở cổng kế tiếp. Sau đó `scripts/capture-p25.mjs` chụp cả hai bản ở 390×844 và 1280×800.

Script chạy Chrome cài sẵn (`CHROME_PATH` hoặc chỗ cài thường gặp) để WebGL dùng GPU. Nhờ GPU, các khung 0,2 s chụp đúng giờ. Nếu không có Chrome, script dùng Chromium của Playwright. P24 khoanh nét đứt cam, P25 khoanh nét liền xanh. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `5d33195`.

1. Sim của mỗi bản chơi ván Vừa của chính nó tới ngày 7. Ván dùng seed `MEDIA_SEED >>> 0`, nhập hàng theo gợi ý, tự phục vụ, bật Nước cam từ ngày 3. Ván lưu ở sáng ngày 3 (chưa bật Nước cam, chưa có Cam) và báo cáo ngày 2. Ván cũng lưu ở báo cáo của ngày lên cấp đầu tiên và báo cáo ngày 7.
2. Ba save bậc là ván mới ở cấp quán cao nhất, mua qua sim tới bậc 1, 2 hoặc 3. Các nâng cấp được mua: `better_machine`, `grinder`, `pastry_case`, `big_counter`, `tables`, `plants`, `paintings`, `lights`. Bậc = `ceil(cấp / ceil(maxLevel / 3))`. Script in cấp và bậc đạt được của từng nâng cấp.
3. Mỗi khổ, lệnh chụp các màn sau:
   - Menu sáng ngày 3 → bấm công tắc **Bán Nước cam**. Đo chiều cao mọi dòng và số món thấy trọn khi danh sách ở đầu.
   - Mỗi save bậc: chụp cảnh với camera mặc định, rồi mở **Nâng cấp** (chờ atlas `tiers`).
   - Save bậc 1: mở **Nâng cấp**, ẩn bảng, bấm **Mua** rồi xác nhận Máy espresso cao cấp. Chụp ở 0, 0,2, 0,5 s và 1,5 s (lúc yên).
   - Báo cáo lên cấp: chụp 0,45 s sau khi confetti xuất hiện, rồi 2 s sau.
   - Báo cáo ngày 2 → **Ngày tiếp theo**: chụp dock.
4. Báo cáo ngày 7 → **Xem tổng kết tuần** ở 390 px, cửa sổ nới cao cho vừa cả hộp.

Cận cảnh 3D cắt quanh vật theo vị trí chiếu từ `getShopLayout` qua camera mặc định. Camera mặc định: góc 45°, nghiêng isometric, zoom 1, tâm sàn trong nhà. Ở 390 px, vật ra ngoài khung hẹp thì không được khoanh.

Lệnh tạo hai mươi mốt bảng JPEG chất lượng 75 trong `docs/reports/p25-review/` và ghi đè mỗi lần chạy. Trong tên file, `<w>` là `390` hoặc `1280`:

| File | Nội dung |
| --- | --- |
| `menu-<w>-p25.jpg` | Menu sau khi bấm công tắc Nước cam: công tắc và nút "Thiếu Cam"; ghi chú có chiều cao dòng và số món thấy trọn. |
| `upgrades-<w>-p25.jpg` | Nâng cấp: icon Máy espresso cao cấp ở P24 cấp 3 và P25 bậc 1/2/3, dòng "Bậc n/3". |
| `tier-pair-<w>-p25.jpg` | Icon Máy espresso cao cấp đặt cạnh máy espresso trong cảnh 3D của cùng save: P24 cấp 3, P25 bậc 1/2/3. |
| `scene-espresso-<w>-p25.jpg`, `scene-grinder-<w>-p25.jpg`, `scene-tables-<w>-p25.jpg`, `scene-decor-<w>-p25.jpg` | Cận cảnh máy espresso; máy xay và tủ bánh; bàn ghế; cây và đèn: P24 ở cấp của bậc 3, P25 bậc 1/2/3. |
| `fx-<w>-p25.jpg` | Máy espresso 0,2 s sau **Mua** ở P24 và 0 / 0,2 / 0,5 s ở P25; nhãn ghi phần điểm ảnh trong khung khác khung lúc yên (kênh màu lệch > 24). |
| `levelup-<w>-p25.jpg` | Báo cáo ngày lên cấp: dải P24, thẻ P25 lúc confetti đang bay và 2 s sau. |
| `dock-<w>-p25.jpg` | Dock sáng ngày 3: chấm "Mới" trên Menu khi Nước cam vừa mở. |
| `week1-390-p25.jpg` | Tổng kết tuần 1 ở 390 px: chân hộp và nút **Sang tuần 2**. |

Bảng trước/sau dùng trong [báo cáo P25](reports/p25-progression.md). Cảnh báo `!!` như [Ảnh trước/sau P23](#ảnh-trướcsau-p23), thêm các trường hợp sau:

- Dòng Menu ở 390 px cao quá 72 px (bán được) hay 96 px (thiếu hàng).
- Thiếu icon hay máy để ghép bảng `tier-pair`.
- Công tắc Nước cam không bật.
- Không có confetti, hoặc confetti còn sau 2 s.
- Không có chấm "Mới".
- Nút chân Tổng kết tuần bị cắt.

Nếu có `!!`, lệnh kết thúc với mã 1. Để chỉ chơi và in cấp, bậc của các save, chạy:

```sh
P25_SAVES_ONLY=1 node scripts/capture-p25.mjs
```

### Đo khung hình khi có hiệu ứng

```sh
npm run perf:frames
npm run perf:frames -- --fx
npm run perf:frames -- --scene dusk-rain
npm run perf:frames -- --scene noon-sunny
npm run perf:frames -- --scene tools-p31
npm run perf:frames -- --skip
```

`npm run perf:frames` đo 5 s sau mốc `cst:world` trên Main Menu. Lệnh liệt kê chunk confetti hay atlas `tiers` đã tải trong lúc đó, ở cột cuối. Cột này phải là `none`.

`--scene` nạp save ngày 2 do sim mỗi bản chơi ra (`SCENES` và `sceneSaves()` của `scripts/lib/saves.mjs`). Các cảnh:

- `dusk-rain`: 19:00 trời mưa.
- `noon-sunny`: 12:00 trời nắng.
- `tools-p31`: 12:00 trời nắng ở cấp quán 8 với Tháp cold brew và Lò nướng cấp 2. Bản không có hai công cụ này nhận cùng save và không mua gì.
- `gifts-dusk`: 19:00 trời nắng, quầy 6 m, đủ 9 món đồ khách tặng ở dạng 2 (#257). Bản chưa có phần này nhận cùng save và không vẽ món nào.
- `full-shop`: 12:00 trời nắng, cấp quán 10, mua đủ bàn, bàn ghế ở bậc 3 (#266).

Sau `cst:world`, lệnh bấm **Tiếp tục**, chờ 1,5 s rồi đo 5 s ngày đang chạy. Không dùng `--scene` chung với `--fx`.

`--skip` đo nút **Tua** (#132). Save là `skipState()` của `scripts/lib/saves.mjs`: ngày 2, 12:00 trời nắng, cao điểm, có pha chế, phục vụ và dọn dẹp, người chơi không còn việc. Sau `cst:world`, lệnh bấm **Tiếp tục**, chờ 1,5 s rồi bấm **Tua**. Lệnh đo từ cú bấm tới 1,5 s sau khi lớp phủ "Đang tua…" ẩn, tối đa 60 s. Bảng có thêm cột thời gian tua và task dài nhất. Headless Chrome chia khung theo bước vsync, nên ở đó task dài nhất là thời gian của khung chậm nhất. Mức của #132: ở hồ sơ CPU 4x không khung nào quá 50 ms. Không dùng `--skip` chung với `--fx` hay `--scene`.

`--fx` dựng save bằng sim của mỗi bản (như `media:p25`). Sau đó lệnh đo 3 s quanh từng hiệu ứng ở hồ sơ máy bàn và di động:

| Hiệu ứng | Cửa sổ đo |
| --- | --- |
| `upgrade` | Save bậc 1, mở **Nâng cấp**; 0,5 s sau khi cửa sổ bắt đầu, bấm **Mua** và xác nhận Máy espresso cao cấp. |
| `level-up` | Save báo cáo ngày lên cấp đầu tiên; cửa sổ bắt đầu khi bấm **Tiếp tục**, báo cáo mở cùng thẻ lên cấp và confetti. |

Mỗi dòng in p50, p95, khung dài nhất, số khung > 50 ms và long task. Số in ra là trung vị của `--runs` lượt, mặc định 3.

Chrome headless cấp khung theo bội số nhịp màn hình, thường 83 ms. Vì vậy p95 headless chỉ để so khoảng. Thêm `--headed` để có thời gian khung thật trong cửa sổ Chrome. `--base <ref>` đo cả bản đó, hai bản xen kẽ.

Lệnh giữ cùng lockfile với `measure-startup.mjs` (mục [Đo FPS](#đo-fps)). Lượt đo thứ hai chờ, không chạy song song.

## Ảnh P27

```sh
npm run media:p27
```

Lệnh build bản hiện tại, xuất P26 `d58350b` ra thư mục tạm và build nó. Lệnh mở `vite preview` cho bản hiện tại ở `MEDIA_PORT` (mặc định `$PORT`, rồi `4173`) và P26 ở cổng kế tiếp. Sau đó `scripts/capture-p27.mjs` chụp ở 390×844 và 1280×720 bằng Chromium headless. Mỗi khổ dùng một trình duyệt mới. Chỗ mới được khoanh đỏ. Nhãn đỏ chữ trắng luôn nằm trong khung ảnh. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `d58350b`.

1. Sim của mỗi bản chơi ván Vừa của chính nó, seed `MEDIA_SEED >>> 0`. Ván tuyển 1 pha chế và 1 phục vụ ngày 1, nhập hàng theo gợi ý, tự phục vụ.
   - Sáng ngày 3: nhận quà với ngày hôm qua của máy, nâng tiền lên ít nhất 3.000.000đ, lưu save sáng.
   - Sim lưu thêm save lúc 09:00 ngày 3.
   - Với P27, sim lưu save lúc khách VIP đầu tiên đang xếp hàng.
2. Hai save cấp quán 10:
   - Save thứ nhất chỉ mua Mở rộng diện tích cấp 1, có 12 Tem.
   - Save thứ hai mua Mở rộng diện tích, bàn, cây, tranh, đèn, máy espresso, quầy tới cấp tối đa. Save này cũng mua Biển neon, Kệ sách, Máy hát đĩa, Góc sofa tới cấp tối đa.
3. Mỗi khổ, trên save sáng của cả hai bản: chụp Main Menu, HUD và bảng Nhân viên (bấm **Đào tạo**). Trên bản hiện tại, lệnh chụp thêm các màn sau:
   - Bảng Việc lúc 09:00 (bấm **Thành tựu**).
   - Nâng cấp cuộn tới Máy hát đĩa.
   - Cảnh quán mở rộng.
   - Khách VIP. Ảnh VIP chờ camera dừng rồi phóng khoảng 2x vào khách VIP. Nếu ngôi sao ra ngoài khung, camera về góc mặc định. Ảnh được cắt sát ngôi sao.

Lệnh tạo mười bốn ảnh JPEG chất lượng 80 trong `docs/media/` và ghi đè mỗi lần chạy. Trong tên file, `<w>` là `390` hoặc `1280`:

| File | Nội dung |
| --- | --- |
| `menu-gift-<w>-p27.jpg` | Main Menu P26 cạnh P27: dòng "Quà ngày 2 đang chờ" dưới **Tiếp tục**. |
| `hud-tem-<w>-p27.jpg` | HUD P26 cạnh P27: chip Tem sau tiền trong cụm Tiến độ. |
| `staff-<w>-p27.jpg` | Nhân viên P26 cạnh P27: chip đặc điểm, "Cấp n/5 · KN", thanh KN, xác nhận Đào tạo tại chỗ. |
| `tasks-<w>-p27.jpg` | Việc ở đầu bảng và cuộn xuống: thẻ Quà hằng ngày, đơn đặc biệt, thành tựu đã sổ ra. |
| `upgrades-tem-<w>-p27.jpg` | Nâng cấp: giá Máy hát đĩa và Góc sofa có Tem, chip Tem trên HUD. |
| `expand-<w>-p27.jpg` | Quán mở rộng cấp 4 với camera mặc định: phòng bên, Biển neon, Kệ sách, Máy hát đĩa, Góc sofa (ở 390 px chỉ khoanh món nằm trong khung). |
| `vip-<w>-p27.jpg` | Cận cảnh khách VIP: ngôi sao trên bong bóng. |

Ảnh dùng trong [báo cáo P27](reports/p27-retention.md). Lệnh in `!!` trong các trường hợp sau:

- Một nhãn không có gì để khoanh.
- Vòng khoanh dưới 60% nằm trong khung.
- Nhãn không còn chỗ trống.
- Bảng Việc thiếu thẻ quà, đơn đặc biệt hay thành tựu.

Nếu có `!!`, lệnh kết thúc với mã 1. Để chỉ chơi và in các save, chạy:

```sh
P27_SAVES_ONLY=1 node scripts/capture-p27.mjs
```

Để chỉ chụp một khổ (lệnh ngắn hơn), chạy `P27_WIDTHS=390 npm run media:p27`.

## Kịch bản chụp

Từ P29, mỗi đợt chụp là một **kịch bản**. Kịch bản là một file dữ liệu ngắn `scripts/scenarios/<id>.mjs`: save nào, chụp gì, bảng nào. `scripts/capture.mjs` làm phần còn lại theo thứ tự:

1. Build và mở bản gốc.
2. Chơi save bằng sim của từng bản.
3. Mở Chrome trên GPU, nạp save qua **Tiếp tục**, chờ cảnh.
4. Chụp, vẽ bảng có khoanh và chú thích, in `ok <file> <kB>`.
5. Kết thúc với mã 1 khi có `!!`.

```sh
npm run media -- --scenario p30            # build rồi chụp kịch bản p30 (= npm run media:p30)
node scripts/capture.mjs p29 --only coin,dusk   # không build; chỉ các bước có tag coin hoặc dusk
node scripts/capture.mjs p30 --saves-only  # chỉ chơi và in save, không mở server hay trình duyệt
node scripts/capture.mjs p30 --out /tmp/p30 --base abc1234 --headed
```

| Cờ | Tác dụng |
| --- | --- |
| `--only a,b` | Chỉ chạy các bước có tag `a` hoặc `b` (bước không tag luôn chạy); kịch bản có thể đặt biến môi trường tương đương (`P29_ONLY`). |
| `--saves-only` | Chơi save của bản hiện tại, in tóm tắt rồi dừng (`P29_SAVES_ONLY=1`, `P30_SAVES_ONLY=1`, `P31_SAVES_ONLY=1`). |
| `--out <dir>` | Ghi ảnh vào thư mục khác (so hai lần chạy). |
| `--base <ref>` | Commit "trước" thay cho commit kịch bản ghi. |
| `--headed` | Mở cửa sổ Chrome (`MEDIA_HEADED=1`). |

Một kịch bản xuất `default { id, out, base, tags, saves(mods, { isBase, only }), steps }`:

- `saves()` nhận module sim của bản (`stateMod`, `sim`, `orders`, `save`, `menu`, nạp qua vite). Hàm trả `{ saves: { <tên>: { key, text } }, info }`. Các hàm chơi ván nằm ở `scripts/lib/saves.mjs`: `playToScene`, `playToLevelUp`, `playToReport`, `openNextMorning`, `saveText`, `loadSave`. Kịch bản chỉ sửa state (đặt `speed`, `shopLevel`, kiên nhẫn khách…) rồi gọi `saveText`.
- `steps` chạy theo thứ tự. Bốn loại bước:

| Bước | Trường | Kết quả |
| --- | --- | --- |
| `shot` | `shot` (kiểu), `build` (`cur`/`base`), `save`, `viewport`, `dpr`, `quality`, `speed`, `opts`, `errors: true` để gom lỗi console, `from: 'base'` để nạp save của bản kia | Một ảnh `png` (Buffer) hay `file` cùng số đo |
| `pair` | như `shot`, chụp bản hiện tại (`after`) rồi bản gốc (`before`) cùng số giây sau Tiếp tục, cùng điểm camera; `need(after)` quyết định có chụp bản gốc không | `{ after, before }` |
| `board` | `file`, `width`, `fit`, `rows` (mảng hay hàm của ctx), `notes`, `when` | JPEG ghép: mỗi hàng có `crop`, `dpr`, `clampRings`, `panels` (`png`/`jpeg`, `title`, `caption`, `boxes`); chuỗi `title`/`caption` thay `{head}`, `{after.clock}`… theo ctx |
| `check` | `run(ctx)` | Tuỳ ý; `ctx.evaluate(fn, arg)` chạy một hàm trên trang trống (đo độ sáng khung…) |

  Mỗi bước có thể thêm `id` (kết quả vào `ctx.results[id]`), `tags`, `relaunch: true` (mở trình duyệt mới trước bước). Bước cũng có thể thêm `log(r, ctx)` (dòng tiến độ) và `check(r, ctx)` (chuỗi `!!`).

- Kiểu shot (`scripts/lib/shots.mjs`), mỗi kiểu kèm hook trang riêng (`scripts/lib/probes.mjs`):

| Kiểu | Chụp gì | `opts` |
| --- | --- | --- |
| `scene` | Quán đang chạy sau `settleMs`; đọc đồng hồ HUD và ánh sáng | `settleMs`, `file` (JPEG) |
| `emote` (cặp) | Chờ đồng hồ HUD chạy (cảnh báo nếu đứng 15 s), chờ biểu cảm `emote` hiện (với `mood` + `marks`: chỉ trên mặt đúng tâm trạng), giữ đồng hồ trang ở khung đó, camera phóng quanh nó; bản gốc chụp khi HUD tới cùng giờ | `emote`, `waitMs`, `ppm`, `scan` (màu biểu cảm, đồng phục), `marks` (`faceMarks(rig)`), `mood`, `popFrames` |
| `team` (cặp) | Đội mặc đồng phục, khoanh từng người; bản gốc lấy người gần nhất mỗi chỗ | `settleMs`, `ppm`, `scan` |
| `panel` | Mở bảng dock, cuộn (`'end'`, `{ into }`, `{ top, text, fallback }`), đo khung (`box.union`, `box.section`), đọc DOM (`read`) | `panel`, `scroll`, `box`, `read` |
| `toast` (cặp) | Chờ toast khớp `match` | `match`, `waitMs` |
| `coin` | Dừng đồng hồ trang ở khung xu hiện, chạy từng khung tới các tuổi | `ages`, `fps`, `ppm`, `waitMs` |
| `dusk` | Cảnh chạng vạng: ánh sáng, vũng sáng, bóng một vật bên đường | `settleMs`, `shadow` |
| `levelup` | Thẻ Lên cấp của Daily Report, khoanh, ghi `file` | `file`, `settleMs` |
| `report` | Daily Report lúc vừa hiện, còn nguyên toast: khung thẻ kết quả, thẻ gợi ý, nút chính, toast đè thân báo cáo, chiều cao thân (#164, #161) | `waitMs`, `settleMs` |
| `close` | Quán đang chạy, camera phóng quanh `focus`; ghi `file` (JPEG), không có `file` thì trả PNG cho bảng | `focus`, `ppm`, `settleMs`, `file` |
| `clock` | Đồng hồ HUD lúc cảnh sẵn sàng và sau `waitMs` (save cũ còn chạy không) | `waitMs` |
| `machines` (cặp) | Quầy sau cận cảnh: camera phóng quanh `focus`, đo khung trên màn của máy đứng ở từng x của `spots`; bản gốc chụp cùng điểm | `focus`, `ppm`, `spots`, `settleMs` |

Để tạo đợt chụp mới:

1. Chép `scripts/scenarios/p30.mjs` làm mẫu.
2. Giữ lại các bước cần, đổi save và chú thích.
3. Nếu thiếu kiểu shot, thêm vào `scripts/lib/shots.mjs` một hàm `(page, t0, opts)`. Không viết `capture-pNN.mjs` mới.

`tests/scripts/capture.test.ts` kiểm mọi kịch bản nạp được và chỉ dùng kiểu shot có thật.

## Ảnh #164 và #161

```sh
npm run media -- --scenario r164
```

Kịch bản: `scripts/scenarios/r164.mjs`. Bảng so bản gốc `1768559` (v0.54.0) với bản hiện tại ở 390×664, cỡ iPhone 13 có thanh trình duyệt.

1. Sim của mỗi bản chơi ngày 1 tới 18:30. Ván dùng seed `MEDIA_SEED >>> 0` và tuyển 1 pha chế, 1 phục vụ.
2. Lệnh đặt cà phê hạt còn 104 g và tốc độ 4x. Hàng sắp hết rồi hết trước giờ đóng cửa, nên có toast cảnh báo và toast lỗi không tự tắt.
3. Lệnh nạp save qua **Tiếp tục** và chờ Daily Report hiện, khoảng 12 s.
4. Lệnh chụp màn đầu, chưa cuộn. Chú thích ghi màn đầu có thẻ kết quả, thẻ gợi ý, nút chính không, số toast đè thân báo cáo và chiều cao thân.

Bản hiện tại phải có đủ ba khối trên màn đầu và không toast nào đè thân báo cáo. Nếu sai, lệnh in `!!` và kết thúc với mã 1.

Ảnh JPEG: `docs/media/r164/report-390-before-after-r164.jpg`, bị ghi đè mỗi lần chạy.

## Ảnh #264: nhân vật có khuỷu tay và đầu gối

```sh
npm run media -- --scenario r264 --out /tmp/body-shots
```

Kịch bản: `scripts/scenarios/r264.mjs`. Bảng so bản gốc `f5a903a` (v0.61.4) với bản hiện tại ở 390×844 và 1440×900.

- `shop`: cả quán lúc 12:00.
- `dusk`: cả quán lúc 19:30.
- `near`: khung gần ở bàn và ở quầy, chỉ ở 1440×900.

Mỗi bản chạy save của chính nó nên vị trí khách khác nhau. Ảnh không nằm trong repo.

## Ảnh #264: bóng và ánh sáng

```sh
npm run media -- --scenario light --base a34d898 --out /tmp/light-shots
```

Kịch bản: `scripts/scenarios/light.mjs`. Lệnh chụp bản gốc và bản hiện tại ở 390×844 và 1440×900, mức Vừa, Thấp và Cao.

- `whole`: cả quán. `close`: khung gần ở bàn và quầy.
- Giờ chụp: 12:00, 18:45, 21:00 trời nắng; 12:00 và 17:00 trời mưa.
- Để chụp ít hơn, thêm `--only` với một nhãn, ví dụ `--only medium`.

Tên file: `<khung>-<giờ>-<thời tiết>-<mức>-<màn>-<before|after>.jpg`. Ảnh không nằm trong repo.

## Ảnh #266: ghế Blender

```sh
npm run media -- --scenario r266 --base 06391c8 --out /tmp/chair-shots
```

Kịch bản: `scripts/scenarios/r266.mjs`. Lệnh chụp bản gốc và bản hiện tại ở mức Vừa, lúc 12:00 và 18:45, ở 390×844, 768×1024 và 1440×900.

- `whole`: cả quán, khoảng cách chơi bình thường.
- `close`: khung gần ở một bàn có khách mang ba lô đang ngồi.
- `tiers`: khung gần với ghế bậc 2 và bậc 3, chỉ ở 1440×900.
- `cost`: không chụp ảnh. Bước này in số tam giác và draw call mỗi khung, cho cảnh trưa và cho quán đủ bàn. Cảnh trưa trên 150.000 tam giác thì lệnh in `!!`.

Bản hiện tại chỉ được chụp sau mark `cst:models`, tức khi ghế Blender đã vào cảnh. Ảnh không nằm trong repo.

## Ảnh #266: tóc và máy pha Blender

```sh
npm run media -- --scenario r266b --base 76456dd --out /tmp/blender2-shots
```

Kịch bản: `scripts/scenarios/r266b.mjs`. Lệnh chụp bản gốc và bản hiện tại ở 360×800, 390×844, 768×1024 và 1440×900. Cả lệnh chạy khoảng 4 phút.

- `whole`: cả quán, khoảng cách chơi bình thường, lúc 12:00 và 18:45.
- `hair`: khung gần ở hai bàn có đủ bốn kiểu tóc.
- `machine`: khung gần ở máy pha đang chạy.
- `others`: máy pha cạnh máy pha nhanh, ở mức Vừa và mức Thấp, chỉ ở 1440×900.
- `levels`: máy pha ở bốn bậc, không có người, chỉ ở 390×844 và 1440×900.

Để đếm tam giác và draw call, chạy kịch bản `r266` với `--only cost`.

## Ảnh P29

```sh
MEDIA_PORT=4200 npm run media:p29
```

Kịch bản: `scripts/scenarios/p29.mjs`. Lệnh build bản hiện tại, mở `vite preview` ở `MEDIA_PORT` (mặc định `$PORT`, rồi `4173`), rồi chụp bằng Chrome headless. Hai bảng trước/sau xuất bản gốc `774be34` ra thư mục tạm, build và mở ở cổng kế tiếp. Chỗ đổi được khoanh đỏ, chú thích xuống dòng trong ảnh. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `774be34`.

1. Sim của mỗi bản chơi ván Vừa hết ngày 1. Ván dùng seed `MEDIA_SEED >>> 0`, tuyển 1 pha chế và 1 phục vụ ngày 1, tự phục vụ.
   - Sau đó sim mở ngày 2 với thời tiết của ảnh và chơi tới giờ của ảnh.
   - Save báo cáo lấy ngày lên cấp đầu tiên.
   - Save nạp qua **Tiếp tục** và game chạy 1x, nên HUD trong ảnh chạy trước giờ đặt vài phút.
2. Lệnh chụp mọi tổ hợp của các giá trị sau, mỗi ảnh chờ 2,5 s:
   - Khổ: 390×844 và 1280×800.
   - Giờ: 07:00, 12:00, 19:30.
   - Trời: nắng và mưa.
   - Mức: Cao và Thấp.

   Lệnh in giờ HUD và tổng sáng của từng ảnh.
3. Bảng ba giờ: ba ảnh nắng, Cao, 1280 cạnh nhau. Mỗi khung có nhãn giờ và cường độ nắng, trời, hướng nắng.
4. 12:00 nắng, Cao, 1280: chờ một đồng xu hiện rồi dừng đồng hồ trang. Lệnh chạy từng 1/60 s tới tuổi xu của từng khung, camera phóng quanh xu.
5. 19:30 nắng, Cao, 1280 ở cả hai bản: khoanh ba chỗ sau:
   - (1) vũng sáng dưới đèn quán.
   - (2) vùng tối đi nhiều nhất.
   - (3) một cây hay cột đèn bên đường cùng bóng của nó.

   Chú thích ghi số vũng sáng, tổng sáng và độ sáng vùng khoanh. Chú thích cũng ghi độ cao mặt trời và chiều dài bóng.
6. Báo cáo ngày lên cấp ở 390×844, mức Cao: khoanh thẻ Lên cấp.

Ảnh JPEG nằm trong `docs/media/p29/` và bị ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `scene-<giờ>-<thời tiết>-<mức>-<khổ>-p29.jpg` | 24 ảnh cảnh, ví dụ `scene-1930-rainy-high-390-p29.jpg`. |
| `hours-sunny-high-1280-p29.jpg` | 07:00, 12:00, 19:30 nắng, Cao, 1280 cạnh nhau. |
| `coin-before-after-p29.jpg` | Một đồng xu của `774be34`, rồi một đồng xu của bản hiện tại lúc 0,25, 0,6 và 0,85 s. |
| `dusk-sunny-high-before-after-p29.jpg` | 19:30 nắng, Cao: `774be34` cạnh bản hiện tại, ba vòng khoanh đánh số. |
| `levelup-390-p29.jpg` | Thẻ Lên cấp của Daily Report. |

Ảnh dùng trong [báo cáo P29](reports/p29-juice-lighting.md). Lệnh in `!!` khi không có đồng xu, thẻ Lên cấp, vũng sáng hay bóng cây bên đường để khoanh. Nếu có `!!`, lệnh kết thúc với mã 1.

| Lệnh | Việc |
| --- | --- |
| `P29_ONLY=coin npm run media:p29` (hay `node scripts/capture.mjs p29 --only coin`) | Chỉ chụp bảng đồng xu; tag: `scenes`, `coin`, `dusk`, `levelup`. |
| `P29_ONLY=dusk npm run media:p29` | Chỉ chụp bảng 19:30 trước/sau. |
| `P29_SAVES_ONLY=1 node scripts/capture.mjs p29` | Chỉ chơi và in các save, không mở server hay trình duyệt. |

## Ảnh P30

```sh
MEDIA_PORT=4200 npm run media:p30
```

Kịch bản: `scripts/scenarios/p30.mjs`. Lệnh build bản hiện tại, xuất bản gốc `9f662fd` ra thư mục tạm và build nó. Lệnh mở hai bản bằng `vite preview` ở `MEDIA_PORT` và cổng kế tiếp. Sau đó lệnh chụp trước/sau bằng Chrome headless trên GPU. Không cần `MEDIA_HEADED=1` nữa: chỉ Chromium của Playwright, vẽ bằng CPU, mới thiếu khung. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `9f662fd`.

1. Sim của mỗi bản chơi save trưa ngày 2 như `media:p29` (cùng seed). Sau đó sim sửa giống nhau ở hai bản:
   - Mọi order đang mở thành sẵn sàng (tim).
   - Khách đang chờ còn 30% kiên nhẫn (giọt mồ hôi).
   - Nguyên liệu món của một khách đang xếp hàng về 0 (đám mây).
   - Cấp quán 5 với bộ latte (đội).
   - Lúc mở cửa ngày 3 (toast).
   - Sáng ngày 4 với cấp quán 3 và bộ bạc hà (hai bảng).
2. Biểu cảm: tim và mây ở tốc độ x4, giọt mồ hôi ở x1.
   - Sau **Tiếp tục**, kịch bản chờ đồng hồ HUD chạy. Nếu đồng hồ đứng 15 s, kịch bản in `!!`.
   - Kịch bản chờ biểu cảm hiện, tối đa 40 s theo giờ thật.
   - Đám mây chỉ được nhận khi mặt khách dưới nó là mặt buồn. Kịch bản so với dấu mặt `faceMarks` của rig bản hiện tại.
   - Khi thấy biểu cảm, kịch bản giữ đồng hồ trang ở khung đó. Kịch bản đẩy vài khung 1/60 s cho tim hay mây nở, phóng camera, vẽ một khung rồi chụp.
   - Bản gốc chạy theo giờ thật và chụp khi đồng hồ HUD tới giờ của ảnh bản hiện tại. Nếu 30 s không tới, kịch bản in `!!`.
   - Camera ở cùng điểm, cùng vòng khoanh. Vòng của đám mây khoanh cả mặt buồn.
3. Toast (x4): bản hiện tại chờ toast khách quen tối đa 40 s theo giờ thật. Bản gốc chụp cùng số giây sau **Tiếp tục**.
4. Nạp save trưa ngày 2 của bản gốc (save v3 của P29) vào bản hiện tại, chờ 4 s. Đồng hồ phải chạy. Không được có lỗi console hay request lỗi nào mà save của chính bản hiện tại không có.

Ảnh JPEG nằm trong `docs/reports/p30-characters/` và bị ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `emotes-before-after-p30.jpg` | Tim, giọt mồ hôi, đám mây trên khách, 1280×800, mức Cao. |
| `uniform-latte-before-after-p30.jpg` | Đội mặc bộ latte (cấp quán 5), khoanh từng người. |
| `uniform-picker-390-before-after-p30.jpg` | Mục Đồng phục của bảng Nhân viên ở 390×844: đang mặc, mở, khoá. |
| `regulars-390-before-after-p30.jpg` | Thẻ Khách quen của bảng Việc và toast khách quen ghé, 390×844. |

Trước khi mở trình duyệt, kịch bản nạp lại save đám mây và chạy nó trong Node ở x4, theo khung 60 fps. Phần này là `cloudCheck`, có test trong `tests/scripts/p30-cloud.test.ts`. Dấu mặt `faceMarks`/`matchMood` ở `scripts/lib/probes.mjs` cũng có test trong file đó. Dòng tóm tắt save ghi giờ khách bỏ đi (`sim: walk-out at 12:05`).

Ảnh dùng trong [báo cáo P30](reports/p30-characters.md). Lệnh in `!!` trong các trường hợp sau:

- Biểu cảm, đội, mục Đồng phục, thẻ hay toast không hiện.
- Sim không cho ai bỏ đi ở save đám mây.
- Ảnh đám mây không có mặt buồn.
- Đồng hồ HUD của bản gốc không tới giờ của ảnh.
- Save cũ nạp lỗi.

Nếu có `!!`, lệnh kết thúc với mã 1 và dòng cuối ghi các phần bị `!!`. Chạy lại tới khi sạch rồi mới dùng ảnh.

Nếu biểu cảm không hiện, dòng `!!` ghi các số sau:

- Đồng hồ HUD đầu và cuối lượt chờ.
- Số khung trang đã vẽ.
- Số lần biểu cảm hiện rồi mất trước lúc chụp.
- Số lần mây hiện trên mặt không buồn.

Cách shot `emote` giữ đồng hồ trang:

1. Scan thấy biểu cảm.
2. Shot **giữ đồng hồ trang** ở khung đó (`clockHooks` trong `scripts/lib/probes.mjs`): `performance.now` đứng, `requestAnimationFrame` xếp hàng.
3. Shot chạy thêm vài khung 1/60 s cho tim hay mây nở hết.
4. Shot phóng camera, vẽ đúng một khung rồi chụp.
5. Shot thả đồng hồ.

Nhờ vậy đám mây cũng chụp được, dù khách bỏ đi ngay sau đó. Kết quả không còn phụ thuộc tốc độ máy. Dòng tiến độ của mây ghi mặt dưới nó ở cả hai bản (`faces: sad (9f662fd: neutral)`).

| Lệnh | Việc |
| --- | --- |
| `P30_SAVES_ONLY=1 node scripts/capture.mjs p30` | Chỉ chơi và in tóm tắt save của bản hiện tại (gồm kiểm save đám mây), không mở server hay trình duyệt; có `!!` thì mã 1. |

## Ảnh P31

```sh
MEDIA_PORT=4200 npm run media -- --scenario p31
```

Kịch bản: `scripts/scenarios/p31.mjs`. Lệnh build bản hiện tại, xuất bản gốc `fe1fe8e` (v0.11.0) ra thư mục tạm và build nó. Lệnh mở hai bản bằng `vite preview` ở `MEDIA_PORT` và cổng kế tiếp. Sau đó lệnh chụp bằng Chrome headless trên GPU. Yêu cầu giống `npm run media` (không cần ffmpeg), thêm lịch sử git tới `fe1fe8e`.

1. Sim của mỗi bản chơi save trưa ngày 2 như `media:p29` (cùng seed). Sim đặt cấp quán 8 và 50.000.000 đ.
   - Bản hiện tại thêm hai save mua Tháp cold brew và Lò nướng. Save bậc 1 mua 1 cấp, save bậc 2 mua 2 cấp.
   - Bản gốc không có hai công cụ này, nên ba save của nó giống nhau.
2. Nâng cấp ở 390×844 và 1280×800, cuộn tới hàng Máy rửa ly. Ba ảnh: bản gốc, bản hiện tại chưa mua, bản hiện tại đã mua bậc 2. Ảnh bậc 2 có icon bậc 2 và dòng "Bậc 2/2". Lệnh khoanh hai hàng công cụ mới.
3. Menu ở 390×844 và 1280×800, cuộn tới hàng Bánh ngọt. Ba ảnh:
   - Bản gốc.
   - Bản hiện tại chưa mua: nhãn "Cần Tháp cold brew", "Cần Lò nướng", công tắc khoá.
   - Bản hiện tại đã mua bậc 1: hai món tự bật.
4. Quầy sau ở 1280×800, mức Cao.
   - Trước khi chụp, lệnh ẩn ba đèn thả trên quầy trước, chỉ trong ảnh (`clearBox` của `scripts/lib/shots.mjs`).
   - Camera hai bản phóng quanh điểm giữa lò và tháp (240 px mỗi mét). Sau đó camera cận cảnh từng máy (600 px mỗi mét).
   - Ảnh bản gốc và bậc 1 khoanh cả máy. Ảnh bậc 2 khoanh phần thêm: bục thép, khay bánh quy trên lò, ly cold brew trước tháp.
   - Hai công cụ có tối đa 2 cấp, không có cấp thưởng, nên không có bậc 3.
5. Nạp save trưa ngày 2 của bản gốc (save v3) vào bản hiện tại, chờ 4 s. Đồng hồ phải chạy. Không được có lỗi console hay request lỗi nào mà save của chính bản hiện tại không có. Lệnh in mọi request lỗi kèm URL, của bản hiện tại và của bản gốc trên save của nó.

Ảnh JPEG nằm trong `docs/reports/p31-equipment/` và bị ghi đè mỗi lần chạy:

| File | Nội dung |
| --- | --- |
| `upgrades-lv8-before-after-p31.jpg` | Cuối nhóm Dụng cụ của Nâng cấp ở cấp 8: trước, chưa mua, bậc 2; 390 và 1280. |
| `menu-cold-brew-before-after-p31.jpg` | Hàng Cold brew và Bánh quy sô-cô-la của Menu: trước, chưa mua, đã mua; 390 và 1280. |
| `back-counter-before-after-p31.jpg` | Quầy sau 1280: bản gốc, bậc 1, bậc 2; hàng đầu cả hai máy, hai hàng sau cận cảnh lò và tháp. |

Ảnh dùng trong [báo cáo P31](reports/p31-equipment.md). Lệnh in `!!` và trả mã 1 trong các trường hợp sau:

- Nâng cấp thiếu hàng công cụ, hoặc hàng bậc 2 không ghi "Bậc 2/2".
- Hàng Cold brew không có nhãn "Cần Tháp cold brew" trước lúc mua.
- Hai món không bật sau khi mua.
- Quầy sau thiếu tháp hay lò.
- Không ẩn được đèn thả nào.
- Bản gốc có máy ở chỗ đó.
- Save cũ nạp lỗi.

| Lệnh | Việc |
| --- | --- |
| `node scripts/capture.mjs p31 --only menu` | Chỉ chụp bảng Menu; tag: `compat`, `upgrades`, `menu`, `counter`. |
| `npm run perf:frames -- --base fe1fe8e --runs 5 --headed --scene tools-p31` | Đo khung hình cảnh có tháp và lò bậc 2 so với bản gốc ([Đo khung hình khi có hiệu ứng](#đo-khung-hình-khi-có-hiệu-ứng)). |
| `P31_SAVES_ONLY=1 node scripts/capture.mjs p31` | Chỉ chơi và in tóm tắt save của bản hiện tại, không mở server hay trình duyệt. |

## Ảnh E-17 (Phong cách quán)

```sh
npm run media -- --scenario e17
```

Kịch bản: `scripts/scenarios/e17.mjs`, không có bản gốc. Sim chơi save trưa ngày 2, trời nắng, như `media:p29` (cùng seed). Mỗi save được cho 2.000.000.000 đ và 400 Tem. Save mở khóa các phong cách cần thử thách bằng `unlockStyle`, rồi mua đủ 4 ô bằng `buy_style`. Bảng giá xem [báo cáo E-17](reports/e17-shop-style.md). Mỗi save chụp một ảnh cảnh 1280×800 ở mức Cao, bằng kiểu shot `scene`. Yêu cầu giống `npm run media` (không cần ffmpeg).

Ảnh JPEG nằm trong `docs/media/e17/` và bị ghi đè mỗi lần chạy:

| File | Tường | Sàn | Biển | Mái hiên |
| --- | --- | --- | --- | --- |
| `style-mint-1280-e17.jpg` | `wall_mint` | `floor_tile` | `sign_chalk` | `awning_mint` |
| `style-brick-1280-e17.jpg` | `wall_brick` | `floor_terrazzo` | `sign_neon` | `awning_navy` |
| `style-royal-1280-e17.jpg` | `wall_mural` | `floor_marble` | `sign_brass` | `awning_royal` |

Lệnh in `!!` và trả mã 1 khi không ghi được ảnh. Nếu sim từ chối mua một phong cách, lệnh dừng ngay khi chơi save. `--only mint,brick,royal` chụp một phần. `E17_SAVES_ONLY=1` (hoặc `--saves-only`) chỉ chơi save rồi dừng.

## Tùy chọn

| Biến | Mặc định | Tác dụng |
| --- | --- | --- |
| `MEDIA_SEED` | `1760400000000` | Giá trị `Date.now()` cố định trong trang, quyết định seed của ván mới. |
| `MEDIA_PORT` | `4173` | Cổng của `vite preview` cho bản hiện tại; bản P18 dùng cổng kế tiếp. |
| `MEDIA_HEADED` | (trống) | `1` để mở cửa sổ Chrome thật thay vì headless (headless cũng đã dùng GPU). |
| `CHROME_PATH` | (trống) | Đường dẫn Chrome/Chromium cho mọi script; trống thì tìm ở các chỗ cài quen thuộc, rồi kênh `chrome` của Playwright. |
| `MEDIA_GPU` | (trống) | `require`: lệnh dừng khi WebGL chạy bằng phần mềm; `any`: `perf:frames` và `measure-startup` vẫn đo dù vậy. |
| `PERF_LOCK_WAIT_S` | `1800` | Số giây `perf:frames`/`measure-startup` chờ lượt đo khác xong; `0` để từ chối ngay. |
| `P20_BASE` | `96030ca` | Commit "trước" mà `npm run media:p20` so với bản hiện tại. |
| `P21_BASE` | `77c8387` | Commit "trước" mà `npm run media:p21` so với bản hiện tại. |
| `P21_SEED` | `12345` | Seed của tuần mà `npm run media:p21` chơi để dựng ván. |
| `P21_WEEK_ONLY` | (trống) | `1` để `scripts/capture-p21.mjs` chỉ in bảng tuần rồi dừng. |
| `P22_BASE` | `f720b6f` | Commit "trước" mà `npm run media:p22` so với bản hiện tại. |
| `P22_SEED` | seed của `review:p22` | Seed của tuần mà `npm run media:p22` dựng ván ngày 2. |
| `P23_BASE` | `f9508d8` | Commit "trước" mà `npm run media:p23` so với bản hiện tại. |
| `P23_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p23` chơi trên sim mỗi bản. |
| `P23_SAVES_ONLY` | (trống) | `1` để `scripts/capture-p23.mjs` chỉ chơi ván, in bảng ngày rồi dừng. |
| `P24_BASE` | `3a08fe2` | Commit "trước" mà `npm run media:p24` so với bản hiện tại. |
| `P24_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p24` chơi trên sim mỗi bản. |
| `P24_SAVES_ONLY` | (trống) | `1` để `scripts/capture-p24.mjs` chỉ chơi ván, in bảng ngày và gợi ý nhập rồi dừng. |
| `P25_BASE` | `5d33195` | Commit "trước" mà `npm run media:p25` so với bản hiện tại. |
| `P25_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p25` chơi trên sim mỗi bản. |
| `P25_SAVES_ONLY` | (trống) | `1` để `scripts/capture-p25.mjs` chỉ chơi ván, in cấp và bậc của các save rồi dừng. |
| `P27_BASE` | `d58350b` | Commit "trước" mà `npm run media:p27` so với bản hiện tại. |
| `P27_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p27` chơi trên sim mỗi bản. |
| `P27_SAVES_ONLY` | (trống) | `1` để `scripts/capture-p27.mjs` chỉ chơi ván, in các save rồi dừng. |
| `P27_WIDTHS` | `390,1280` | Khổ mà `npm run media:p27` chụp. |
| `P29_BASE` | `774be34` | Commit "trước" của bảng đồng xu và bảng 19:30 trong `npm run media:p29`. |
| `P29_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p29` chơi trên sim mỗi bản. |
| `P29_ONLY` | (trống) | `coin` hoặc `dusk` để `npm run media:p29` chỉ chụp một bảng trước/sau. |
| `P29_SAVES_ONLY` | (trống) | `1` để kịch bản p29 chỉ chơi ván, in các save rồi dừng (`--saves-only`). |
| `P30_BASE` | `9f662fd` | Commit "trước" mà `npm run media:p30` so với bản hiện tại. |
| `P30_SEED` | `MEDIA_SEED >>> 0` | Seed của ván mà `npm run media:p30` chơi trên sim mỗi bản. |
| `P30_SAVES_ONLY` | (trống) | `1` để kịch bản p30 chỉ chơi ván, in tóm tắt save rồi dừng (`--saves-only`). |
| `MEDIA_CHROMIUM` | (trống) | `1` để mọi script dùng Chromium headless shell của Playwright (WebGL bằng CPU) thay cho Chrome cài sẵn, ví dụ để lặp lại một lượt chạy cũ. |

Ví dụ: `MEDIA_HEADED=1 npm run media`.

Seed cố định, nhưng sim chạy theo khung hình thật. Vì vậy đám đông và số liệu có thể lệch nhẹ giữa các lần chạy.

## Lỗi hay gặp

| Triệu chứng | Cách xử lý |
| --- | --- |
| `Cannot find package 'playwright'` | Chạy `npm ci`. |
| `Executable doesn't exist` | Không có Chrome cài sẵn và chưa có Chromium của Playwright: cài Google Chrome (hoặc đặt `CHROME_PATH`), hoặc `npx playwright install chromium` (vẽ bằng CPU). |
| `!! WebGL chạy bằng CPU (SwiftShader)` | Script không tìm thấy Chrome nên dùng Chromium của Playwright: cài Google Chrome hoặc đặt `CHROME_PATH`; ảnh và số đo của lượt đó không dùng. Có Chrome mà vẫn `!!`: máy không có GPU dùng được. |
| `another measurement is running: pid …` | Một lượt `perf:frames`/`measure-startup` khác đang chạy; chờ nó xong (lệnh tự chờ tới `PERF_LOCK_WAIT_S`). Lock của tiến trình đã thoát được lấy lại tự động. |
| `port 4190 is one fetch refuses` | Cổng nằm trong danh sách cổng cấm của `fetch` (4045, 4190, 5060, 6000…); đặt `MEDIA_PORT=4200`. |
| `git archive d643d89 failed` hoặc `git show d643d89:docs/media/… failed` | Bản clone nông thiếu commit P18; chạy `git fetch --unshallow`. |
| `vite build of d643d89 failed` | `node_modules` hiện tại không build được bản P18; chạy `npm ci` rồi thử lại. |
| `!! kho-390-p18-p19.png: P19 still has content past the panel edge` | Bảng Kho lại tràn ngang; chạy `npm run layout` để biết phần tử nào. |
| `no three.js camera seen on #scene` | Three.js không còn gọi `__THREE_DEVTOOLS__`; sửa `observeThree()` trong `scripts/lib/capture.mjs`. |
| `vite preview exited (port 4173 busy?)` | Tắt server đang dùng cổng (cả cổng kế tiếp) hoặc đặt `MEDIA_PORT=4200`. |
| Hết thời gian chờ báo cáo, hình giật, đồng hồ game đứng | Xem dòng `browser: … WebGL: …` đầu lượt: `SwiftShader` là đang vẽ bằng CPU; cài Chrome hoặc đặt `CHROME_PATH`. |
| Hết thời gian chờ một nút hay `[data-…]` | Giao diện đã đổi nhãn hoặc thuộc tính; sửa selector trong `scripts/capture-media.mjs`. Script bấm nút theo nhãn (**Ván mới**, **Bắt đầu ngày 1**, `Thêm 1 gói <nguyên liệu>`), bảng theo `.dock [data-panel]`, và nút theo `data-action`, `data-speed`, `data-tab`. |
| `npm run media:p20` cảnh báo `!!` hoặc thiếu khung | Giao diện P20 đã đổi; sửa selector đo trong `scripts/capture-p20.mjs` (`.hud-level`, `.dock-sep`, `.mission`, `.item.is-locked`, `[data-block="money"]`, `[data-block="level-up"]`, `.rpt-tab[data-tab="insights"]`, `.rpt-kpis`, `[data-setting="reducedMotion"]`, `details.keys-details`, các `.section-title` theo chữ). Cận cảnh 3D dựa vào nhóm `machine-steam` và thứ tự khối của nhân vật trong `src/render/actors/rig.ts` (xem `aimAt()`). |
| `npm run media:p21` cảnh báo `!!` hoặc hết thời gian chờ | Giao diện tuần đã đổi; sửa selector trong `scripts/capture-p21.mjs` (`.hud-week`, `.week-today`, `[data-week="unlocks"]`, `[data-remove]`, `[data-policy="price"]`, `[data-action="week-end"]`, `[data-screen="weekEnd"] [data-block]`, `section.playlog`) hoặc nhãn nút **Về Main Menu**. |
| `review-p22: over REVIEW_TIMEOUT_MS (…), stopping` | Lượt chạy quá 20 phút; chạy từng phần bằng `REVIEW_DAYS`, hoặc tăng `REVIEW_TIMEOUT_MS`. Số đo đã có vẫn được ghi. |
| `review:p22` hết thời gian một bước chờ cao điểm hay báo cáo | WebGL phần mềm vẽ chậm làm ngày game chậm theo; chạy `REVIEW_VIEWPORTS=390` rồi `REVIEW_VIEWPORTS=1440`, hoặc `MEDIA_HEADED=1`. |
| `no P22 board for <id>: add a builder in scripts/capture-p22.mjs` | `fixed-ui.json` hoặc `fixed-actors.json` có mục mới; thêm hàm dựng bảng cho id đó trong `fixedBoards()`. |
| `git archive f720b6f failed` hoặc `vite build of f720b6f failed` | Như dòng `d643d89` ở trên: `git fetch --unshallow`, hoặc `npm ci` rồi thử lại. |
| `npm run media:p23` cảnh báo `!!` hoặc hết thời gian chờ | Giao diện đã đổi; sửa selector trong `scripts/capture-p23.mjs` (`HUD_SELS`, `REPORT_SELS`, `WEEK_SELS`, `LOADING_SELS`, `[data-action="week-end"]`, `[data-speed]`). `git archive f9508d8 failed`: `git fetch --unshallow`. |
| `npm run media:p24` cảnh báo `!!` hoặc hết thời gian chờ | Giao diện đã đổi; sửa selector trong `scripts/capture-p24.mjs` (`HUD_SELS`, `HUD_STYLES`, `MENU_SELS`, `KHO_SELS`, `STAFF_SELS`, `UPGRADE_SELS`, `REPORT_SELS`, `WEEK_SELS`, `PHASE_SELS`, `[data-action="suggest"]`, `[data-action="buy"]`, `[data-action="phases"]`, `li[data-item] .toggle`). `cannot switch on orange_juice`: lịch mở khoá tuần 1 đã đổi, sửa `ENABLE`. `!! P24 day N at W: …`: playtest qua giao diện không đạt (công tắc không bật, Gợi ý thiếu nguyên liệu hoặc số toast khác 1); đọc dòng `playtest` ngay trên. `git archive 3a08fe2 failed`: `git fetch --unshallow`. |
| `npm run media:p25` cảnh báo `!!` hoặc hết thời gian chờ | Giao diện đã đổi; sửa selector trong `scripts/capture-p25.mjs` (`MENU_SELS`, `UPGRADE_SELS`, `LEVELUP_SELS`, `DOCK_SELS`, `WEEK_SELS`, `[data-atlas="tiers"]`, `canvas.fx-confetti`, `[data-action="confirm"]`). Vòng cận cảnh lệch vật: camera mặc định hoặc vị trí trong `getShopLayout` đã đổi, sửa `CAM` và `CLOSEUPS`. `no level-up in week 1`: ván không lên cấp trong tuần 1, đổi `P25_SEED`. `git archive 5d33195 failed`: `git fetch --unshallow`. |
| `!! <bảng>-p22.png: no subject within 150 s` | Cao điểm không có khách hợp cận cảnh (cá tính, mặt sốt ruột, đứng yên); chạy lại, hoặc đổi `P22_SEED`. |

## Kiểm lề và CLS

```sh
npm run layout
```

Lệnh build và mở `vite preview` ở cổng `4173` (đổi bằng `LAYOUT_PORT`). Nếu cổng đó trả về một bản build khác `dist/` của worktree, lệnh dừng và báo lỗi. Ví dụ: `vite preview` của worktree khác đang giữ cổng. Khi đó, đặt `LAYOUT_PORT` khác.

Sau đó `scripts/check-layout.mjs` chơi ván mới ở 390×844, 768×1024, 1440×900. Script mở 6 bảng trên dock, mở cửa ở 4x, rồi nạp save Daily Report ngày 1. Trên điện thoại cầm dọc, script bấm Thêm trước khi mở bảng nằm trong sheet Thêm. Save này dùng để soát báo cáo và tab Đánh giá.

Save Daily Report ngày 1 do sim của chính bản mã đang kiểm chơi (`playFirstDay` trong `scripts/lib/saves.mjs`). Cách chơi:

- Cùng tên quán, độ khó Easy, seed cố định như ván trong trình duyệt.
- Mua gợi ý Kho, tuyển 2 người.
- Nhân viên tự phục vụ hết ngày, không có thao tác người chơi.

Nhờ vậy, không khổ nào phải chờ một ngày game chạy ở 4x nữa.

Lệnh kiểm các điểm sau:

- **Tràn ngang:** mỗi màn đạt khi không khung cuộn nào có `scrollWidth > clientWidth`. Không phần tử nào được lệch khỏi mép bảng.
- **Lỗi chữ (#243):** `scripts/lib/text-faults.mjs` đo mọi chữ đang hiện trên từng màn, theo 3 luật.
  - `cut`: một từ không được nằm trên hai dòng. Từ kết thúc ở dấu cách, hoặc sau `/`, `-`, `–`, `—`.
  - `outside`: chữ không được lòi quá 1 px khỏi mép trái, phải của ô có nền, viền hoặc `overflow`.
  - `overlap`: chữ không được đè lên chữ khác hay icon. Chữ cố ý đè lên chữ khác thì đặt `position: absolute`.
- **Bảng Kho:** lệnh đổi số gói 4 lần và đòi CLS = 0. Khung tổng và danh sách hàng không được xê dịch.
- **HUD:** lệnh đo lúc Chuẩn bị, lúc mở menu camera và lúc mở cửa. Khổ 1280×800 được thêm, chỉ để đo HUD. Điện thoại cầm dọc không có menu camera (#162), nên lệnh bỏ qua bước đó.
  - HUD phải đủ 3 cụm, nằm trong màn, không chồng nhau, nội dung không lòi khỏi khung.
  - Từ 1280 px trở lên, HUD là 1 hàng: 3 cụm cùng mép trên và chiều cao.
  - Ở khổ hẹp hơn, HUD tối đa 2 hàng. Cụm Điều khiển luôn bắt đầu ở hàng đầu.
- **HUD với số liệu khác:** phép đo HUD chạy lại trên ngày có sự kiện "Tăng giá nhập" với số liệu ván mới ở 390×844. Phép đo cũng chạy với số liệu cuối game (109.582.093đ, 2 Tem, Cấp 5) ở 390×844, 1100×800, 1280×800, 1440×900.
- **Save P25:** ở 390×844, 768×1024, 1280×720 và 1440×900, lệnh nạp save của `scripts/capture-p25.mjs`.
  - Màn thứ nhất: Menu sáng ngày 3 sau khi bấm công tắc Nước cam (thiếu Cam).
  - Màn thứ hai: Daily Report của ngày lên cấp đầu tiên.
  - Cả hai không được tràn, mọi nút ≥ 44 px (tính cả vùng chạm `::before`).
  - Ở 390 px, dòng Menu bán được ≤ 72 px, dòng thiếu hàng ≤ 96 px.
  - Ở 1280×720, báo cáo có thẻ lên cấp vừa một màn.
- **Save P27:** ở cùng bốn khổ, lệnh nạp save của `scripts/capture-p27.mjs` và kiểm ba bảng. Mỗi bảng không được tràn và mọi nút ≥ 44 px.
  - Bảng Việc lúc 09:00 ngày 3, thành tựu đã sổ ra: phải hiện thẻ quà, đơn đặc biệt, thành tựu.
  - Bảng Nhân viên, xác nhận Đào tạo đang mở: phải hiện chip đặc điểm, thanh KN, xác nhận.
  - Bảng Nâng cấp ở cấp quán 10: phải có ít nhất 2 dòng giá có Tem.

Lệnh in bảng PASS/FAIL và trả mã lỗi 1 khi có FAIL. Lệnh cũng trả mã lỗi 1 khi máy không có trình duyệt. `LAYOUT_HEADED=1` mở cửa sổ Chrome thật.

Trang đo không vẽ cảnh 3D: `skipDrawing` trong `scripts/lib/browser.mjs` bỏ các lệnh vẽ của WebGL. three.js vẫn tính vị trí camera, khách và nhãn, nên số đo không đổi. Để vẽ lại cảnh 3D, đặt `LAYOUT_DRAW=1`. `LAYOUT_SHOTS` tự bật chế độ này.

Trong lúc Chrome mở, lệnh giữ lockfile đo hiệu năng của máy (`scripts/lib/perf-lock.mjs`). Lockfile này chung với `perf:frames` và `measure-startup`. Nếu có lượt đo đang chạy, lệnh chờ tối đa `PERF_LOCK_WAIT_S` (mặc định 1800 s; `0` là từ chối ngay).

Trên Mac M2 đang bận, `LAYOUT_JOBS=4` đo cả bộ trong khoảng 4 phút ([Chạy nhiều phần cùng lúc](#chạy-nhiều-phần-cùng-lúc)). Khi sửa một bảng, chạy [phần liên quan tới file đã đổi](#đo-phần-liên-quan-tới-file-đã-đổi).

Số đo và cách chứng minh tương đương với bản chơi cả ngày: [reports/layout-saves.md](reports/layout-saves.md). Kết quả kiểm gần nhất: [reports/p27-retention.md](reports/p27-retention.md#2-kết-quả-kiểm).

Phần `landscape` (#106 #107 #109) đo màn ngang và mọi bề ngang:

- HUD lúc mở cửa, và lúc chuẩn bị với số liệu cuối game, ở mọi bề ngang 320–1440 px. Bước đo là 10 px, cộng mép từng breakpoint; chiều cao 375 và 800 px. Không cụm nào được chồng cụm khác.
- Ở 844×390, 640×360, 740×360, 667×375, 568×320: dock một hàng, cao ≤ 76 px, nút ≥ 44 px. Dải cảnh 3D giữa HUD và dock ≥ 150 px.
- Ở 568×320, 640×360, 667×375, 812×375: thân Daily Report ngày 7 và Tổng kết tuần cao ít nhất nửa màn. Hai màn này không tràn, nút ≥ 44 px.

Phần `report` (#164, #166) đo màn đầu Daily Report ở 390×844 và 360×640. Phần này cũng đo dòng lưu ("Đã tự lưu ngày 1 · giờ") ở 641–1023 px. Dòng lưu được xuống dòng, nhưng không dòng nào bắt đầu bằng "·". Lỗi này chỉ hiện ở cỡ chữ Lớn, nên chạy thêm `LAYOUT_TEXT_SIZE=large LAYOUT_ONLY=report` khi sửa dòng lưu.

Phần `guests` (#246) đo khách có tên ở 360×640, 568×320 và 1280×720. Hai khách đứng sát nhau, ở quán đầu và quán mở rộng, khi xoay và zoom camera. Nhãn không đè nhau, không đè bong bóng order, và không nhận chạm. Câu nhắc ở cửa không nằm dưới HUD hay dock. Báo cáo ngày 1 cũng được đo ở 390×844 và 1440×900, với lời hẹn và với dòng chờ lâu. Dòng đó phải hiện đủ mà không cuộn. Từ 1280 px, cỡ chữ Nhỏ, cả báo cáo phải vừa một màn.

Phần `guests` cũng đo lúc khách tặng đồ (#257) ở 390×844, 844×390 và ba khổ trên. Câu nói và thông báo phải hiện đủ chữ và không hiện cùng lúc. Nút "Xem chuyện" phải mở đúng hàng của khách, và nút "Cất đi" phải bấm được. Phần `prep` đo mục "Bạn của quán" với đủ sáu món ở mọi bề rộng của bảng Việc.

Phần `hire` (#239) đo gợi ý thuê Pha chế ngày 1 ở 9 khổ, từ 320×568 đến 1440×900. Phần này đi hết luồng: gợi ý, ứng viên, thông báo sau khi tuyển, bước nhập hàng.

- Chữ trên thông báo hiện đủ. Thông báo không đè HUD, dock, nhãn bài học và nút **Tuyển**.
- Dòng lương cả ngày, nút **Tuyển** đầu tiên và nút **Nhập gợi ý** nằm trong khung nhìn, không cần cuộn.

Phần `rail` (#162, #160) đo điện thoại cầm dọc ở 320×640, 360×640, 390×844 và 412×915:

- Thanh trạng thái là 1 hàng, cao ≤ 52 px. Thanh và rail chiếm ≤ 25 % chiều cao lúc mở cửa.
- Rail là 1 hàng 5 tab, mỗi tab ≥ 44×44 px, tab cuối là Thêm. Sheet Thêm đóng khi chưa bấm.
- Thêm mở sheet có Marketing, Nâng cấp, Phong cách quán. Chọn một bảng thì sheet đóng và Thêm được đánh dấu.
- Mỗi thông báo là 1 dòng, cao ≤ 40 px. Thông báo nằm trên rail, không đè chân bảng Kho và serve hint.
- Sau khi bấm ⌄ trên thông báo Nhập hàng, chữ chi tiết phải hiện trong thông báo. Thông báo mở rộng vẫn nằm trên rail và không đè chân bảng.
- Ở 390×844, ngày 1 chờ khách thứ hai bỏ đi (4x, tối đa 150 s). Serve hint phải chứa số khách bỏ đi, và không cùng hiện với hộp đếm riêng.

Phần `small` cũng kiểm gợi ý phím (#202) trên Main Menu, Cài đặt và Tạm dừng. Ở 390×844 và 768×1024 có cảm ứng, không `.key-hint` hay `kbd` nào được hiện. Ở 1280×800 dùng chuột, mọi gợi ý phím phải hiện.

Phần `lost` (#205) ngắt WebGL context giữa ngày bằng `WEBGL_lose_context`, ở 7 cỡ màn từ 320×640 đến 1280×720. Đồng hồ phải dừng và chỉ màn "Cảnh 3D đã dừng" hiện. Màn này không tràn, kể cả khi hỏi vì không lưu được. Khi context trở lại, Tạm dừng hiện và ngày vẫn dừng.

Phần `styles` (#114) quét tab ô Phong cách quán ở cùng các bề ngang. Bốn tab nằm một hàng, mỗi nhãn còn dư ít nhất 2 px trong tab. Số trước/sau: [reports/landscape-layout.md](reports/landscape-layout.md).

### Kiểm khoảng dư cho Linux

Chrome trên Linux (CI) làm tròn bề rộng mỗi chữ cái tới 1 CSS px, kể cả ở trang có `deviceScaleFactor` 2. Chrome trên Mac giữ phần lẻ và không có cờ để làm tròn. Vì vậy, cùng một dòng chữ có bề rộng khác nhau trên hai máy.

Trên Mac, script tự chỉnh mỗi đoạn chữ về bề rộng trên CI trước khi đo (`linuxWidths` trong `scripts/lib/text-faults.mjs`). Sai số so với CI, đo trên 123 cụm HUD ở `deviceScaleFactor` 1 và 2:

| `LAYOUT_FONTS` | Lệch trung bình | Lệch lớn nhất | Cụm trùng khớp |
| --- | --- | --- | --- |
| `linux` (mặc định trên Mac) | 0,19 px | 1 px | 100 |
| `native` (bề rộng của Mac) | −1,34 px | 30 px | 15 |

Ví dụ: ở commit `6a99f28`, CI báo lỗi Daily Report phải cuộn ở 1920×1080. Trên Mac, `linux` báo cùng lỗi với cùng số 66 px. `native` báo đạt ở khổ này.

Script không chỉnh chữ trong lúc ghi CLS của bảng Kho.

Để tìm chỗ sắp hết khoảng dư, giãn mọi chữ thêm 2 %:

```sh
LAYOUT_LETTER_SPACING=0.02em LAYOUT_TEXT_SIZE=large node scripts/check-layout.mjs
```

Các phép kiểm khác (chiều cao, số hàng HUD) cũng đo trên chữ đã giãn. Chỉ xét các dòng `cut:`, `outside:`, `overlap:`.

### Chạy nhiều phần cùng lúc

`LAYOUT_JOBS` là số phần tối đa chạy cùng lúc, trong một Chrome và một `vite preview`. Mặc định là 1. Nếu máy đang rảnh, chạy:

```sh
LAYOUT_JOBS=4 npm run layout
```

Trên Mac M2 8 nhân đang chạy việc khác, 1.246 phép đo với `LAYOUT_JOBS=4` hết 250 giây. Không đặt 8: load của máy lên 30.

Job `layout` trong `check.yml` dùng 6. Phần lớn thời gian của một phần là chờ, nên 4 nhân chạy được 6 phần. Mỗi job hết khoảng 5 phút. Số đo: [reports/layout-speed.md](reports/layout-speed.md).

- Bảng kết quả giữ nguyên thứ tự và số kiểm tra ở mọi giá trị `LAYOUT_JOBS`.
- Khi `LAYOUT_JOBS` lớn hơn 1, log của mỗi phần in thành một khối lúc phần đó xong.
- Nếu một phần dừng vì lỗi hoặc không đo gì, bảng có hàng FAIL `Phần <tên>`. Lệnh trả mã lỗi 1.
- Nếu `LAYOUT_ONLY` có tên phần không tồn tại, lệnh dừng và in các tên đúng.

Để thêm một phép kiểm mới, đặt vòng lặp vào `job('<phần>', …)` trong danh sách `JOBS` của `scripts/check-layout.mjs`.

### Đo phần liên quan tới file đã đổi

Khi sửa một file giao diện, chạy:

```sh
npm run layout -- --changed
```

Script so worktree với `origin/main`, kể cả file chưa commit, rồi chỉ đo các phần vẽ file đó. Danh sách file và phần nằm trong `scripts/lib/layout-parts.mjs`. Mặc định 3 phần chạy cùng lúc.

| File đã đổi | Số phép đo | Thời gian (máy đang bận) |
| --- | --- | --- |
| `src/ui/screens/loadGame.ts` | 202 | 48 giây |
| `src/ui/report/report.css` | 239 | 72 giây |
| `src/ui/panels/tasks.ts` | 418 | 132 giây |
| `src/ui/hud/hud.ts` | 158 | 65 giây |
| `src/ui/panels/panels.css` | 516 | 141 giây |
| `src/ui/styles/ui.css` (cả bộ, `LAYOUT_JOBS=4`) | 1.246 | 240 giây |

- Nếu file dùng cho mọi màn đã đổi, script đo cả bộ. Ví dụ: `ui.css`, `tokens.css`, `index.html`.
- Nếu chỉ chữ tiếng Anh đổi (`src/i18n/en*`), script đo bằng tiếng Anh. Nếu chữ của cả hai ngôn ngữ đổi, script đo tiếng Việt và in lệnh để đo tiếng Anh.
- Nếu không file giao diện nào đổi, script không đo gì và báo như vậy.
- CI luôn đo cả bộ. Nếu danh sách thiếu một phần, CI vẫn bắt được lỗi.

### Chạy từng phần

Nếu cả lượt dài quá giới hạn lệnh, chạy từng phần. `LAYOUT_ONLY` nhận tên phần (`guests`) hoặc tên một job của phần (`guests:phone`). Chạy `npm run build` một lần trước:

```sh
LAYOUT_ONLY=day LAYOUT_DAY_WIDTHS=390,768 node scripts/check-layout.mjs
LAYOUT_ONLY=day LAYOUT_DAY_WIDTHS=1440 node scripts/check-layout.mjs
LAYOUT_ONLY=hud,event node scripts/check-layout.mjs
LAYOUT_ONLY=p25 node scripts/check-layout.mjs
LAYOUT_ONLY=p27 node scripts/check-layout.mjs
LAYOUT_ONLY=styles,small,landscape node scripts/check-layout.mjs
LAYOUT_ONLY=rail node scripts/check-layout.mjs
LAYOUT_ONLY=guests node scripts/check-layout.mjs
LAYOUT_ONLY=lost node scripts/check-layout.mjs
```

## Icon 3D

`npm run icons` dựng từng icon thành mô hình low-poly Three.js và đóng gói thành atlas WebP.

| Phần | Nơi khai |
| --- | --- |
| Id trong atlas | Mọi id trong `src/ui/core/icons.ts`, cộng một ô avatar cho mỗi mục `AVATAR_LOOKS` (`src/ui/core/iconMap.ts`); `i-avatar-0` là `AVATAR_LOOKS[0]`. |
| Mô hình | `src/icon-studio/models/`. |
| Camera, đèn, bảng màu, viền mực, bóng | `src/icon-studio/style.ts`; cách vẽ ô 48 px và ô 24 px trong `LOOKS` của file đó. |
| Ngân sách dung lượng | `BUDGET` trong `src/icon-studio/atlas.ts` (test kiểm), tính cả ô 24 px: `atlas@1x.webp` ≤ 120 kB, `atlas@2x.webp` ≤ 300 kB. |
| Cách nén | `ENCODINGS` trong `src/icon-studio/main.ts`. |

Cách chọn nén:

1. Thử chất lượng WebP 0,85.
2. Giảm dần số mức alpha và chất lượng, tới 8 mức alpha và 0,6.
3. Lấy cách đầu tiên vừa ngân sách và in ra cách đã chọn. Nếu không cách nào vừa, lệnh báo lỗi kèm dung lượng từng lần thử.

### Trước khi bắt đầu

- Playwright và Chromium như trên (`npm ci`, `npx playwright install chromium`). Không cần ffmpeg.
- Cổng `4175` còn trống. Đổi cổng bằng `ICONS_PORT`.

### Chạy

```sh
npm run icons                          # dựng mọi icon có mô hình
npm run icons -- --only i-menu,i-close # dựng lại vài icon, giữ các icon khác trong atlas hiện có
npm run icons -- --sheet               # như trên, và chụp lại bảng so sánh vào docs/reports/
```

Lệnh mở Vite dev server cho `src/icon-studio/`. Chromium headless vẽ mỗi icon hai lần: ô 48 px (96 px @2x) và ô 24 px (48 px @2x). Sau đó lệnh ghi đè các file sau:

| File | Nội dung |
| --- | --- |
| `public/icons3d/atlas@1x.webp` | Atlas: lưới ô 48 px, dưới nó lưới ô 24 px. |
| `public/icons3d/atlas@2x.webp` | Cùng atlas, gấp đôi. |
| `public/icons3d/atlas.json` | Id → ô `{x, y, w, h}` theo px @1x: `icons` (48 px), `smallIcons` (24 px), cùng số đo hai lưới (`small`) và kích thước atlas; `smallQuality`: số đo độ rõ của từng ô 24 px (tỉ lệ mực ở mép, tương phản với nền kem). |
| `public/icons3d/svg.json` | Id → SVG phẳng cũ, cho trang xem icon. |
| `docs/reports/p18-icons-sample.png` | Chỉ khi có `--sheet`. Bảng so sánh SVG cũ và icon 3D ở 16/24/48 px (16, 24 lấy ô 24 px; 48 lấy ô 48 px; chụp ở tỉ lệ điểm ảnh 2) cho các nút chỉ có icon (`ICON_ONLY_IDS`) và một hai icon mỗi nhóm (`SHEET_IDS` trong `src/icon-studio/atlas.ts`). |

Cuối cùng lệnh in số icon, ô 24 px yếu nhất theo từng số đo độ rõ và dung lượng từng file.

### Xem icon

- Trang `public/icons3d/index.html` liệt kê mọi icon trong `atlas.json` ở 16/24/32/48 px trên nền sáng và tối. Cột trái là SVG cũ (từ `svg.json`), cột phải là icon 3D. Ở 16 và 24 px, cột phải lấy ô 24 px như trong game. Để mở trang, chạy `npm run dev` rồi vào `/icons3d/`. Bản build có trang này ở `icons3d/` cạnh `index.html`.
- Khi sửa mô hình, chạy `npm run dev` rồi vào `/src/icon-studio/`. Trang này hiện mọi mô hình ở 96 px, cạnh ô 24 px phóng lên 48 px. Tải lại trang sau mỗi lần sửa.

### Thêm icon

1. Thêm id vào `ICON_IDS` trong `src/ui/core/icons.ts`. Thứ tự trong mảng là thứ tự ô trong atlas.
2. Viết hàm dựng mô hình trong file theo nhóm ở `src/icon-studio/models/` (`hud.ts`, `glyphs.ts`, `items.ts`, `shop.ts`, `people.ts`). Dùng `part(geometry, màu)` của `style.ts` và các khối chung trong `shapes.ts` (`stroke`, `lathe`, `steam`, `iceCube`, `saucer`, `badgeBase`…). Mô hình đứng trên `y = 0`, mặt trước hướng `+Z`.
3. Chọn tư thế camera bằng `posed(tư thế, mô hình)`:
   - `object`: mặc định, cho đồ vật.
   - `glyph`: ký hiệu, nhìn thẳng, dựng trong mặt phẳng XY.
   - `top`: vật dẹt nằm trên bàn, nhìn từ trên.
4. Khai hàm vào `ICON_MODELS` trong `src/icon-studio/models/index.ts`. Nếu thiếu id, `tsc` báo lỗi.
5. Chạy `npm run icons -- --only <id>` rồi `npm test`. Hai test sau kiểm icon:
   - `tests/icons/atlas.test.ts` kiểm đủ id, màu trong bảng màu, kích thước và dung lượng atlas. Test này cũng kiểm viền mực và tương phản của ô 24 px theo `SMALL_QUALITY`.
   - `tests/ui/icons.test.ts` kiểm mọi id có ô 48 px và ô 24 px.
6. Xem ô 24 px trên trang xem icon. Nếu một chi tiết cần giữ bị mất ở 24 px, làm chi tiết đó to hơn trong mô hình. Cách khác: dựng mô hình riêng trong `models/small.ts` và khai vào `SMALL_MODELS`.
7. Dùng icon trong UI bằng `icon('<id>')`, hoặc nối id của sim trong `src/ui/core/iconMap.ts`.

## Mẫu Blender

Ghế, bốn kiểu tóc và máy pha espresso là mẫu 3D làm bằng Blender (#266). Script dựng mẫu, không ai mở Blender. `npm run build` không cần Blender, vì file `.glb` đã nằm trong repo.

| File | Việc |
| --- | --- |
| `scripts/models/build.py` | Dựng mẫu bằng gói Python `bpy`, tính bóng nướng, xuất `.glb` thô. |
| `scripts/models/pack.mjs` | Gộp đỉnh trùng, giảm độ chính xác của số (`KHR_mesh_quantization`), ghi file cuối. |
| `scripts/models/requirements.in` | Phiên bản `bpy` cần dùng. |
| `scripts/models/requirements.txt` | Phiên bản và hash của `bpy` và các gói đi kèm. |
| `src/render/scene/models/shop-models.glb` | File game tải. |
| `src/render/scene/models.ts` | Đọc file và tô màu từng phần theo `palette.ts`. |

### Cài Blender dạng gói Python

Cần `uv` và khoảng 1 GB đĩa trống. Môi trường nằm ngoài repo.

1. Tạo môi trường Python 3.13:

   ```sh
   uv venv --python 3.13 ~/.cache/coffee-models/venv
   ```

2. Cài các gói đúng hash:

   ```sh
   VIRTUAL_ENV=~/.cache/coffee-models/venv uv pip install --require-hashes -r scripts/models/requirements.txt
   ```

Phiên bản đang dùng là `bpy` 5.3.1. SHA-256 của gói cho Mac Apple Silicon là `d25e7d51d617d671bd759c62e28df5457beef92b0d250ed2d18aa900906983dd`. `requirements.txt` có hash cho cả Linux và Windows. Chưa ai chạy thử script trên hai hệ đó.

`requirements.txt` do lệnh tạo ra. Để đổi phiên bản `bpy`:

1. Sửa số phiên bản trong `scripts/models/requirements.in`.
2. Tạo lại file:

   ```sh
   uv pip compile --universal --generate-hashes --no-header --python-version 3.13 -o scripts/models/requirements.txt scripts/models/requirements.in
   ```

3. Cài lại các gói, rồi dựng lại mẫu.

### Dựng lại mẫu

1. Chạy `npm run models`. Nếu môi trường ở chỗ khác, đặt `COFFEE_BPY` là đường dẫn tới `python` của nó.
2. Kiểm bảng số tam giác và dung lượng mà lệnh in ra.
3. Chạy `npx vitest run tests/render/models.test.ts tests/render/hair-models.test.ts`.
4. Commit script và file `.glb` cùng nhau.

`build.py` đọc số đo từ code của game. Sau khi sửa một số đo trong bảng này, dựng lại mẫu. Nếu quên, test ở cột cuối báo lỗi.

| Mẫu | Số đo | Test |
| --- | --- | --- |
| Ghế | `CHAIR` trong `src/render/scene/shop.ts`, `CHAIR_SIZE` trong `src/sim/nav/footprints.ts` | `tests/render/models.test.ts` |
| Tóc | `HEAD_HALF`, `HEAD_R`, `HEAD_MID` trong `src/render/actors/rig.ts` | `tests/render/hair-models.test.ts` |
| Máy pha | `BACK_COUNTER_HEIGHT` trong `src/render/scene/equipment.ts` | `tests/render/models.test.ts` |

Trên cùng một máy và cùng phiên bản `bpy`, hai lần chạy ra hai file giống nhau từng byte. `pack.mjs` sắp xếp đỉnh và tam giác, nên thứ tự của Blender không ảnh hưởng.

### Luật của file mẫu

- Không dùng Draco hay meshopt. Cả hai cần `wasm-unsafe-eval` trong CSP.
- Không dùng texture. Kênh đỏ của màu đỉnh là số của phần chia 32. Bảng số là `PART` trong `models.ts`. Kênh xanh lá là bóng nướng, 1 là chỗ thoáng.
- Mẫu có tên kết thúc bằng `_shadow` là hình thô cho shadow map. Hình này nằm trong hình thật.
- Test giữ các trần trong bảng dưới. Số lấy ở lần chạy cuối.

| Mục | Hiện tại | Trần |
| --- | --- | --- |
| Cả file, thô | 84.004 byte | 126.000 byte |
| Cả file, gzip | 48.089 byte | 64.000 byte |
| Ghế: tam giác | 430 + 118 đệm + 60 hình thô = 608 | 1.400 |
| Mỗi kiểu tóc: tam giác | 459–559 | 700, và 560 để giữ trần cảnh trưa |
| Máy pha: tam giác | 1.616 + 204 cốc + 302 phễu + 10 sao + 52 hình thô = 2.184 | 3.400 |

Mỗi món còn có trần dung lượng riêng theo issue. Trần là số thô / gzip: ghế 20/10 KB, mỗi kiểu tóc 14/7 KB, máy pha 50/26 KB.

Bộ đọc trong `models.ts` cùng phần tô màu nặng 1,6 kB gzip. `GLTFLoader` của three.js nặng 14,3 kB gzip. Vì vậy game dùng bộ đọc riêng. File vẫn là `.glb` hợp lệ, nên phần mềm xem mẫu 3D mở được.

## Ảnh đồ khách tặng

```sh
npm run media -- --scenario gifts --out /tmp/gift-shots
```

Kịch bản: `scripts/scenarios/gifts.mjs`, không có bản gốc. Mỗi save là ngày 2, trời nắng, có đủ 9 món đồ (`giveGifts` trong `scripts/lib/saves.mjs`).

| File | Nội dung |
| --- | --- |
| `gifts-<quầy>-2-<giờ>-<màn>.jpg` | Quán như người chơi thấy, ở 390×844 và 844×390, lúc 12:00 và 19:00 |
| `gifts-close-<quầy>-<dạng>-<giờ>.jpg` | Quầy và tường sau, camera phóng gần |
| `gifts-long-name-390x844.jpg`, `gifts-long-name-close.jpg` | Dây cờ với tên quán 24 chữ |

`<quầy>` là `w3`, `w45` hoặc `w6`: bề ngang quầy 3, 4,5 và 6 m. Dùng `--only w3,close,long` để chụp một phần.
