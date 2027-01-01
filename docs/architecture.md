# Kiến trúc

Trang này mô tả cách game chia lớp, hợp đồng giữa các lớp và định dạng dữ liệu. Trang dành cho người thêm tính năng mà không muốn phá vòng ngày đang chạy.

- [Ba lớp](#ba-lớp)
- [Vòng khung hình](#vòng-khung-hình)
- [Hợp đồng Command và GameEvent](#hợp-đồng-command-và-gameevent)
- [Vòng ngày](#vòng-ngày)
- [FSM khách](#fsm-khách)
- [Điều hướng và va chạm](#điều-hướng-và-va-chạm)
- [Save schema](#save-schema)
- [Mẹo hiệu năng](#mẹo-hiệu-năng)

## Ba lớp

```mermaid
flowchart LR
  UI["src/ui<br/>HTML/CSS overlay"] -- Command --> SIM["src/sim<br/>GameState"]
  PICK["src/render/scene/picking<br/>bấm vào cảnh"] -- Command --> SIM
  SIM -- "đọc state" --> RENDER["src/render<br/>Three.js"]
  SIM -- "đọc state" --> UI
  SIM -- "GameEvent" --> AUDIO["src/audio<br/>Web Audio"]
  SIM -- "GameEvent" --> UI
  UI -- "dayEnded → autosave" --> SAVE["src/save<br/>localStorage"]
```

| Lớp | Được làm | Không được làm |
| --- | --- | --- |
| `src/sim` | Giữ toàn bộ luật chơi trong `GameState`; `step(state, dtMinutes)` chạy thời gian, `dispatch(state, cmd)` áp lệnh; đẩy sự kiện vào `state.events`. | Import DOM, `three` hay `Math.random`. |
| `src/render` | Đọc `GameState`, vẽ quán, nhân vật, phố; đổi cú bấm trong cảnh thành `Command`. | Sửa state. |
| `src/ui` | Đọc state để vẽ HUD, bảng, màn hình; gửi `Command` qua `shell.dispatch`; hiện toast và tự lưu khi có sự kiện. | Đổi state trực tiếp (trừ `speed`/`paused` khi bắt đầu ván hay đổi cài đặt). |
| `src/audio` | Phát âm thanh theo `GameEvent`. | Đọc hay sửa state. |
| `src/save` | Ghi/đọc `GameState` và cài đặt vào `localStorage`, nâng phiên bản save cũ. | Biết gì về DOM ngoài `StorageLike`. |

| Quy ước | Chi tiết |
| --- | --- |
| `GameState` | JSON thuần (không class, Map hay hàm), nên lưu, so sánh và nhân bản trực tiếp được. |
| Ngẫu nhiên | Mulberry32, trạng thái trong `state.rngState`: cùng state cộng cùng chuỗi lệnh cho ra cùng một ngày. |
| Tiền | Số nguyên đồng (`25000` = 25.000đ). |
| Thời gian | Phút game tính từ nửa đêm (`420` = 07:00). |
| Version | `src/version.ts` (`APP_VERSION`), Vite thay `__APP_VERSION__` bằng `package.json` → `"version"` lúc build; xem [deploy.md](deploy.md#version-và-phát-hành). |

### Icon và font

UI và cảnh 3D không hiển thị emoji. Mọi biểu tượng là icon 3D low-poly lấy từ atlas `public/icons3d/atlas@1x.webp` và `public/icons3d/atlas@2x.webp`. Vị trí từng ô nằm trong `public/icons3d/atlas.json`. Lệnh `npm run icons` dựng các atlas này (xem [media.md](media.md#icon-3d)). Mỗi icon có hai ô trong cùng atlas:

| Ô | Dùng cho cỡ | Cách vẽ |
| --- | --- | --- |
| 48 px (lưới trên, bảng `icons`) | 32, 48 px; nhãn trong cảnh 3D | Viền mực ~1,7 px, bóng tiếp đất, đủ chi tiết. |
| 24 px (lưới dưới, bảng `smallIcons`) | 16, 24 px | Dải mực phẳng ~1,8 px quanh hình, không bóng, bỏ chi tiết nhỏ hơn ~1,4 px, tăng tương phản; nút chỉ có icon và `i-coin` dùng mô hình đơn giản riêng (`SMALL_MODELS`). |

| Module | Nội dung |
| --- | --- |
| `src/ui/core/icons.ts` | Danh sách id (`ICON_IDS`, theo thứ tự ô trong atlas). `iconCell(id, size)` tính vị trí ô từ số đo lưới trong `atlas.json` (`small` cho lưới 24 px): ô 24 px khi `size` là 16 hoặc 24, ô 48 px khi 32, 48 hoặc bỏ trống; test so từng ô với bảng `icons` và `smallIcons` của file đó. `icon(id, { size })` trả `<span class="ic" data-icon="…" aria-hidden="true" focusable="false">` rỗng; ảnh là nền của ô theo cỡ. Mỗi atlas chỉ `fetch` một lần, thành blob và object URL dùng chung cho CSS và canvas. `watchIconAtlas()` tải ảnh @1x, gán `--ic-atlas: url(…)` lên `<html>`, gắn `html.icons-ready` và đánh dấu `performance.mark('cst:icons')`; lỗi (mạng hay HTTP) thì thử lại một lần khi trình duyệt có mạng lại (`online`). `enableHdIcons()` chỉ chạy trên màn có `devicePixelRatio` > 1: lấy ảnh @2x qua `loadIconAtlas()`, giải mã thêm bằng `<img>.decode()` (ảnh CSS vẽ, khác bản `ImageBitmap`), rồi gán nó vào `--ic-atlas` rồi gắn `html.icons-hd`; lỗi thì giữ @1x. `loadIconAtlas()` trả `ImageBitmap` @2x giải mã bằng `createImageBitmap` từ cùng blob (dùng cho nhãn 3D), `drawIcon()` chép ô 48 px lên canvas. |
| `src/ui/core/iconMap.ts` | Ánh xạ id của sim (món, nguyên liệu, marketing, nâng cấp, pha, vai, lý do review) sang icon. `avatarIcon(staffId)` trả ô `i-avatar-<n>` theo `AVATAR_LOOKS`. Trường `icon` emoji trong `src/sim/data` giữ nguyên nhưng không còn được hiển thị. |
| `src/ui/styles/ui.css` (`.ic`) | Kích thước ô theo class: `.ic` 24 px, `.ic-sm` 16, `.ic-lg` 32, `.ic-xl` 48. Nền theo class trên `<html>` (bảng dưới); `icon()` đặt `--ic-size`, `--ic-pos` theo %, nên ô to nhỏ bao nhiêu cũng vừa. Icon trong nút nảy, nghiêng khi hover và co lại khi nhấn; tắt khi `prefers-reduced-motion`. |
| `src/render/actors/labels.ts` | Nhãn món và mặt cảm xúc trên đầu khách trong cảnh 3D: vẽ bong bóng, rồi `drawIcon()` từ atlas @2x khi ảnh tải xong. `LabelAssets.prebuild()` làm sẵn mọi nhãn trước khi cảnh hiện. |
| `src/ui/core/iconSvg.ts` | Bộ icon SVG phẳng gốc từ `design/t237-cartoon/icons/index.html`; chỉ icon studio dùng để so cũ và mới (bảng `--sheet`, `public/icons3d/svg.json` cho trang xem icon), game không import. |

Thứ tự tải atlas (`src/main.ts`):

| Lúc | Việc | Ô `.ic` hiện |
| --- | --- | --- |
| Đầu `start()` (Main Menu hiện) | | Ô chờ: nền mờ `--surface-icon-wait`, không viền, bo `--radius-sm`, đứng yên |
| Menu đã vẽ (`afterPaint()`) | Xin chunk `import('./render/scene')`, ngay sau đó `watchIconAtlas()` fetch `atlas@1x.webp`, `priority: 'low'` | Vẫn ô chờ |
| @1x tải xong (`--ic-atlas`, `html.icons-ready`) | | Ô của atlas @1x |
| Sau `performance.mark('cst:world')`, màn 2x | `enableHdIcons()` fetch `atlas@2x.webp` | Vẫn @1x tới khi @2x tải xong |
| @2x tải xong (`--ic-atlas`, `html.icons-hd`) | | Ô của atlas @2x |

Mỗi atlas qua `atlasFile()`: một `fetch`, rồi blob và `URL.createObjectURL`. `--ic-atlas` nhận thẳng object URL đó, không tải qua `Image()`. Nhãn 3D giải mã cùng blob bằng `createImageBitmap`. Fetch lỗi thì bỏ khỏi bộ nhớ đệm để lần sau xin lại. Nếu @2x về trước @1x (`html.icons-hd` đã có), @1x chỉ thêm `html.icons-ready`, không ghi đè `--ic-atlas`. Màn 1x không tải @2x cho UI; nhãn 3D vẫn tải @2x khi cảnh cần, dùng chung lần fetch với UI. Ô có sẵn kích thước trước khi atlas tải xong, nên layout không nhảy; không preload atlas, Main Menu không chờ ảnh. Atlas @1x tải song song với chunk cảnh nhưng ưu tiên thấp hơn, để về trước khi cảnh 3D bắt đầu vẽ. @2x không tranh băng thông với chunk cảnh. CSS không chứa URL atlas nào; URL trong JS tương đối (`icons3d/…`), đúng với `base: './'`.

Atlas bậc nâng cấp (`tiers`) là atlas thứ hai, chỉ bảng Nâng cấp dùng:

| Phần | Chi tiết |
| --- | --- |
| File | `public/icons3d/tiers@1x.webp`, `public/icons3d/tiers@2x.webp`, `public/icons3d/tiers.json` (`TIER_ATLAS_URLS`). Dựng bằng `npm run icons -- --set tiers`; lệnh luôn vẽ lại cả atlas này, không nhận `--only` hay `--sheet`, không đụng atlas chính. |
| Ô | Bậc 2 và 3 của mỗi icon trong `UPGRADE_ICONS`, id `<id>-t2`, `<id>-t3`; nâng cấp dùng chung icon thì dùng chung ô (biển neon, kệ sách, máy hát đĩa, góc sofa mượn icon đèn, quầy bar cửa sổ, tranh, bàn ghế) (`TIER_IDS`, `tierIconId` trong `src/icon-studio/atlas.ts`; mô hình ở `src/icon-studio/models/tiers.ts`). Bậc 1 là icon của atlas chính. |
| `loadTierAtlas()` | `renderUpgradesPanel` gọi khi mở bảng Nâng cấp. Lần đầu `fetch` `tiers.json` và ảnh @1x (@2x khi `<html>` đã có `icons-hd`), giải mã, gán `--ic-tiers` (`TIER_ATLAS_VAR`) lên `<html>`. Đã tải @1x mà sau đó `enableHdIcons` thêm `icons-hd` thì tải @2x đúng một lần rồi đổi `--ic-tiers` (`upgradeTierAtlas`); @2x lỗi thì giữ @1x. Lỗi thì giữ icon bậc 1 và thử lại ở lần gọi sau. `tiers.json` được `fetch`, không import, nên chunk chính không chứa nó. |
| `tierIcon(id, tier, opts)` | Như `icon()`; bậc 2–3 khi atlas `tiers` đã tải thì đổi ô sang `<id>-t<n>` và gắn `data-atlas="tiers"` (`ui.css` vẽ bằng `--ic-tiers`). Icon vẽ lúc atlas đang tải hiện bậc 1 rồi tự đổi khi tải xong, kích thước ô không đổi. |

Thêm icon:

1. Thêm id vào `ICON_IDS` trong `src/ui/core/icons.ts`.
2. Dựng mô hình trong `src/icon-studio/models/` và khai vào `ICON_MODELS` (các bước ở [media.md](media.md#thêm-icon)).
3. Chạy `npm run icons -- --only <id>` để vẽ hai ô mới vào atlas.
4. Dùng `icon('<id>')` trong UI, hoặc nối id của sim trong `iconMap.ts`.

Font chữ:

- Nunito từ `@fontsource/nunito` (SIL OFL 1.1, xem [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)), khai báo trong `src/ui/styles/fonts.css`.
- Chỉ subset `latin` và `vietnamese`, weight 400 và 700; 600 và 800 hiển thị bằng 700.
- `@font-face` của `Nunito` dùng `font-display: optional`. Lần đầu mở trang, chữ dùng font của máy với số đo của Nunito (`Nunito Fallback`). Font không đổi khi menu đang hiện.
- Lần đầu mở trang không tải Nunito cho chữ: `--font-family-base` chỉ có `Nunito` khi `<html>` có class `has-nunito`.
- Từ lần thứ hai, script inline thêm class đó, `preload` bốn file font từ cache của Service Worker, và chữ dùng Nunito. Không bỏ bước `preload` này: thiếu nó, Chrome dùng font của máy ở mọi lần mở.
- Lần đầu mở trang, khi người chơi vào quán, `nunitoInShop()` tải `Nunito Canvas` 400 và 700 rồi thêm class `nunito-late`. Từ lúc đó chữ dùng Nunito. Mất mạng thì chữ giữ font của máy.
- Canvas (biển tên, bong bóng, ảnh chia sẻ) dùng họ `Nunito Canvas`: cùng file, `font-display: swap`. Chờ `document.fonts.load()` rồi mới vẽ.
- `#ui` nằm trong safe area (`env(safe-area-inset-*)` ở `index.html`); canvas phủ cả màn hình. Toạ độ từ `world.screenPoint` phải trừ `#ui.offsetLeft/offsetTop` (`inUi` trong `src/main.ts`).
- Token `--font-family-base` nằm ở `src/ui/styles/tokens.css`.

## Lượt vào quán

Khi người chơi mở một ván từ menu, camera đi từ phố vào quán (#263). Công tắc `OPENING` ở `src/ui/core/openingSwitch.ts` bật cả phần này. Phần còn lại (`opening.ts`) nằm trong chunk `shopScene`, menu không chờ nó.

1. Người chơi chạm nút chính. `startGame` tạo ván, `main.ts` gọi `opening.enter()`. Chuông cửa kêu nếu audio đang chạy.
2. Cửa mở, rồi camera đi. Ván mới mất 2 giây, ván đã lưu mất 1 giây. Mái bay lên, tường trước hạ xuống (`src/render/scene/opening.ts`).
3. Sim không chạy trong lúc camera đi. HUD ẩn nhờ class `is-opening` trên `<html>`.
4. Camera dừng ở góc của `CameraController.reset()`. HUD trượt vào, nút mở cửa nhận focus.

- Lượt chạm hoặc phím thứ hai kết thúc lượt đi ngay (`watchSkip`). Lượt đó không tới canvas hay HUD.
- Khi mất WebGL, khi tab bị ẩn hoặc khi một màn khác mở, lượt đi cũng kết thúc.
- Khi người chơi bật giảm chuyển động, cảnh chỉ mờ dần trong 200 ms.
- Nút "Chơi lại" không có lượt đi này.

## Vòng khung hình

`src/main.ts` chạy mỗi `requestAnimationFrame`:

1. `step(game, dt × 2 × game.speed)`: 1 giây thật ở 1x là 2 phút game (một ngày khoảng 7 phút). `dt` bị chặn ở 0,1 s để tab nền không tua nhanh.
2. Sim chạy tick cố định 1 phút game; tối đa `MAX_TICKS_PER_STEP` = 240 tick mỗi lần gọi. Phần lẻ còn lại nằm trong `state.tickAccumulator`.
3. `world.update(game, game.tickAccumulator)`: render nội suy vị trí giữa hai tick bằng `alpha`.
4. `shell.update()`: HUD, bảng đang mở và Daily Report cập nhật DOM qua `Watcher` (chỉ chạm DOM khi giá trị đổi).
5. `audio.handleEvents(events, shopNow(game, skipping))`, `fresh.handleEvents(events)` rồi `shell.handleEvents(events)`; sau đó xóa `game.events`. `fresh` giữ id món và nâng cấp vừa mở ([Lên cấp, bậc nâng cấp và mục mới](#lên-cấp-bậc-nâng-cấp-và-mục-mới)).

Thân khung bọc trong `guardFrame` (`src/ui/core/startup.ts`). Nếu một bước throw, console ghi lỗi đầu tiên của chuỗi khung lỗi. Khung sau vẫn được hẹn, nên game không đứng hình.

Khung trong ván chạy qua `gameFrame` (`src/ui/core/startup.ts`, test ở `tests/ui/startup.test.ts`). Bước 1 (`step`) và các bước 3–5 chạy qua `runEvents`, mỗi bước chạy riêng. Sau đó `game.events` luôn được xoá, kể cả khi một bước throw. Vì vậy khung sau không xử lý lại event nào: không autosave, toast hay âm thanh lặp.

Khi đang tua (#132, `game.skipping`), bước 1 là `game.skipFrame()`: sim chạy khoảng `SKIP_FRAME_MS` = 8 ms. Bước 3 bị bỏ vì lớp phủ "Đang tua…" che thế giới 3D. `gameFrame` đọc `skipping` một lần ở đầu khung. Khung có `skipFrame` kết thúc lượt tua vẫn không vẽ thế giới; khung sau mới vẽ.

### Mất WebGL context (#205, #207)

Trình duyệt có thể ngắt WebGL context khi GPU khởi động lại hoặc khi điện thoại thiếu bộ nhớ. `watchContextLoss` (`src/ui/core/startup.ts`) nghe hai sự kiện trên canvas `#scene`.

Khi có `webglcontextlost`:

1. `watchContextLoss` gọi `preventDefault()`, để trình duyệt được khôi phục context.
2. `menuShell.sceneLost()` gọi `beforeSceneLost()` của phần game. Nếu ngày đang chạy, game mở Tạm dừng như khi ẩn tab.
3. `createRenderer` giải phóng environment map cũ. Nếu giải phóng sau khi context trở lại, Chrome in một cảnh báo cho mỗi object GL cũ.
4. `ScreenManager.cover()` thay màn đang mở bằng màn `sceneLost` (`src/ui/screens/sceneLost.ts`). Mỗi lúc chỉ có một hộp thoại.

Nút **Tải lại trang** tự lưu ván bằng `writeAutosave`, rồi tải lại trang. Nếu không lưu được, màn này hỏi trước. Bản lưu chỉ nằm trong bộ nhớ (#85) cũng tính là không lưu được, vì tải lại trang sẽ mất bản đó.

Khi có `webglcontextrestored`:

1. three dựng lại state GL. Geometry, texture canvas và shader được nạp lại ở lần vẽ kế tiếp.
2. `createRenderer` dựng environment map mới. Map này được vẽ trên GPU, nên three không tự nạp lại được.
3. `RenderGate.invalidate()` cho vẽ lại một khung, kể cả khi đang tạm dừng.
4. `menuShell.sceneRestored()` gọi `ScreenManager.uncover()` để mở lại màn đã bị thay. Hàm này không gọi `onShow`, nên file đang chọn ở Tải game và seed ở Ván mới được giữ. Nếu ngày đang chạy lúc mất context, màn đó là Tạm dừng. Ngày chỉ chạy tiếp khi người chơi bấm **Tiếp tục**.

Nếu thêm render target mới giữ nội dung qua nhiều khung, dựng lại nó trong `onContextRestored` của `src/render/scene/renderer.ts`. Test: `tests/ui/scene-lost.test.ts`, `tests/render/context-restore.test.ts`.

### Thứ tự trong một tick

1. Đồng hồ và pha.
2. Khách mới đến (trừ pha đóng cửa).
3. Việc của người chơi.
4. Nhân viên (kèm kinh nghiệm, `onStaffTick`).
5. Khách.
6. Hạn đơn đặc biệt (`tickSpecialOrders`).
7. Ghi trải nghiệm và review.
8. Nếu đang đóng cửa và quán trống thì kết thúc ngày.

### Camera

`CameraController` (`src/render/scene/camera.ts`) giữ hai tư thế: `target` (đích của input) và `current` (đang vẽ). Mỗi khung `update(dt)`, `dt` bị chặn ở `MAX_CAMERA_DT` = 0,1 s:

| Input | Cách chạy |
| --- | --- |
| Kéo chuột | Xoay `DRAG_ROTATE_SPEED` rad/px. Lúc kéo, vận tốc được làm mượt; thả ra thì camera trôi tiếp với vận tốc đó (tối đa `MAX_INERTIA` = 4 rad/s), giảm dần theo `INERTIA_DECAY`. Bấm vào cảnh dừng ngay. Không trôi khi Giảm chuyển động bật (cài đặt `reducedMotion` là `reduce` hay `prefers-reduced-motion`). |
| Phím xoay, phím pan, pan mép màn | Tăng tốc và giảm tốc theo `KEY_RAMP`, không bật tắt đột ngột. |
| Bám đích | `current` đuổi theo `target` bằng `dampMoving` (`ROTATE_DAMPING`, `ZOOM_DAMPING`, `PAN_DAMPING`), nên chuyển động giống nhau ở mọi tốc độ khung hình. |
| Lăn chuột (zoom) | Zoom trong `minZoom`–`MAX_ZOOM` (2,5). `minZoom` là `MIN_ZOOM` (0,6), hoặc nhỏ hơn khi quán (`ShopView.extent` qua `setBounds`, cộng 1 đơn vị mỗi bên) không lọt khung hình ở 0,6 từ mọi góc xoay (`fitZoom`, tính lại khi đổi cỡ khung): quán cấp 4 trên điện thoại dọc. Chỗ sàn dưới con trỏ đứng yên trong suốt lúc zoom (`followWheel`). |
| Rê chuột | Chỉ với chuột. Khi con trỏ nằm trên vật bấm được, con trỏ thành hình tay và `HoverRing` (`hover.ts`) vẽ một vòng sáng trên sàn. Cảnh tìm vật dưới con trỏ tối đa 10 lần mỗi giây. |
| Chạm (màn cảm ứng) | Một ngón kéo là xoay như kéo chuột, chạm nhẹ là bấm. Ngón thứ hai chạm xuống thì huỷ xoay và huỷ bấm tới khi nhấc hết ngón: kẹp hai ngón zoom theo tỉ lệ khoảng cách hai ngón (`zoomFromPinch`, cùng giới hạn `minZoom`–`MAX_ZOOM` với lăn chuột), kéo hai ngón pan theo trung điểm (`pinchPanDelta`, mặt sàn dưới ngón đi theo ngón), cùng giới hạn pan với phím. Canvas `#scene` có `touch-action: none` nên trình duyệt không zoom hay cuộn trang. Pan mép màn tắt khi đang có ngón chạm. |

Tâm xoay chỉ pan trong `extent` nới thêm 6 đơn vị mỗi bên. **Đặt lại camera** về góc, độ cao và zoom 1 mặc định, tâm ở giữa tòa nhà (phòng chính cộng khu mở rộng, `ShopView.center`). Khi quán đã mở rộng và màn dọc hẹp, cửa quán nằm ngoài màn. Lúc đó `CameraController.setHome` dời tâm ngang về phía cửa, vừa đủ để thấy cả cửa. Zoom giữ nguyên, để khách không nhỏ hơn cỡ chạm.

Ở Main Menu, camera tự quay `MENU_SPIN` = 0,08 rad/s (`spinMenuCamera` trong `src/ui/core/startup.ts`). Khi `world.reducedMotion()` trả true (cài đặt `reduce`, hoặc `system` kèm `prefers-reduced-motion`) thì camera menu đứng yên (#79).

Tốc độ xoay theo cài đặt `cameraRotateSpeed` (Cài đặt → Tốc độ xoay camera). `ROTATE_SPEED_SCALE` nhân `KEY_ROTATE_SPEED` và `DRAG_ROTATE_SPEED` với 0,6 (`slow`), 1 (`normal`) hay 1,5 (`fast`). `world.setCameraRotateSpeed()` đổi tốc độ ngay khi chơi.

## Hợp đồng Command và GameEvent

Kiểu đầy đủ ở `src/sim/types.ts`. `dispatch` trả `false` khi lệnh không áp dụng được lúc đó (sai pha, sai id, thiếu tiền…). UI dùng giá trị này thay vì tự kiểm luật.

Cú bấm vào khách, máy pha hay bàn đổi thành lệnh qua `commandForCustomer` và `commandForHit` (`src/ui/core/serveCommands.ts`, không import three; `labels.ts` và `picking.ts` re-export). Phím **F** gửi đúng lệnh mà cú bấm sẽ gửi. Nút "Phục vụ việc tiếp theo" làm cùng việc, và chỉ hiện khi có focus bàn phím (`src/ui/hud/serveNext.ts`). Thứ tự chọn việc: bưng ly đã xong → pha đơn chờ → nhận order người đầu hàng → thu tiền bàn → dọn bàn. Việc người chơi đã xếp hoặc nhân viên đang làm thì bỏ qua (#87).

| Command | Khi nào |
| --- | --- |
| `start_day` | Chuẩn bị → mở cửa. |
| `next_day` | Từ báo cáo sang ngày mới (pha `preparation`). Tuần đã chấm điểm (`week.result`) thì mở luôn tuần tiếp theo. |
| `set_menu_item` | Bật/tắt món; bật món chưa mở khóa (theo cấp quán hay lịch tuần) trả `false`. |
| `set_item_price` | Đặt giá menu của một món (#131), chỉ lúc `preparation`; giá phải là bội 1.000 đ trong 70–150% giá gốc (`itemPriceBand`, `src/sim/menuPrice.ts`). Sai pha, ngoài khoảng, hay món khách đoàn đã trả trước hôm nay (`itemPriceLock`, #208): `false` kèm `notify` lỗi; id lạ: `false`, không `notify`. |
| `buy_ingredient`, `apply_restock` | Nhập hàng theo gói, hoặc theo gợi ý nhập tự động. `apply_restock` mua từng dòng gợi ý theo thứ tự danh mục, bỏ dòng không đủ tiền và gửi `notify` "Thiếu X đ để nhập …" kèm tên các nguyên liệu bị bỏ; mỗi dòng mua được phát một `spend`. Không đủ tiền (kể cả đang âm) vẫn mua chịu được 1 gói của nguyên liệu dưới mức cảnh báo (`canBuyOnCredit`); `apply_restock` cắt dòng đó còn 1 gói (`restockPlan`); nút "Gợi ý" của bảng Kho điền số gói theo cùng `restockPlan`, dòng không chịu được giữ nguyên cỡ gợi ý để hint nêu tên. Quán bị lương đẩy xuống âm với kho trống vì vậy vẫn mở bán được. |
| `hire_staff`, `fire_staff`, `assign_role`, `set_auto_assign` | Nhân viên. `hire_staff` trả `false` khi đội đã đủ `maxStaff(state)`. `fire_staff` sau khi mở cửa (pha `opening`, `peak`, `closing`) vẫn ghi lương ngày đó (đã nhân mức lương) vào `today.firedWages`; `settleDay` trả cùng lương cả đội. |
| `train_staff` | Đào tạo một nhân viên lên cấp kế tiếp (`trainStaff`). Chỉ trong pha `preparation`, cần đủ kinh nghiệm, tiền và Tem; không được thì trả `false` kèm `notify` lý do từ `canTrain` ([Nhân viên: đặc điểm và cấp](#nhân-viên-đặc-điểm-và-cấp)). |
| `claim_daily_gift` | Nhận quà ngày (`claimDailyGift`), mọi pha. `dateKey` là ngày trên máy `'YYYY-MM-DD'` do UI gửi; đã nhận hôm nay, ngày sai hay lùi lại thì trả `false` kèm `notify` ([Quà ngày, Tem và thành tựu](#quà-ngày-tem-và-thành-tựu)). |
| `set_uniform` | Đổi đồng phục của cả đội (`state.uniform`), mọi pha. Id lạ hay bộ chưa mở ở cấp quán hiện tại trả `false` kèm `notify`; chọn lại bộ đang mặc trả `true`, không phát sự kiện ([Đồng phục](spec/p30-characters.md#đồng-phục)). |
| `set_assist` | Bật/tắt "Khách kiên nhẫn hơn" (#137, `state.assist.patience`), mọi pha, luôn trả `true`. Chỉ khách vào sau đó có `maxPatience` × `ASSIST_PATIENCE_MULT` (1,5, nhân sau khi làm tròn, không rút thêm RNG) và cờ `Customer.assisted`; khách đang trong quán giữ nguyên. Sao đánh giá tính `waitShare` theo patience chưa nhân, nên cùng số phút chờ cho cùng số sao. Ngày có khách như vậy ghi `DayStats.assisted`, kéo theo `DailyReport.assisted` và `WeekResult.assisted` ("Có hỗ trợ" trên báo cáo); điểm, cúp, thưởng tính như thường. Gửi từ Cài đặt › Trợ năng (chỉ khi có ván) và menu Tạm dừng. |
| `buy_upgrade`, `start_campaign` | Nâng cấp, marketing. Mua nâng cấp chưa mở khóa (theo cấp quán hay lịch tuần) trả `false`. |
| `remove_decor` | Gỡ 1 cấp trang trí không có chỗ ngồi (cây, tranh, đèn, biển neon, kệ sách, máy hát đĩa, góc sofa), hoàn 50% tiền cấp đó; cấp 0 hay món không gỡ được trả `false`. |
| `set_policy` | Đặt quyết định giá hay lương (`low` / `standard` / `high`). Chỉ trong pha `preparation`; pha khác trả `false` kèm `notify`. Sau khi nhận khách đoàn, quyết định giá cũng trả `false` kèm `notify` tới hết ngày (`policyRefusal`, #208). |
| `set_sell_way` | Chọn cách bán của tuần (`soft` / `high` / `hands`, #268). Chỉ nhận ở tuần có chuyện, sáng đầu tuần, trước khi mở cửa (`canSetSellWay`). Đã nhận khách đoàn thì trả `false` kèm `notify`; xem [Chuyện của phố](#chuyện-của-phố-268). |
| `set_speed`, `set_paused` | Nhịp game. |
| `take_order`, `brew`, `deliver`, `collect_cash`, `clean_table` | Người chơi tự phục vụ (từ cảnh 3D). |
| `answer_event` | Trả lời sự kiện có lựa chọn của hôm nay (#133): `accept: true` là Nhận, `false` là Bỏ qua. Chỉ trong pha `preparation`, chỉ ngày có sự kiện `kind: 'decision'`, mỗi ngày một lần. Nhận mà thiếu tiền hay nguyên liệu thì trả `false` kèm `notify`, ngày vẫn chưa trả lời. Mở cửa khi chưa trả lời thì `start_day` ghi `declined`. Xem [Sự kiện ngày (#133)](#sự-kiện-ngày-133). |
| `set_object_away` | Cất (`away: true`) hoặc bày một món đồ khách tặng (#257), ở mọi pha. `objectId` là id của người tặng. Quán chưa có món đó thì trả `false`. Lệnh chỉ đổi cờ `away`, không đổi con số nào và không rút RNG. |

| GameEvent | Ai dùng |
| --- | --- |
| `doorbell`, `brew`, `cash`, `angry`, `served`, `cleaned` | Âm thanh (trừ `cleaned`), hiệu ứng trong cảnh; `served`/`angry` còn sinh review. |
| `named_guest_arrived` | Một khách có tên quay lại (#246). Kèm `customerId`, `guestId`, câu nói `line` (`good`, `wait`, `sold_out`, `friend`, `object`) và món `itemId`. `src/ui/hud/guestTags.ts` hiện câu đó ở cửa trong 4 giây. Lần tới đầu tiên không phát sự kiện. |
| `named_guest_gift` | Khách có tên vừa được phục vụ thì tặng quán món đồ (`stage: 1`) hoặc đổi món đó một lần (`stage: 2`) (#257). Kèm `customerId`, `guestId`. `guestTags.ts` hiện câu nói 4 giây, rồi `game.ts` mới hiện toast có nút "Xem chuyện". Món đang cất thì đổi mà không phát sự kiện. |
| `notify`, `low_stock`, `review` | Toast. Khi báo cáo ngày hoặc tổng kết tuần đang mở, toast chờ tới sáng hôm sau (`Toasts.hold`), trừ toast có `now`. Toast đang chờ mất khi trang tải lại, nên tin quan trọng phải có trong báo cáo. `notify` mang `key` (khoá trong `src/i18n/vi.ts`) và `params`; toast hiện `t(key, params)` theo ngôn ngữ đang chọn. Trường `text` là cùng câu đó bằng tiếng Việt, giữ cho code cũ đọc trong lúc chuyển UI sang key (#134). Xem [Chuỗi hiển thị (#134)](#chuỗi-hiển-thị-134). |
| `spend` | Toast; `kind: 'upgrade'` còn phát âm `upgrade`. Phát mỗi lần trừ tiền thành công khi nhập một nguyên liệu (`restock`), mua nâng cấp (`upgrade`) hay chạy marketing (`campaign`); kèm `label` (tên; nâng cấp ghi thêm cấp mới, ví dụ "Máy pha lên cấp 2"), `amount` và `moneyLeft` (tiền còn lại). Đây là thông báo duy nhất của giao dịch, không kèm `notify` thành công. Giao dịch bị từ chối không phát. |
| `level_up` | Quán lên cấp lúc `closeDay`; kèm `level` mới và `unlocks` (món, nâng cấp, dụng cụ còn khóa ngay trước lần lên cấp này, `levelUnlocks`). Toast, âm `levelup`, `fresh`. |
| `week_unlocks` | Sáng ngày trong tuần có mở khóa theo lịch; kèm `day` (ngày trong tuần) và `unlocks`. Toast, `fresh`. |
| `phase` | Đổi pha trong ngày. |
| `dayEnded` | Báo cáo đã nằm trong `state.lastReport`; shell tự lưu vào slot `auto` và chuyển kết quả cho Daily Report. |
| `week_ended` | Ngày 7 của tuần vừa đóng, ngay sau `dayEnded`; kèm `result` (cũng nằm trong `state.week.result`). |
| `staff_promoted` | `train_staff` thành công; kèm `staffId` và `level` mới. Toast. |
| `gift_claimed` | `claim_daily_gift` thành công; kèm `streak` (ngày 1–7 của chuỗi), `money`, `tickets`. Toast. |
| `tickets_earned` | Mỗi lần cộng Tem; kèm `amount`, `total` (số dư sau khi cộng) và `reason` (`gift`, `achievement`, `special_order`, `vip`, `challenge`, `regular_milestone`, `inspection`). Không có toast riêng: toast của quà, thành tựu, đơn đặc biệt và VIP cùng khung đã ghi số Tem. |
| `achievement_unlocked` | Lúc `closeDay`, mỗi mốc thành tựu mới đạt; kèm `id` và `tier` (1–3). Toast. |
| `challenge_completed` | Lúc `closeDay`, khi thử thách tuần đạt mục tiêu (một lần mỗi tuần); kèm bản sao `challenge`. Ngay sau là `tickets_earned` với `reason: 'challenge'`. Dành cho toast. |
| `special_order` | Đơn đặc biệt xong (`status: 'completed'`, lúc giao đủ) hoặc hụt (`failed`, quá hạn hay hết ngày); kèm `itemId`. Toast. |
| `vip_arrived` | Khách VIP vào cửa, ngay sau `doorbell`; kèm `customerId`. Toast. |
| `regular_arrived` | Khách quen có tên vào cửa, ngay sau `doorbell`; kèm `customerId`, `regularId` và `visits` (tính cả lần này). Toast, cách nhau ít nhất 20 giây thật (`REGULAR_TOAST_GAP_MS`). |
| `uniform_changed` | `set_uniform` đổi sang bộ khác; kèm `uniformId`. Không có toast; cảnh 3D đọc `uniformOf(state)` mỗi khung hình để mặc đồ cho nhân viên và người chơi. |

Để thêm tính năng mới:

1. Thêm biến thể vào `Command`.
2. Xử lý lệnh trong `dispatch` (`src/sim/index.ts`).
3. Viết test ở `tests/sim/`.
4. Nối UI.

Nếu UI cần biết chuyện gì vừa xảy ra, thêm biến thể `GameEvent`. Không so sánh state giữa hai khung hình.

### Chuỗi hiển thị (#134)

`src/sim` không viết câu thông báo. Lớp sim gửi khoá và giá trị, lớp UI dịch khoá thành chữ.

| File | Vai trò |
| --- | --- |
| `src/i18n/vi.ts` | Danh mục tiếng Việt, nguồn của mọi khoá (`MessageKey`). Các khoá `regulars.*` đi cùng chunk game: file nào đọc chúng thì import `src/i18n/viRegulars.ts` (#277). |
| `src/i18n/en.ts` | Danh mục tiếng Anh, chunk riêng `en-*.js` (#191). Thiếu hay thừa một khoá so với `vi` là lỗi `tsc`. Không import tĩnh file này từ `src/`. |
| `src/i18n/format.ts` | `formatMessage(locale, key, params)`, thuần, không DOM. Chỗ trống: `{x}` (chuỗi giữ nguyên, số theo ngôn ngữ, không nhóm nghìn), `{x:money}` (vi: `25.000đ`, en: `25,000 ₫`), `{x:clock}` (`11:42`), `{x, plural, one {…} other {…}}` (`Intl.PluralRules`). `loadLocale('en')` tải danh mục tiếng Anh. Trước khi tải xong, `formatMessage('en', …)` trả câu tiếng Việt. |
| `src/sim/notify.ts` | Chỗ duy nhất trong sim phát `notify`: `notify(state, level, msg(key, params))`. `messageText` cho câu tiếng Việt của các hàm lý do cũ (`canTrain`, `styleBlockedReason`…). |
| `src/sim/messageNames.ts` | Tham số mang id thay cho tên (`NAME_PARAMS`): `item`, `ingredient`, `unit`, `upgrade`, `need`, `style`, `campaign`, `uniform`, `role`, `event`; danh sách `items`, `ingredients`, `roles` nối id bằng `,`. Tham số `person` giữ tên nhân viên như đã lưu. `namedText(m)` điền tên tiếng Việt từ danh mục `vi` cho `text` mà sim còn lưu. `viName`, `viText` cho sim đọc chữ tiếng Việt của một id. |
| `src/ui/core/names.ts` | Tên và mô tả của bảng dữ liệu theo ngôn ngữ đang chọn (`itemName`, `upgradeName`, `styleName`, `challengeText`, `runName`…), đọc khoá `data.<bảng>.<id>.name`/`.desc`. `localMessage(m)` dịch một `Message` có tham số mang id và đưa `person` qua `personName`. `spendLabel(e)` viết dòng chi tiền từ `id`, `level`, `person` của sự kiện `spend`. `reviewText(r)` viết câu đánh giá từ `textId`. |
| `src/ui/core/i18n.ts` | `t(key, params)` theo ngôn ngữ đang chọn; mặc định `vi`. `setLocale` đổi ngôn ngữ; gọi `loadLocale` trước. |
| `src/ui/core/personName.ts`, `src/ui/core/regularNames.ts` | Tên người game tự đặt (nhân viên, khách quen, tác giả review). Ở `vi` giữ nguyên. Ở `en` bỏ dấu (`latinize`) và bỏ từ xưng hô ("Cô Lan" → "Lan"). Tên quán người chơi đặt thì không đổi. |
| `src/ui/core/l10n.ts` | `money`, `moneyShort`, `moneyTitle`, `rating`: số đứng riêng trong UI theo ngôn ngữ đang chọn. Trong câu của danh mục thì dùng `{x:money}`. |

Luật:

1. Thêm thông báo mới: thêm khoá vào `vi.ts` và `en.ts`, rồi gọi `notify(state, level, msg('khoá', { … }))`.
   `params` phải có đúng tên các chỗ trống của chuỗi `vi` (`ParamsOf` trong `format.ts`). Sai, thiếu hay thừa một tên là lỗi `tsc`.
2. Không truyền chữ tiếng Việt viết sẵn vào `msg(…)`, kể cả qua biến, hàm, tham số hay import. Test `tests/i18n/sim-notify-lint.test.ts` bắt lỗi này.
   Luật 4 của test lần ngược từng giá trị trong `params` (`tests/i18n/notify-flow.ts`). Khai báo trong `src/sim/data/` được miễn; ngoại lệ khác ghi trong `FLOW_ALLOWED` kèm lý do.
3. Bảng dữ liệu (`src/sim/data`) chỉ giữ id và số, không giữ `name`, `description`, `unit`, `effect`. Chữ của bảng nằm ở `src/i18n/{vi,en}/data.ts`; tên vai (`data.role.*`) và câu đánh giá (`data.review.*`) nằm ở `simNames.ts`. Sim đọc chữ tiếng Việt qua `src/sim/messageNames.ts`, UI đọc qua `src/ui/core/names.ts`. Thêm một hàng vào bảng thì thêm khoá `data.*` của hàng đó: `tests/i18n/data-names.test.ts` đỏ khi thiếu khoá. Câu của sim có tên thì gửi id, không gửi tên.
   `tests/i18n/sim-ids.test.ts` đỏ khi `src/sim` có chuỗi tiếng Việt ngoài danh sách ngoại lệ.
4. `tests/i18n/catalogue.test.ts` so câu tiếng Việt của từng khoá với câu sim viết trước #134.
5. Vùng Màn hình (`src/ui/screens/*` trừ `weekEnd.ts`, `src/ui/core`, file gốc `src/ui/*.ts`, `src/main.ts`, `src/render`) lấy chữ từ `src/i18n/{vi,en}/screens.ts`, khoá bắt đầu bằng `screens.`. Gọi `t()` lúc dựng phần tử, không gọi ở cấp module. Hằng số tiếng Việt mà test cũ còn đọc (`ASSIST_LABEL`, `SEED_ERROR`…) lấy bằng `formatMessage('vi', …)`.
6. `tests/i18n/screens-area.test.ts` dựng từng màn của vùng với `setLocale('en')` và bắt chữ tiếng Việt hay khoá thô còn sót. Test này cũng quét mã của vùng: dòng mã có chữ tiếng Việt phải nằm trong danh sách ngoại lệ, kèm lý do.
7. Chữ tiếng Việt chỉ nằm trong `src/i18n/`. `tests/i18n/no-vietnamese-code.test.ts` đọc mọi file `.ts` khác trong `src/` và đỏ khi chuỗi, template, regex hay tên biến có chữ Việt. Comment được miễn. Ngoại lệ ghi trong `ALLOWED`, mỗi dòng một lý do.
   Mã UI không gọi `formatMessage('vi', …)`, trừ hằng số mà `src/` không đọc (hằng số đó chỉ để test so chữ).
8. Người chơi chọn ngôn ngữ ở Cài đặt, nhóm "Ngôn ngữ / Language" (`settings.language`). Lần chạy đầu chưa lưu ngôn ngữ thì theo `navigator.language`: `vi*` là tiếng Việt, còn lại là tiếng Anh (`detectLanguage`). Script boot trong `index.html` dùng cùng luật đó để đặt `<html lang>` và chữ màn boot trước lần vẽ đầu.
9. Đổi ngôn ngữ không tải lại trang. Thứ tự:
   1. `menuShell.ts` gọi `setLocale` và đặt `<html lang>`.
   2. Menu chính và Cài đặt dựng lại tại chỗ (`ScreenManager.replace`).
   3. `game.ts` `relocalize()` dựng lại HUD, Daily Report và các màn của ván. Report mới nhận lại dòng lưu, tab đang mở và cờ đã bắn pháo giấy (`carry`/`restore`).
   4. Ván đang chơi, slot, `runId` không đổi. Panel đang mở thì đóng, toast thì xoá.
   Thành phần mới có chữ dựng một lần thì phải dựng lại được trong bước 3, hoặc có `relabel()`. `tests/ui/language.test.ts` giữ luật này; `tests/integration/english-ui.test.ts` chơi một tuần bằng tiếng Anh và đỏ khi màn nào còn chữ Việt.

## Vòng ngày

```mermaid
stateDiagram-v2
  [*] --> preparation: New Game / next_day
  preparation --> opening: start_day (07:00)
  opening --> peak: 11:00, 17:00
  peak --> opening: 13:00, 19:00
  opening --> closing: 20:00
  closing --> report: khách cuối rời quán
  report --> preparation: next_day
```

| Pha | Đồng hồ | Việc chính |
| --- | --- | --- |
| `preparation` | Dừng ở 07:00 | Bảng chuẩn bị ở dock giữa đáy; nút **Mở cửa** trên HUD. |
| `opening` | Chạy | Khách đến theo tốc độ cơ bản. HUD ghi kèm mốc kế tiếp có tên: "Mở cửa · cao điểm lúc 11:00", sau cao điểm cuối là "đóng cửa lúc 20:00" (`openingNext`, `src/ui/core/phase.ts`, UX-606). |
| `peak` | Chạy | Khách đến nhiều hơn. |
| `closing` | Chạy | Không nhận khách mới. |
| `report` | Dừng | `closeDay` đã trả lương, cập nhật rating, chấm nhiệm vụ ngày, cộng XP và lên cấp, dựng `DailyReport`, chốt đơn đặc biệt và chấm thành tựu; UI hiện Daily Report (`src/ui/report`). |

Khi quán trống trong pha `closing`, sim gom tiền trên bàn, dọn bàn, gọi `closeDay` (`src/sim/report.ts`) rồi phát `dayEnded`. Thứ tự trong `closeDay`:

1. `settleDay` (ghi giá vốn, trả lương), `updateRating`, `scoreProgression` (nhiệm vụ, XP, lên cấp), dựng `DailyReport` vào `state.lastReport`.
2. Ngày cuối tuần: `scoreWeek`, `summarizeWeek`, `grantWeekReward`.
3. `endOfDayStaffGrowth`: chưa làm gì (cấp chỉ lên khi đào tạo).
4. `endOfDaySpecialOrder`: đơn còn `active` thành `failed`, chép đơn vào `report.specialOrder`, xóa `state.specialOrder`.
5. `endOfDayRetention`: cộng ngày vào `retention.lifetime`, chấm thành tựu, ghi `report.achievements`. Chạy sau bước 2 nên tuần 3 cúp được tính ngay tối ngày 7.

`next_day` làm các việc sau:

- Đẩy `state.today` vào `state.history` (giữ `HISTORY_DAYS` = 28 ngày gần nhất).
- Tăng ngày và chọn thời tiết mới.
- Chạy tiếp chiến dịch marketing.
- Phân vai nhân viên và rút nhiệm vụ mới cho ngày mới.

Ván có tuần thì trong tuần 1, sáng ngày có mở khóa phát `week_unlocks`. Sáng ngày 7 tặng cấp 1 Mở rộng diện tích nếu quán chưa có. Tối ngày 7 mỗi tuần, `closeDay` chấm điểm tuần vào `state.week.result` và thêm một dòng vào `state.week.archive`. Sau đó sim phát `week_ended`, và `next_day` mở tuần tiếp theo ([Mục tiêu tuần](spec/week-7-days.md#mục-tiêu-tuần)).

### Cấp quán và nhiệm vụ

Hệ cấp quán ở `src/sim/progression.ts` và bảng cấp `src/sim/data/levels.ts`:

| Khái niệm | Chi tiết |
| --- | --- |
| Cấp (`state.shopLevel`, 1–10) | Cấp 1–6 mở thêm món và nâng cấp, tới cấp 6 (`FULL_UNLOCK_LEVEL`) đủ 11 món và 18 trong 19 nâng cấp gốc. Cấp 7 mở Tháp cold brew và món Cold brew, cấp 8 mở Lò nướng, Bánh quy sô-cô-la và góc sofa; cấp 9–10 không mở gì mới ([spec/p31-equipment.md](spec/p31-equipment.md)). Mỗi cấp 7–10 nâng trần một số nâng cấp lên 1 (`maxLevelBonus`): 7 máy cao cấp + máy xay hạt + mở rộng diện tích (cấp 3), 8 bàn ghế + tủ bánh, 9 đèn + máy sinh tố + mở rộng diện tích (cấp 4), 10 máy cao cấp + máy rửa ly. Mỗi cấp mở rộng thêm một cột 3 bàn vào khu mở rộng, khu rộng thêm 2 đơn vị (`expansionArea`). `maxUpgradeLevel(state, id)` = `maxLevel` + phần cộng; cấp vượt `maxLevel` lấy giá và cấp quán cần riêng từ `extraLevels` ([báo cáo](reports/p23-long-economy.md)). Nhóm `tools` là 7 dụng cụ (`grinder`, `pastry_case`, `blender`, `ice_maker`, `dishwasher`, `cold_brew_tower`, `oven`), cũng là nâng cấp `category: 'equipment'` và mở khóa, mua như nâng cấp khác. `isUnlocked(state, kind, id)` trả `true` khi cấp hiện tại đạt cấp mở khóa, hoặc khi ván có `state.week` và ngày trong tuần 1 đã tới ngày mở theo lịch (từ tuần 2 cả lịch đã mở) ([spec/week-7-days.md](spec/week-7-days.md)). |
| Tuần (`state.week`) | Ván mới chơi liên tục từng tuần 7 ngày; tuần 1 mở khóa thêm theo lịch `WEEK_UNLOCKS` ([Tuần 7 ngày](#tuần-7-ngày)). Save không có `week` chỉ mở khóa theo cấp. |
| XP (`state.xp`) | Mỗi khách phục vụ +2, mỗi review 4–5 sao trong ngày +6, mỗi nhiệm vụ hoàn thành cộng thưởng XP; tổng nhân `xpMult` của độ khó (Dễ 1,25 · Vừa 1 · Khó 0,8). Cộng lúc `closeDay`; qua ngưỡng `xpToReach` (cấp 2–10: 1100, 3500, 7000, 12000, 19000, 27000, 37000, 49000, 63000) thì lên cấp và phát `level_up`. Mốc thiết kế: chiến lược mẫu ở Vừa lên cấp 2 vào ngày 2–4, cấp 6 vào ngày 20–35 (`tests/integration/level-balance.test.ts`). |
| Nhiệm vụ ngày (`state.missions`) | 3 nhiệm vụ rút từ pool 6 loại bằng hash(`seed`, `day`) — không rút từ `rngState`, nên cùng seed ra cùng nhiệm vụ. Mục tiêu N theo cấp. Chấm lúc `closeDay`; nhiệm vụ xong thưởng 50–70 XP và 80.000–120.000 đ. Kết quả nằm trong `DailyReport` (`missions`, `xpGained`, `levelUp?`). Ngày không có khách thì không nhiệm vụ nào tính; nhiệm vụ "giữ dưới ngưỡng" (`no_stockout_loss`, `low_abandon`, `food_cost`) cần ít nhất một món bán ra mới tính đạt (#88). Nhiệm vụ không có giá trị (`food_cost` khi chưa có doanh thu) giữ `progress: null`. |
| Tiến độ nhiệm vụ | `missionProgress(state, mission)` trả `{ value, ratio, met }` từ số liệu đang chạy của ngày: `value` theo đơn vị nhiệm vụ, `ratio` 0..1 cho thanh tiến độ (nhiệm vụ "đạt tối thiểu" là `value / target`; nhiệm vụ "giữ dưới ngưỡng" là 0 khi chưa bán món nào, 1 khi còn trong ngưỡng, giảm khi vượt), `met` là kết quả nếu ngày kết thúc lúc đó. Hàm thuần, `closeDay` chấm bằng chính hàm này. Chỉ đọc trường có giá trị trong ngày: `food_cost` = `ingredientCostUsed(state)` / doanh thu, `value` là `null` (UI ghi "—", cả bảng Nhiệm vụ lẫn báo cáo) khi chưa có doanh thu; `end_rating` = `nextRating(state, today.ratingStart)`, đúng số `updateRating` ghi lúc chốt ngày, làm tròn bằng `shownRating`. Mọi chỗ so sao với mục tiêu và `formatRating` đều dùng `shownRating` (`src/i18n/shownRating.ts`, #245), nên kết quả luôn khớp số người chơi thấy. |

### Tuần 7 ngày

Mọi ván mới chơi liên tục từng tuần 7 ngày. Mỗi tuần có sự kiện, thời tiết, mục tiêu và chấm điểm. Tuần 1 có thêm lịch mở khóa. Luật và con số ở [spec/week-7-days.md](spec/week-7-days.md); code ở `src/sim/week.ts` và `src/sim/data/week.ts`.

| Phần | Chi tiết |
| --- | --- |
| `state.week` (`WeekState`) | `length` (7), `index` (tuần thứ mấy, từ 1; `weekIndex(state)` coi thiếu là 1), `startedDay`, `plan` (7 `DayPlan`: `day`, `weather`, `event`), `goal` (`WeekGoal`: `revenue`, `stars`), `result?` (`WeekResult` của tuần vừa xong), `archive?` (`WeekSummary[]`, một dòng mỗi tuần đã xong), `challenge?` (`WeekChallenge`, thử thách phụ từ tuần 5). `createNewGame` điền tuần 1, chưa có `result` và `archive`. Ngày trong tuần `weekDay(state)` = `state.day − startedDay + 1`. |
| Lịch sự kiện | `rollWeekPlan(seed, weekIndex)` rút từng ngày từ hash(`seed`, tuần, ngày, lần rút), không đọc hay đổi `state.rngState`: cùng seed luôn ra cùng lịch cho từng tuần, dù người chơi làm gì. Tuần 1 dùng thẳng `seed` nên giữ lịch cũ. Tuần sai luật (`isValidWeekPlan(plan, weekIndex, prev?)`) rút lại; 64 lần không được thì dùng `FALLBACK_PLAN`. Tuần 1–2 rút theo `EVENT_WEIGHTS` cũ, nên lịch không đổi (`tests/sim/fixtures/week12-plans.json`). Từ `NEW_EVENTS_FIRST_WEEK` (3) rút theo `LATE_EVENT_WEIGHTS` và so với tuần trước: hàm rút lần lượt tuần 2 tới tuần cần tìm, nên lịch vẫn chỉ phụ thuộc seed và số tuần. Không ra được thì dùng `lateFallback` (hai tuần dựng sẵn, đổi theo chẵn lẻ). |
| Mục tiêu | `weekGoal(difficulty, index)`: tuần 1 là `WEEK_GOALS` (có mục tiêu lợi nhuận riêng). Từ tuần 2, doanh thu là `WEEK_GOAL_BASE` × `weekGoalMult`. |
| Thưởng cúp | Tuần được ≥ 2 cúp: `closeDay` gọi `grantWeekReward` cộng `weekReward(difficulty, cups)` (`WEEK_REWARDS`) vào tiền, phát `notify` và ghi lại `money` của báo cáo ngày. |
| Sang tuần mới | `next_day` khi có `result`: tạo tuần `index + 1` bắt đầu từ ngày mới, `plan`, `goal` và `challenge` theo index mới, giữ `archive`. |
| Thử thách tuần (E-16) | Từ `CHALLENGE_FIRST_WEEK` (5), `rollWeekChallenge(seed, index)` chọn 1 trong 6 mẫu `WEEK_CHALLENGES` (`src/sim/data/challenges.ts`) bằng hash(`seed`, tuần), không đọc hay đổi `state.rngState`; không lặp mẫu hai tuần liền; `sell_item` hash thêm món (món lịch tuần 1 mở). `endOfDayChallenge` (trong `closeDay`) cộng ngày vừa đóng vào `progress` đúng một lần (`settledDay`); đạt `target` thì `status: 'completed'`, phát `challenge_completed` và trả `reward.tickets` Tem một lần. `stars_week` thành `failed` khi một ngày đóng dưới `minStars`. `reward.unlock?` (`ChallengeUnlock`, hiện chỉ `kind: 'decor'`) để trống, dành cho epic tuỳ biến quán. `challengeProgress(state)` trả `{ value, target, done, failed }` cho UI, tính cả ngày đang mở. Không đổi điểm, cúp hay mục tiêu tuần. |
| Thời tiết | `startNextDay` vẫn gọi `rollWeather` (giữ nguyên chuỗi RNG), rồi ghi đè `state.weather` bằng thời tiết của `plan`. |
| Hệ số sự kiện | `dayArrivalMult` nhân vào `arrivalRate` (`customers.ts`); `dayIngredientPriceMult` nhân vào `effectiveUnitPrice` (`inventory.ts`), nên đổi cả giá mua gói lẫn giá vốn phần làm ra. Hệ số ở `DAY_EVENTS`. |
| Ngày 1 một mình (E-20) | `state.day === 1` và chưa thuê ai (`staff` rỗng): `arrivalRate` nhân thêm `FIRST_DAY_SOLO_ARRIVALS` (0,65), để người chơi một mình mất ≤ 10% khách. Thuê người hay từ ngày 2 thì hệ số là 1. |
| Mở khóa | `isUnlocked` trả `true` khi cấp quán đạt cấp mở, hoặc trong tuần 1 `weekDay` ≥ `dayUnlockDay(kind, id)` theo `WEEK_UNLOCKS`, hoặc từ tuần 2 món có trong lịch. Sáng ngày tuần 1 có mở khóa, `next_day` phát `week_unlocks`. |
| Bán thử (#214) | `src/sim/newItem.ts`. `newItemOffer(state)` trả món mà lịch tuần 1 mở sáng nay. Món đó phải đang tắt, chưa được trả lời và không thiếu dụng cụ (`menuBlockedMessage`). Tiền phải đủ nhập cả gợi ý kèm món đó (`restockShort` bằng 0), để nút Nhập gợi ý không bị khoá và danh sách không bị rút ngắn sau khi chạm. Hàm trả `null` ngoài giờ chuẩn bị. Bước 1 của bảng Việc hiện tên món, giá và nút **Bán thử** thay nút Sửa. Nút gửi `set_menu_item`. Bước 2 khi đó tính cả nguyên liệu của món. `answerNewItem` ghi món vào `state.newItemsAnswered` khi người chơi bật hoặc tắt món, hoặc mở cửa lúc lời mời còn hiện. |
| Mở rộng ngày 7 | Sáng ngày 7 tuần 1 (`expandShop`) mà `expand_area` còn cấp 0: `grantUpgradeLevel` lên cấp 1 không trừ tiền, phát `notify` "Quán mở rộng!". |
| Chấm điểm | Tối ngày cuối (`isLastWeekDay`), `closeDay` gọi `scoreWeek` lưu vào `state.week.result` và `summarizeWeek` thêm dòng vào `state.week.archive`; `endOfDay` phát `week_ended` sau `dayEnded`. Điểm = `weekScore` (60 phần doanh thu + 40 phần sao, mỗi phần chặn ở mục tiêu); cúp = `weekCups` (≥ 90 → 3, ≥ 70 → 2, ≥ 40 → 1). |
| UI | Cụm Hôm nay của HUD ghi "Ngày N" (`state.day`) trên dòng "Tuần T · d/7" (`weekLineLabel`; save không có `week` chỉ hiện "Ngày N"), icon thời tiết và chip sự kiện khi khác Ngày thường (`src/ui/hud/hud.ts`); bảng Việc có khối Hôm nay (`weekTodayLines` trong `src/ui/panels/tasks.ts`); `week_unlocks` và `week_ended` thành toast. Báo cáo ngày cuối tuần đổi nút chính thành **Xem tổng kết tuần**, ghi "Gợi ý cho tuần sau" và bỏ link mở bảng ở tab Chỉ số; nút chính mở màn Tổng kết tuần (`src/ui/screens/weekEnd.ts`): điểm, cúp, thưởng (`weekReward`), doanh thu và sao so mục tiêu, so với tuần trước (`weekCompare`, ẩn ở tuần 1), cột doanh thu 7 ngày đánh dấu `bestDay`, mục tiêu tuần tới (`weekGoal`) và cấp quán tiếp theo. **Sang tuần N+1** (nút chính) dispatch `next_day` rồi đóng màn; **Ván mới** (nút `btn-ghost`, UX-609) cần bấm 2 lần (lần đầu đổi nhãn thành "Bấm lần nữa để bỏ ván <tên quán>" trong `REPLAY_CONFIRM_MS`) rồi tạo ván mới cùng tên quán và độ khó, seed mới; **Về màn hình chính** và `Esc` về màn hình chính. **Chia sẻ** (#135) trong khối điểm vẽ thẻ kết quả tuần thành ảnh PNG (hàng Chia sẻ tuần). Dưới 480 px bảng so với tuần trước thành danh sách: nhãn, tuần này, Δ. |
| Chia sẻ tuần (#135) | `src/ui/share/weekCard.ts`. `weekCardData(state)` lấy số của tuần đã chấm bằng đúng các hàm định dạng của màn Tổng kết tuần, nên thẻ và màn có cùng số. Lần bấm **Chia sẻ** đầu tiên nạp `weekCard.ts` bằng `import()` (chunk riêng, `scripts/check-dist.mjs` kiểm). `renderWeekCard` chờ Nunito 400 và 700 cho mọi chữ trên thẻ, rồi vẽ thẻ 1080×1350 trên canvas 2D. Màu và font lấy từ token trên `:root`. Cúp, sao và thời tiết lấy từ atlas @2x; atlas chưa có sau `ATLAS_WAIT_MS` (3 s) thì thẻ không có icon. Trình duyệt nhận file (`navigator.canShare({ files })`) thì mở bảng chia sẻ; không thì tải `tuan-<N>-<quán>.png` (`downloadBlob` trong `src/ui/core/download.ts`). Huỷ chia sẻ thì không báo gì. `NotAllowedError` (hết hiệu lực cú bấm vì vẽ lâu) giữ ảnh cho lần bấm sau; lần sau vẫn lỗi thì tải ảnh. Màn đóng hay tuần đổi trong lúc vẽ thì bỏ ảnh. Trình duyệt không có `canvas.toBlob` thì không có nút. |

### Chuyện của phố (#268)

> **Ghi chú:** công tắc `STREET_STORIES` (`src/sim/data/street.ts`) đang **bật**. `GameState.streetStories` bật hoặc tắt luật cho một ván, dùng cho test. Ván tắt luật chạy như trước #268, trừ mốc 330 ly của thử thách `sell_item`.

Từ tuần 3, mỗi tuần có một chuyện của phố. Từ tuần 5, tuần lẻ có hai chuyện. Người chơi chọn một cách bán cho cả tuần. Cách bán lời nhất phụ thuộc cỡ quán, không chỉ phụ thuộc chuyện.

| File | Nội dung |
| --- | --- |
| `src/sim/data/street.ts` | Mọi con số: chuyện, cách bán, tỉ lệ khách chịu vào, sức làm, tỉ lệ mục tiêu theo chuyện và cặp chuyện. |
| `src/sim/street.ts` | Chuyện của tuần, cách bán, các hệ số đọc ở mỗi tick. |
| `src/sim/streetWeek.ts` | Mô hình quán, mục tiêu tuần, số cho màn thứ Hai, lý do cho báo cáo. |

Một tuần có luật mới khi và chỉ khi `state.week.street` tồn tại. Chỉ `startNextWeek` đọc công tắc và tạo khối này. Vì vậy ván cũ đang giữa tuần giữ mục tiêu cũ tới hết tuần.

**Chuyện.** `weekStories(seed, index)` băm `seed` và số tuần, không đọc `state.rngState`. Chuyện chính không lặp hai tuần liền.

**Trong tuần có chuyện:**

- `sellPriceMult`, `wageMult`, `staffSpeedMult` và `priceArrivalMult` đọc cách bán. `set_policy` trả `false`, và hai quyết định về `standard` khi tuần bắt đầu.
- Tuần `feast` + `rush`, `high` bán đắt hơn 50 % (`FEAST_RUSH_HIGH_PRICE_MULT`). Tuần `feast` khác bán đắt hơn 60 %.
- `hands` tăng tốc độ của cả nhân viên và người chơi (`playerSpeedMult`).
- Không khách nào bỏ đi ở quầy vì giá. Phần khách đó không vào quán (`itemWalkoutArrivalMult`).
- `weekUpgradeCharge` bằng 0: tiền nâng cấp không trừ vào lãi tuần.

**Lúc chọn cách bán.** `canSetSellWay` chỉ trả `true` trước khi mở cửa sáng đầu tuần. Khách đoàn đã trả trước theo giá hôm đó, nên nhận đoàn xong thì không đổi được cách bán trong ngày. Nếu lúc đó chưa chọn, quyền chọn còn tới sáng đầu tiên không có đoàn. Người chơi không chọn thì quán bán giá thường.

**Mục tiêu tuần** theo thứ tự:

1. `sizeOf` tính quán ở một ngày trung tính: trời nắng, giá gốc, đủ món đã mở, không chiến dịch.
2. Sức làm là min mềm (mũ `SOFT_MIN_POWER`) của hai giới hạn: đội làm việc và chỗ ngồi. Người phục vụ mang tối đa `CAPACITY_PER_SERVER` khách một ngày; phần còn lại người chơi và người pha chế tự mang. Cách `hands` nhân thêm `HANDS_CAPACITY_MULT`. Quán không có người phục vụ nhân `HANDS_ALONE_CAPACITY_MULT`, nhỏ hơn.
3. `servedOf` tính số khách phục vụ được theo từng giờ mở cửa. Giờ cao điểm có gấp 2,5 lần khách, nên quán vừa đủ sức cho cả ngày vẫn mất khách ở giờ đó. Tối đa `HOUR_CARRY_GUESTS` khách chưa kịp phục vụ chờ sang giờ sau.
4. `optionOf` tính số khách, sức làm và lãi ngày của mỗi cách bán. Mô hình coi như chiến dịch mạnh nhất đang chạy: cộng khách và trừ tiền chiến dịch. Kết quả là trung bình bảy ngày của lịch tuần (`state.week.plan`). Mỗi ngày đọc thời tiết, hội chợ và giá nguyên liệu của ngày đó (`demandsOf`).
5. `profitPerGuest` là phần còn lại của ngày chia cho số nhỏ hơn giữa số khách và sức làm. Phần còn lại chưa trừ lương thường, tiền nhà và tiền chiến dịch. Vì vậy số khách trong quán nhân `profitPerGuest` xếp ba cách đúng theo thứ tự lãi.
6. Cách lời nhất cho doanh thu và lãi của một ngày. Kết quả nhân `STREET_GOAL_SHARES[storySet(stories)]`, hệ số độ khó và hệ số cỡ quán (`streetSizeMult`). `STREET_GOAL_SHARES` giữ tỉ lệ riêng của từng chuyện và từng cặp chuyện.
7. Mục tiêu = các ngày đã ghi (`booked`) + hôm nay + các ngày còn lại theo cỡ quán hiện tại. Mọi ngày tính theo lịch tuần, đã rút xong từ sáng thứ Hai. Vì vậy mục tiêu không đổi khi ngày mưa hay ngày hội chợ tới. Mục tiêu chỉ đổi khi cỡ quán hoặc số sao đổi. Số sao đổi số khách tới (`expectedArrivals`).

Cách bán lời nhất được chọn cho cả tuần, không chọn riêng từng ngày.

`refreshStreetGoal` tính lại lúc sang ngày, lúc mở cửa, mỗi giờ, và sau mỗi lệnh đổi cỡ quán (`SIZE_COMMANDS`). Trước giờ mở cửa, hôm nay tính theo quán lúc đó. Vì vậy thuê người rồi cho nghỉ trước giờ mở cửa thì mục tiêu không đổi. Từ lúc mở cửa, hôm nay tính theo quán lớn nhất đã thấy trong ngày, so bằng doanh thu (`peak`). Vì vậy người chơi không hạ được mục tiêu bằng cách cho nhân viên nghỉ hay để dành tiền nâng cấp.

**Hàm đọc cho giao diện** (xuất từ `src/sim/index.ts`, không đổi state):

| Hàm | Trả về |
| --- | --- |
| `streetOf(state)` | Chuyện và cách bán của tuần; `null` khi tuần không có chuyện. |
| `canSetSellWay(state)` | Còn chọn hay đổi được cách bán không. |
| `sellWayOptions(state)` | Ba cách bán: số khách, sức làm, số khách phục vụ được, lãi mỗi khách, doanh thu, lãi. |
| `shopCapacity(state)` | Số khách quán làm kịp một ngày. |
| `bestSellWay(state)` | Cách mô hình coi là lời nhất. |
| `nextWeekStories(state)` | Chuyện của tuần sau. |
| `week.result.street` | `StreetResult`: mã lý do (`reason`) và các số của câu báo cáo, không có câu chữ. |

**Giao diện.** `src/ui/panels/street.ts` vẽ hộp chọn. `src/ui/core/streetText.ts` giữ tên chuyện, tên cách bán và câu lý do.

- **Bảng Việc sáng thứ Hai:** `streetBox` hiện chuyện của tuần và ba nút, mỗi nút một cách bán. Chọn xong, hộp chỉ còn chuyện và tên cách bán. Nút **Đổi** còn tới lúc mở cửa. Hộp không đánh dấu cách nào lời nhất.
- **Hình của mỗi cách:** `wayRows` đổi `sellWayOptions` ra 16 cột. Sức làm lớn nhất nằm ở cột 13. Mỗi khách bên trong đứng trên chồng xu cao 0 đến 10 xu, làm tròn 0,1 xu. Chiều cao tính lại theo số cột đã làm tròn. Khách màu xám là khách đứng ngoài. Vì vậy diện tích phần xu tỉ lệ với tiền còn lại của một ngày. Hai cách lãi gần nhau có diện tích gần nhau.
- **Câu giải thích số:** câu `street.counted` nằm dưới ba nút. Câu này nói số khách và lãi đã tính thời tiết, hội chợ và giá nguyên liệu của tuần. Các sự kiện khác không có hệ số khách hay giá, nên không nằm trong số. Câu `street.goalMoves` nằm ở khối Mục tiêu tuần sau khi chọn. Câu này nói mục tiêu chỉ đổi theo cỡ quán và số sao. Ván chơi tự do không có mục tiêu tuần, nên chỉ có câu đầu.
- **Câu về Giá cao:** tuần `feast` + `rush`, `highLessText` ghi Giá cao chỉ +50% vì hội có nhiều hàng quán. Câu này cũng ghi +60% của tuần `feast` khác.
- **Menu và Nhân viên:** `wayRow` thay hàng Mức giá và Mức lương. `highExpiry.ts` và `weekGoal.ts` không mời đặt mức Cao trong tuần có chuyện.
- **Tuần ngay trước tuần có chuyện:** sáng thứ Hai cả hai mức về Chuẩn. Vì vậy `highDaysLeft` không đếm qua Chủ nhật. Bảng Menu, Nhân viên và gợi ý mục tiêu (`sizeGoalHint`) đều đọc hàm này.
- **Khách đoàn sáng thứ Hai:** khi chưa chọn cách bán, lời mời đoàn nhắc chọn trước. Trả lời đoàn xong (Nhận hay Bỏ qua) thì câu nhắc mất.
- **Chân bảng Việc:** khi `wayMissing` đúng, chân bảng ghi "Chưa chọn cách bán tuần này." Người chơi vẫn mở cửa được.
- **Mẹo ở màn chờ tải:** `tipKeys` bỏ mẹo về Mức giá Cao khi công tắc `STREET_STORIES` bật.
- **Tổng kết tuần:** `streetSection` ghi chuyện, cách bán, một câu lý do (`reasonText`) và hai dòng số. Khối tuần sau ghi chuyện của tuần sau.
- **Chữ:** `src/i18n/vi/street.ts` không nằm trong `vi.ts`. `src/i18n/viStreet.ts` thêm các chuỗi này lúc chunk game nạp, nên chunk menu không nặng thêm.

Số đo và lý do chọn số: [reports/street-stories.md](reports/street-stories.md).

> **Lưu ý:** chạy `npm run sim:long -- street` sau khi sửa một số trong `src/sim/data/street.ts` hoặc mô hình trong `streetWeek.ts`. CI không chạy lệnh này. `npm run check` chỉ kiểm một mẫu nhỏ.

### Nâng cấp và dụng cụ

14 nâng cấp và 7 dụng cụ ở `src/sim/data/upgrades.ts`; mỗi loại có `category` (`equipment` / `space` / `decor`) và `effectPerLevel`. `totalUpgradeEffect(state.upgrades)` cộng dồn hiệu ứng mọi cấp đã mua:

| Trường hiệu ứng | Tác dụng trong sim | Áp ở |
| --- | --- | --- |
| `capacity` | Thêm chỗ ngồi (thêm bàn vào bố cục) | `upgrades.ts` (`addTables`) |
| `appeal` | +% khách đến | `customers.ts` |
| `foodAppeal` | +% khách gọi món ăn và mua kèm món ăn | `customers.ts` (`pickOrder`, `maybeAddOn`) |
| `brewSpeed` | Pha mọi món nhanh hơn | `orders.ts` (`brewSpeedFor`) |
| `coffeeBrewSpeed` | Pha đồ cà phê nhanh hơn | `orders.ts` |
| `coldBrewSpeed` | Pha đồ lạnh nhanh hơn | `orders.ts` |
| `foodBrewSpeed` | Làm món ăn nhanh hơn | `orders.ts` |
| `cleanSpeed` | Dọn bàn nhanh hơn | `orders.ts` (`cleanMinutes`) |
| `iceCostReduction` | Giảm chi phí đá cho đồ lạnh | `inventory.ts` |
| `ratingBonus` | +sao cộng vào mỗi đơn; phần tổng vượt `RATING_BONUS_SATURATION` = 0,5 (mức review và premium giá cao đã kịch) thành lượt khách, lợi suất giảm dần, tối đa +15% (`ratingBonusAppeal`), và thành giá bán: +3,5% cho mỗi 1 sao vượt, tối đa +3,5% (`ratingBonusPrice`). Kênh giá có lợi cả khi quán đã kín chỗ (#89) | `reviews.ts`, `rating.ts`, `customers.ts` (`arrivalRate`), `policies.ts` (`sellPriceMult`) |

Dụng cụ (`grinder`, `pastry_case`, `blender`, `ice_maker`, `dishwasher`, `cold_brew_tower`, `oven`) là nâng cấp `category: 'equipment'`. Điểm khác duy nhất: `LEVELS.tools` liệt kê chúng riêng để UI xếp vào nhóm Dụng cụ. Mua một cấp gọi `buyUpgrade`; cấp có `capacity` thì thêm bàn và chạy `relayoutTables`. Ở Vừa, cấp 1 của mỗi dụng cụ cấp 2–6 hoàn vốn trong ≤ 15 ngày (`tests/integration/level-balance.test.ts`). Trong tuần 7 ngày, mọi dụng cụ cấp 2–6 mở muộn nhất ngày 5 (`WEEK_UNLOCKS`). Tháp cold brew và Lò nướng không có trong lịch, chỉ mở theo cấp quán (7 và 8). Máy làm đá (ngày 2, giá gốc 60k) và máy rửa ly (ngày 4, giá gốc 400k) hoàn vốn trong tuần ở Dễ. Test `tests/sim/week-tool-payback.test.ts` kiểm điều này:

- Máy làm đá lãi ở mọi seed.
- Máy rửa ly lãi trung bình ở Dễ và lãi ít nhất một seed ở Thường.

Nội thất (`category: 'decor'`, `appeal` và `ratingBonus` nhỏ):

| Nội thất | Cấp quán mở | Cấp tối đa | Chỗ đặt (`DECOR_SLOTS`) | Tem mỗi cấp (`ticketCost`) |
| --- | --- | --- | --- | --- |
| `neon_sign` Biển neon | 3 | 2 | Tường trước, hai bên cửa | — |
| `bookshelf` Kệ sách | 4 | 2 | Sát tường trái cạnh quầy | — |
| `record_player` Máy hát đĩa | 6 | 1 | Đầu phải quầy sau | 3 |
| `sofa_corner` Góc sofa | 8 | 1 | Tường sau khu mở rộng; cần `expand_area` ≥ 1 | 5 |

`buyUpgrade` từ chối theo thứ tự sau:

1. Cấp tối đa.
2. Thiếu nâng cấp cần trước (`upgradeBlockedReason`, ví dụ góc sofa khi chưa mở rộng).
3. Thiếu tiền.
4. Thiếu Tem (`notify` "Thiếu N Tem").

Đủ thì trừ tiền và trừ Tem ở `ensureRetention(state).tickets`; nâng cấp không có `ticketCost` không đụng tới `state.retention`. UI đọc giá Tem của cấp kế tiếp bằng `nextUpgradeTicketCost(state, id)` (0 khi không cần, `null` ở cấp tối đa).

Món cần dụng cụ (`MENU_REQUIRES` trong `src/sim/upgrades.ts`, cùng mẫu `UPGRADE_REQUIRES`):

| Món | Cần | Khi thiếu | Khi mua cấp 1 dụng cụ |
| --- | --- | --- | --- |
| `cold_brew` Cold brew | `cold_brew_tower` ≥ 1 | `set_menu_item` bật món bị từ chối, `notify` lỗi "Cần Tháp cold brew" (`menuBlockedReason`) | `buyUpgrade` bật món nếu đã mở khóa, `notify` info "Món mới: Cold brew đã lên Menu" |
| `cookie` Bánh quy sô-cô-la | `oven` ≥ 1 | "Cần Lò nướng" | "Món mới: Bánh quy sô-cô-la đã lên Menu" |

Tắt món không cần dụng cụ. Món chưa mở khóa theo cấp vẫn báo "chưa mở khoá ở cấp quán này" trước. Dụng cụ không gỡ được nên điều kiện không mất.

Gỡ trang trí (`removeDecor`) áp cho mọi `decor` không có `capacity` (`isRemovableDecor`): cây, tranh, đèn và 4 nội thất trên. `window_bar` có bàn nên không gỡ được. Gỡ giảm 1 cấp, hoàn `DECOR_REFUND_SHARE` = 50% tiền của cấp đó theo `priceMult`, không hoàn Tem. `appeal`, `ratingBonus` và chỗ đặt trong `layout.decor` giảm theo cấp.

Mở rộng diện tích (`expand_area`, `category: 'space'`) có 4 cấp. `maxLevel` là 2; cấp 3 mở ở cấp quán 7, cấp 4 ở cấp quán 9 (`maxLevelBonus`). Giá cấp 3–4 ghi riêng trong `extraLevels` (13.000.000đ và 14.000.000đ ở Thường). Mỗi cấp thêm một cột 3 bàn vào khu `expansion` (`zoneTablePosition`) và nới khu thêm 2 đơn vị (`expansionArea`). Cấp 3 và 4 mỗi cấp thêm 1 chỗ nhân viên: `maxStaff(state)` = `BASE_MAX_STAFF` (6) + số cấp trên 2, tối đa `TOP_MAX_STAFF` (8). Giá từng cấp: [spec/p27-retention.md](spec/p27-retention.md#mở-rộng-diện-tích).

### Lên cấp, bậc nâng cấp và mục mới

Phản hồi khi quán tiến bộ nằm ở render và UI; sim không đổi. Save giữ `SAVE_VERSION` 3, vì bậc tính lại từ `state.upgrades` và mục "Mới" không vào save.

`upgradeTier(id, level)` (`src/sim/data/upgrades.ts`) là bậc hình 0–3 của một nâng cấp. Bậc là 0 khi chưa mua, còn lại là `min(UPGRADE_TIERS, ceil(level / ceil(maxLevel / UPGRADE_TIERS)))` với `UPGRADE_TIERS` = 3. Cấp vượt `maxLevel` (thưởng cấp quán) giữ bậc 3. `getShopLayout` ghi bậc vào `ShopLayout`:

| Trường | Bậc của |
| --- | --- |
| `machines[].tier` | `better_machine` cho máy `espresso` và `fast`; nâng cấp của chính nó cho 7 dụng cụ |
| `counter.tier` | `big_counter` |
| `furnitureTier` | `tables` (bàn, ghế) |
| `outdoorTier` | `outdoor_seating` (dù) |
| `decorTier` | Mỗi `DecorKind`: `plants`, `paintings`, `lights`, `neon_sign`, `bookshelf`, `record_player`, `sofa_corner` theo `plant`, `painting`, `light`, `neon`, `bookshelf`, `record_player`, `sofa` |
| `windowBarTier` | `window_bar`; cảnh 3D không có vật thể riêng cho nâng cấp này |

| Phần | Module | Cách chạy |
| --- | --- | --- |
| Máy và quầy theo bậc | `src/render/scene/equipment.ts` | `machineGeometry(m)` và `counterGeometry(width, level, tier)` dựng một mesh gộp theo bậc: bậc 0 vẽ như bậc 1 (hình gốc), bậc 2 thêm chi tiết chức năng và đế thép, bậc 3 đế vàng và huy hiệu sao vàng. Màu máy pha vẫn theo `quality`. `ShopView` dựng lại khi chữ ký máy hay quầy (có bậc) đổi. |
| Bàn ghế, dù, trang trí theo bậc | `src/render/scene/shop.ts` | `TIERED_GEOMETRY` (`table`, `chair`, `parasol`, `plant`, `painting`, `lamp`, `bulb`, `neon`, `neonTube`, `bookshelf`, `recordPlayer`, `sofa`) có hình cho từng bậc 1–3, cùng ngôn ngữ thép/vàng. Kệ sách, sofa và máy hát dựng theo `BOOKSHELF_SIZE`, `SOFA_SIZE`, `RECORD_PLAYER_MARGIN` của footprint. Biển neon treo bằng hai dây ngay trong tường trước (vẫn thấy khi tường hạ); bảng và ống neon là hai `InstancedMesh`, ống dùng `GLASS_MATERIAL`. Mỗi (vật, bậc) dựng một lần khi cần và giữ tới khi `ShopView` hủy; đổi bậc chỉ trỏ `InstancedMesh` sẵn có sang geometry khác (`setTier`), số mesh và draw call không đổi. Mỗi bậc không quá 1,6 lần số tam giác của bậc 1. |
| Lấp lánh và nảy khi mua | `src/render/scene/upgradeFx.ts` | `UpgradeFx.update(state, time)` chạy sau `ShopView.update` mỗi khung. Lần gọi đầu, và lần đầu sau khi đổi sang object state khác (tải save, ván mới), chỉ ghi mốc cấp của mọi nâng cấp; sau đó chỉ cấp tăng mới bắn. Mỗi lần bắn: `SPARKLES` (32, mức Thấp `SPARKLES_LOW` = 12) hạt sao vàng trong `SPARKLE_SECONDS` (0,9 s) tại `ShopView.upgradeAnchor(id)`; máy và quầy còn nảy (`bounceScale`, `BOUNCE_SECONDS` = 0,45 s), đồ instanced chỉ lấp lánh. Món đồ khách tặng (#257) lấp lánh tại `gifts.anchor(id)` khi dạng của món tăng. Mọi lần bắn dùng chung một `Points` và `Pool` tối đa `MAX_BURSTS` (3); lần thứ 4 lấy lại lần cũ nhất, khung hình không cấp phát. Giảm chuyển động (cài đặt hay `prefers-reduced-motion`) thì không bắn. |
| Icon theo bậc | `src/ui/core/icons.ts`, `src/ui/panels/upgrades.ts` | Mỗi hàng Nâng cấp vẽ `tierIcon(UPGRADE_ICONS[id], upgradeTier(...))` từ atlas `tiers` ([Icon và font](#icon-và-font)). Dòng phụ thêm `tierText`: "Bậc n/m" (m là bậc cao nhất nâng cấp đó đạt được ở cấp quán `MAX_SHOP_LEVEL`, vd Tháp cold brew 2), và "mua để lên bậc n+1" khi cấp kế tiếp đổi bậc. |
| Thẻ lên cấp | `src/ui/report/report.ts` | `levelUpBand` ở đầu tab Tổng kết: huy hiệu cấp 40 px bật lên (CSS, tắt khi giảm chuyển động), tên cấp, tối đa `LEVELUP_CHIPS` (3) chip icon chia nhóm Món mới / Nâng cấp / Dụng cụ, phần dư ghi "+N". Từ 1024 px chip nằm một dòng, thẻ cao tối đa 56 px. Thẻ là `role="status"` tại chỗ, không chặn thao tác. |
| Danh sách "mở gì" | `src/sim/progression.ts` | Bảng cấp và lịch tuần 1 có nhiều món trùng nhau. `stillLocked` bỏ thứ `isUnlocked` đã cho dùng. `levelUnlocks` (thẻ và toast lên cấp, dòng cấp sau ở Tổng kết tuần) và `tomorrowUnlocks` (thẻ Ngày mai) đều lọc qua hàm này. |
| Thẻ Ngày mai | `src/ui/report/report.ts` | `suggestions` vẽ theo thứ tự: chip Mở khoá, dòng thời tiết và sự kiện (`dayPlanText`), một gợi ý, nút mở bảng. `reportTomorrow` đọc `tomorrowUnlocks` và `tomorrowPlan` từ state, không lưu vào `DailyReport`. Báo cáo trong save cũ vì thế cũng có hai dòng này. Ngày không mở gì thì không có dòng Mở khoá. |
| Confetti | `src/ui/fx/confetti.ts` | Báo cáo có `levelUp` thì Daily Report nạp module bằng `import('../fx/confetti')` ở lần đầu cần (chunk riêng), rồi `burst(el)` một lần cho mỗi báo cáo. Canvas 2D phủ lên, `pointer-events: none`, `aria-hidden`; tối đa `CONFETTI_MAX` (90) mảnh trong một buffer cấp sẵn, `CONFETTI_MS` (1,4 s) rồi tự gỡ; đóng báo cáo thì dừng ngay. Trong lúc bắn, canvas đo lại theo cỡ host (`ResizeObserver`, không có thì `resize` của window) và ngắt nghe khi gỡ. Giảm chuyển động thì không nạp, không bắn. |
| Mục "Mới" | `src/ui/core/fresh.ts` | Store `fresh` gom id món, nâng cấp và công cụ (vào bảng Nâng cấp) trong `unlocks` của `level_up` và `week_unlocks`. Dock hiện chấm "Mới" (`.dock-new`) trên Menu/Nâng cấp khi bảng đó có id mới và đang đóng; hàng có id mới hiện nhãn "Mới" (`freshBadge`, `setFresh`) khi ô nhãn còn trống. Đóng hay chuyển khỏi bảng thì xóa id của bảng đó (`clearTab`); bắt đầu hay tải ván thì xóa hết (`onGameStart`). Chỉ sống trong phiên. |
| Âm thanh | `src/audio/` | `level_up` → `levelup`, `spend` có `kind: 'upgrade'` → `upgrade`. `levelup` thay tiếng báo và tiếng đóng cửa cùng khung; `close` thay tiếng báo cùng khung. Xem [Âm thanh](#âm-thanh). |
| Công tắc Menu gọn | `src/ui/panels/widgets.ts`, `menu.ts` | `toggle(..., { compact: true })` (class `toggle-compact`) bỏ chữ Bán/Không, vẽ track 40 × 24 và núm 14 px nằm trong dải vòng focus, trong vùng chạm 44 × 44; trình đọc màn hình đọc trạng thái từ `aria-checked`, tên từ `aria-label` "Bán <món>". Chỉ bảng Menu dùng bản gọn: mỗi món một hàng `.menu-row` với công tắc ở dòng đầu bên phải; tên và dòng "Giá … · lãi …%" xuống dòng được, không cắt chữ; nhãn trạng thái nằm dưới dòng giá. Nhãn "Thiếu <nguyên liệu>" là nút mở Kho (viền, bóng đáy, mũi tên); dòng đủ (giá, lãi mỗi ly, nóng/lạnh, phổ biến) nằm trong `title` của hàng và là mô tả của công tắc khi không có lý do khóa hay thiếu hàng. Công tắc ở bảng khác giữ bản có chữ. |

### Quyết định giá và lương

`state.policies` (`src/sim/policies.ts`) giữ hai quyết định, mỗi cái `low` / `standard` / `high`; thiếu thì là `standard`.

| Quyết định | `low` | `standard` | `high` | Áp ở |
| --- | --- | --- | --- | --- |
| Giá (`PRICE_POLICY`): giá bán × | 0,9 | 1 | 1,15 | `customers.ts` (`sellPrice`) |
| Giá: sao mỗi đơn và điểm ngày | +0,15 | 0 | −0,2 | `reviews.ts`, `rating.ts` (cộng với `ratingBonus`) |
| Giá: khách đến × | 1,06 | 1 | 0,92 | `customers.ts` (`arrivalRate`) |
| Lương (`WAGE_POLICY`): lương × | 0,85 | 1 | 1,2 | `economy.ts` (`totalWages`) |
| Lương: tốc độ làm × | 0,88 | 1 | 1,12 | `staff.ts` (`workSpeed`) |

Giá bán = giá menu × `PRICE_POLICY` × (1 + `priceBonus` của đồ nâng cấp) × (1 + `ratingBonusPrice`) (`sellPriceMult`).

#### Giá từng món (#131)

`MenuEntry.price` là giá menu người chơi đặt (`set_item_price`, bảng Menu mục "Giá từng món"). Giá mặc định là giá gốc. Code ở `src/sim/menuPrice.ts`.

Khi món ở giá gốc, mọi hệ số dưới đây đúng bằng 1 và không rút thêm RNG. Vì vậy ván không đặt giá chơi y như trước (`tests/integration/item-price-baseline.test.ts`).

| Phần | Luật | Áp ở |
| --- | --- | --- |
| Khoảng giá | 70–150% giá gốc, bước 1.000 đ (`itemPriceBand`). Nếu save có giá ngoài khoảng hay lệch bước, `repairValues` kẹp giá lúc tải, không đổi version. | `menuPrice.ts`, `save.ts` |
| Món được gọi | Trọng số món × `(giá/giá gốc)^-1,5` (`itemDemandMult`). | `customers.ts` (`pickOrder`), `inventory.ts` (`expectedDemand`) |
| Món ăn gọi kèm | Cơ hội gọi kèm × trung bình `itemDemandMult` của các món ăn. Món được chọn theo cùng trọng số, vẫn tất định theo `addOnPick`. | `customers.ts` (`maybeAddOn`) |
| Lượng khách | × `(tỉ lệ giá bình quân)^-2` (`MENU_PRICE_ARRIVAL_ELASTICITY`), bình quân theo `popularity` của món đang bán (`menuPriceRatio`, `menuPriceArrivalMult`). Tăng đều mọi món thì ít khách đi, không chỉ đổi món được gọi. Quán đã kín chỗ ít mất doanh số khi bớt khách, nên hệ số này dốc hơn hệ số của từng món. | `customers.ts` (`arrivalRate`) |
| Sao | Cộng vào bonus của mỗi review và điểm ngày, giống sao của Mức giá. Mỗi +15% giá bình quân là −0,2 sao; rẻ hơn thì cộng (`menuPriceStars`). | `reviews.ts`, `rating.ts` |
| Khách bỏ về | Món trên 130% giá gốc: tới 8% ở 150%, giảm theo `pricePremium` như giá Cao. Ghép với giá Cao bằng `1 − (1−a)(1−b)`. Món không thêm gì thì giữ nguyên `a` (`combinedWalkout`). | `orders.ts` (`finishTask`) |
| Báo cáo | `ItemProfit.revenue` lấy từ `today.soldRevenue` (tiền thật đã thu). Giá trên bảng là doanh thu/ly. Report cũ thiếu `revenue` thì hiện giá × số ly. | `insights.ts`, `ui/report/insights.ts` |
| Cân bằng | Bot `b2_price130`, `b2_price150`, `b2_price70` (mọi món 130/150/70% từ tuần 1) bị giữ hai chiều trong `sim:long` (`THREE_CUP_MEANS`, `TWO_WAY_MEANS`, `means-price-*.sim.ts`). | `tests/longsim/suite.ts` |

Nếu tổng `ratingBonus` + sao của giá âm, mỗi review có cơ hội bị trừ 1 sao (tối đa 50%). Nếu tổng dương, review có cơ hội cộng 1 sao như cũ.

Thời gian pha (`brewMinutes`) và dọn bàn (`cleanMinutes`) là phút lẻ, giữ 2 chữ số thập phân. Người chơi và nhân viên làm theo ngân sách phút (`workMinute` trong `orders.ts`). Việc xong giữa phút thì phần còn lại chuyển sang việc kế tiếp. Vì vậy mọi mức tăng tốc, kể cả cấp 1, đều rút ngắn thời gian thật.

### Nhân viên: đặc điểm và cấp

Code ở `src/sim/staffGrowth.ts` và `src/sim/data/staffTraits.ts`; con số ở [spec/p27-retention.md](spec/p27-retention.md#nhân-viên-đặc-điểm-và-cấp).

| Phần | Chi tiết |
| --- | --- |
| Đặc điểm (`Staff.trait`) | 4 loại trong `STAFF_TRAITS`, mỗi loại nhân tốc độ của vài loại việc (`taskMult`). `staffTrait(seed, id)` chọn bằng hash của seed và id nhân viên, không rút từ `rngState`; `withTraits` gắn cho ứng viên lúc tạo ván và mỗi sáng (`startStaffDay`). Nhân viên của save cũ không có `trait` thì `staffTraitOf` tính từ cùng hash mà không ghi vào state. |
| Tốc độ ứng viên | `generateCandidates` rút từ `MIN_CANDIDATE_SPEED` (0,8) tới `MAX_CANDIDATE_SPEED` (1,3). Ở Dễ, `minCandidateSpeed` (0,85) nâng người chậm hơn lên 0,85 và tính lương theo tốc độ đó. Số lần rút `rngState` không đổi. Số đo: [reports/steady-30.md](reports/steady-30.md#mức-dễ-seed-2026). |
| Vai lúc tuyển | `roleForHire` (`src/ui/panels/staff.ts`) lấy ô trống kế tiếp của `rolePlan`. Khi báo cáo gần nhất gợi ý Pha chế thứ hai và quán còn 1 Pha chế, vai là Pha chế. |
| Kinh nghiệm (`Staff.exp`) | `onStaffTick` cộng 1 mỗi phút game nhân viên đang bận (`busy`), trừ pha `preparation` và `report`; chặn ở mốc cấp cuối của `STAFF_LEVEL_EXP`. |
| Cấp (`Staff.level`, 1–5) | Chỉ lên khi đào tạo (`train_staff`). Mỗi cấp trên 1 cộng `LEVEL_SPEED_STEP` (6%) tốc độ. |
| Tốc độ làm | `workSpeed` = `speed` × `staffSpeedMult` (mức lương) × `growthSpeedMult(state, member, kind)` (cấp × đặc điểm theo việc đang làm) × `crewSpeedMult` (`src/sim/crew.ts`). Các Pha chế dùng chung máy: người nhanh nhất làm 100% tốc độ, người thứ hai 50%, từ người thứ ba 25%. Người đứng quầy lễ hội không tính. `customerMultiplier` chỉ tính chiến dịch mạnh nhất đang chạy. Thu hút khách của người tiếp thị (`customerMultiplier`, `src/sim/marketing.ts`) nhân thêm `growthSpeedMult(…, 'promote')`. |
| Đào tạo | `canTrain` kiểm theo thứ tự: có nhân viên, chưa cấp tối đa, đang `preparation`, đủ kinh nghiệm cho cấp kế tiếp, đủ tiền, đủ Tem. `trainCost(member)`: tiền = 2 × lương ngày × cấp hiện tại (làm tròn 10.000 đ), Tem theo `TRAIN_TICKETS`. `trainStaff` trừ tiền và Tem, tăng cấp, nhân lương ngày `PROMOTION_WAGE_MULT` (1,08, làm tròn 1.000 đ), phát `spend` (`kind: 'upgrade'`) rồi `staff_promoted`. |
| Việc theo vai | `ROLE_JOBS` (`src/sim/staff.ts`) xếp việc mỗi vai nhận từ kho việc chung, theo thứ tự ưu tiên; `findJob` chọn việc đầu tiên còn trống (`isClaimed`). Pha chế nhận `serve` (đứng đầu) chỉ khi quán không ai vai Phục vụ và ly đã `ready` từ `BARISTA_CARRY_WAIT` (5) phút game (`Order.readyAt`, gán khi pha xong; save cũ thiếu thì coi như đã chờ đủ). Pha chế mang ly mất `BARISTA_SERVE_MINUTES` (4 phút, gấp 2 lần Phục vụ). Có Phục vụ thì Pha chế không mang ly, kể cả khi Phục vụ đang bận. |
| Số chỗ | `hireStaff` từ chối khi đủ `maxStaff(state)` (6, thêm 1 mỗi cấp Mở rộng diện tích trên 2, tối đa 8). `MAX_STAFF` trong `staff.ts` là `BASE_MAX_STAFF`. |
| UI | Bảng Nhân viên (`src/ui/panels/staff.ts`): dòng thứ ba mỗi người ghi đặc điểm, "Cấp n/5" và kinh nghiệm, thanh tiến độ, nút **Đào tạo · giá** xác nhận tại chỗ, lý do không đào tạo được lấy từ `canTrain`. |

### Quà ngày, Tem và thành tựu

Code ở `src/sim/retention.ts` và `src/sim/data/retention.ts`; mọi thứ nằm trong `state.retention` (`RetentionState`). Con số ở [spec/p27-retention.md](spec/p27-retention.md#quà-ngày).

| Phần | Chi tiết |
| --- | --- |
| Tem (`retention.tickets`) | Tiền phụ, chỉ kiếm trong game: quà ngày, thành tựu, đơn đặc biệt, khách VIP. Tiêu cho đào tạo cấp 4–5 và nội thất có `ticketCost`. Mọi lần cộng qua `addTickets` và phát `tickets_earned`. |
| Ngày trên máy | UI đọc đồng hồ: `localDateKey()` (`src/ui/core/today.ts`) trả ngày địa phương `'YYYY-MM-DD'` và gửi trong `claim_daily_gift`. Sim không đọc đồng hồ: `parseDateKey` đổi khóa thành số ngày (không dùng `Date`), nên cùng state và cùng lệnh luôn ra cùng kết quả. |
| Chuỗi quà (`retention.login`) | `giftPreview(state, dateKey)` tính không đổi state: ngày sai, trùng `lastDate` hay sớm hơn `lastDate` thì không nhận được (chuỗi giữ nguyên); đúng ngày sau `lastDate` thì chuỗi + 1, quay về 1 sau ngày 7; cách hơn một ngày hay lần đầu thì ngày 1. `claimDailyGift` ghi `streak`, `lastDate`, `claimed`, cộng tiền (`GIFT_REWARDS` × `priceMult`, làm tròn 1.000 đ) và Tem. Mỗi save một chuỗi riêng. |
| Bộ đếm (`retention.lifetime`) | `served`, `revenue`, `fiveStar`, `perfectDays`, `threeCupWeeks`; `endOfDayRetention` cộng mỗi tối. |
| Thành tựu (`retention.achievements`) | 6 thành tựu trong `ACHIEVEMENTS`, mỗi cái 3 mốc. `endOfDayRetention` so giá trị với mốc; mỗi mốc mới trả Tem đúng một lần, phát `achievement_unlocked` và ghi vào `report.achievements`. `staff_master` đếm nhân viên đang có ở cấp ≥ `STAFF_MASTER_LEVEL` (3). Thành tựu không cho XP. |
| Tạo state | `ensureRetention(state)` tạo `retention` khi cần lần đầu (nhận quà, cộng hay tiêu Tem, `closeDay`). Đọc mà không tạo: `giftPreview`, `achievementProgress`. |
| UI | Bảng Việc (`src/ui/panels/tasks.ts`) trong giờ chuẩn bị là sheet "Chuẩn bị ngày N" (#163): một dòng thời tiết và sự kiện, các bước đánh số, ô nhiệm vụ, rồi các dòng gập có tóm tắt bên phải. Nút **Nhập gợi ý** gửi `apply_restock`, nên mua đúng các dòng `restockPlan` mà nút Gợi ý của Kho điền. Nút này khoá khi có dòng gợi ý không mua được (`restockAction`). Khi danh sách chỉ bị rút ngắn, nút vẫn bấm được và dòng dưới ghi số tiền còn thiếu. Dòng gập gồm **Quà hằng ngày** (`giftView`, có nút Nhận ngay trên dòng), Mục tiêu tuần, Đơn đặc biệt (từ ngày 2), Marketing và Khách quen (danh sách hiện từ ngày 2), Thành tựu (`achievementProgress`). HUD có chip Tem cạnh tiền (`retention?.tickets ?? 0`). Main Menu ghi "Quà ngày N đang chờ" dưới **Tiếp tục** ([Khởi động](#khởi-động)). |

### Chơi tự do và ván tuỳ chỉnh (#136)

Code ở `src/sim/custom.ts`. Cả hai chốt lúc tạo ván (`createNewGame(name, difficulty, seed, { sandbox, custom })`) và lưu theo ván.

| Phần | Chi tiết |
| --- | --- |
| Seed | Màn Ván mới điền sẵn seed ngẫu nhiên (`randomSeed`: hook `seed` của shell, không có thì `Date.now()`) vào ô Seed của phần **Tuỳ chỉnh** (đóng sẵn). Người chơi sửa được (số nguyên 0…4294967295, `parseSeed`; sai thì báo lỗi, mở Tuỳ chỉnh, không bắt đầu) và bấm **Chép**. Ô đã sửa giữ nguyên khi quay lại màn, tới khi bắt đầu ván. Ở ván tuỳ chỉnh và Chơi tự do, Tạm dừng hiện "Seed N · <độ khó / Chơi tự do> · Ván tuỳ chỉnh · Vốn … · Khách ×… · Kiên nhẫn ×…" (`runSetupLabel`) kèm nút Chép. Ván thường không có dòng này (UX-611). Cùng seed, độ khó và `custom` cho state giống hệt (`tests/integration/custom-seed.test.ts`). Chép lỗi (trình duyệt không có `navigator.clipboard` hay từ chối) thì báo "Không chép được. Seed: N". |
| Ván tuỳ chỉnh (`state.custom`) | `startMoney` (chọn trong `START_MONEY_CHOICES`), `customerMult` và `patienceMult` (chọn trong `MULT_CHOICES`, ×0,5…×2). Mọi giá trị kẹp trong `CUSTOM_LIMITS`; hệ số làm tròn tới 0,05. Hai hệ số nhân thêm vào hệ số của độ khó: `customerMult` ở `arrivalRate`, `patienceMult` ở `spawnCustomer` (trước khi làm tròn, nên hỗ trợ "Khách kiên nhẫn hơn" vẫn nhân sau). Hệ số ×1 không ghi. `custom` chỉ có khi một giá trị khác độ khó (`customFromChoice`), và luôn có `startMoney`, để bản build trước hệ số vẫn đọc được vốn. Báo cáo ngày, tổng kết tuần, thẻ chia sẻ và màn phá sản ghi "· Ván tuỳ chỉnh" (`runLabel`). Chỉ Tạm dừng, chỗ hiện seed, ghi đủ vốn và hệ số (`runSetupLabel`). |
| Chơi tự do (`state.mode = 'sandbox'`) | Lựa chọn thứ tư ở Độ khó, chạy số của `SANDBOX_DIFFICULTY` (Thường). `isUnlocked` luôn đúng, `maxUpgradeLevel` tính như cấp quán 10, kiểu quán khoá theo thử thách mở sẵn. `isOverDebtLimit` luôn sai nên không có ngày nợ, không phá sản, HUD không hiện chip nợ. Không thưởng tuần (`grantWeekReward` trả 0), không rút thử thách (`startNextWeek`, `ensureWeekChallenge`, `endOfDayChallenge` bỏ qua), không thành tựu (`endOfDayRetention` vẫn cộng `lifetime`, trừ `threeCupWeeks`), không quà ngày, không Tem (cả hai hàm `addTickets`). HUD ẩn ô Tem (#165). Phần Tem của giá kiểu quán, đào tạo, nâng cấp là 0 (`ticketPrice`), nên những thứ đó vẫn mua được bằng tiền; panel Kiểu quán (`pricedFor`) và nút Đào tạo (`trainLabel(member, state)`) hiện giá theo đó. Tạm dừng có nút "+1 tr đ" (lệnh `sandbox_money`, ván thường bị từ chối). Bảng Việc ẩn Quà, Mục tiêu tuần, Thử thách, Thành tựu và hiện `SANDBOX_RULES_TEXT`; ngày 1 dòng Nhân viên ghi được tuyển ngay (#165); Tổng kết tuần chỉ hiện so sánh và các ngày, không điểm, cúp hay thưởng. Chơi lại giữ `mode` và `custom`, seed mới. |
| Dòng lưu | Mỗi ván là một dòng riêng như mọi lần bắt đầu (#120), nên ván tự do không ghi đè ván thường. Tải game ghi "Tự lưu · Chơi tự do · Ngày N" (`SlotInfo.sandbox`). |

### Đơn đặc biệt và khách VIP

Code ở `src/sim/specialOrders.ts`. Món, giờ hạn và ngày có VIP chọn bằng `dayHash(seed, day, salt)`, không rút từ `rngState`. Vì vậy chuỗi ngẫu nhiên của ngày (khách, thời tiết, ứng viên) giữ như khi chưa có tính năng này. Con số ở [spec/p27-retention.md](spec/p27-retention.md#đơn-đặc-biệt).

| Phần | Chi tiết |
| --- | --- |
| Tạo đơn | `dispatch` `start_day` gọi `startDaySpecialOrder` sau `openShop`, từ ngày `SPECIAL_ORDER_FROM_DAY` (2): một món đang bật và làm được (`canMake`) lúc mở cửa, hạn 13:00 hoặc 19:00 (`SPECIAL_ORDER_DEADLINES`), cần `3 + floor(shopLevel / 2)` phần. Không món nào đủ điều kiện thì `state.specialOrder` là `null`; ngày 1 không đụng tới trường này. |
| Tiến độ | `onServed` (gọi từ `serveCustomer`) cộng 1 cho đồ uống trùng món và 1 cho món kèm (`extraItem`) trùng món, khi chưa quá hạn. Đủ thì `completed`, cộng tiền và Tem, phát `special_order`. |
| Hụt | `tickSpecialOrders` mỗi tick, và `endOfDaySpecialOrder` lúc `closeDay`, đổi đơn `active` quá hạn thành `failed` và phát `special_order`. |
| VIP | `isVipDay(seed, day)`: từ ngày `VIP_FROM_DAY` (3), khoảng `VIP_DAY_CHANCE` (35%) số ngày. Ngày có VIP, khách lẻ đầu tiên vào cửa từ 10:00 (`isNextArrivalVip`, đọc `walkInArrivalsInHour`: `today.arrivalsByHour` trừ khách đoàn) có `vip: true`, kiên nhẫn × `VIP_PATIENCE_MULT`; `spawnCustomer` phát `vip_arrived`. Phục vụ khách VIP cộng `VIP_TICKETS` Tem. Cảnh 3D vẽ ngôi sao `VIP_ICON` trên đầu khách. |

### Sự kiện ngày (#133)

Code ở `src/sim/dayEvents.ts`; mục dữ liệu ở `DAY_EVENTS` (`src/sim/data/week.ts`, trường `kind` và `effect`). Giờ, món của đoàn và nguyên liệu chào hàng chọn bằng hash(`seed`, `day`, salt riêng), không rút từ `rngState`. Người chơi không trả lời thì ngày chạy y như khi chưa có lệnh `answer_event`. Luật và con số ở [spec/week-7-days.md](spec/week-7-days.md#sự-kiện-và-thời-tiết).

| Phần | Chi tiết |
| --- | --- |
| Trạng thái | Câu trả lời nằm ở `DayPlan.decision` trong `state.week.plan`. Kết quả trong ngày nằm ở `today.dayEvent` (`DayEventRun`): `money` (lợi nhuận chênh ước tính so với Bỏ qua, ghi lúc đóng cửa), `stars` (cộng vào `dayScore`), `tickets`, các trường của khách đoàn, quầy, lô hàng và cờ chạy một lần (`influencerDone`, `inspected`, `settled`). Mọi trường đều tuỳ chọn; thiếu thì đọc là 0. `cleanDayEvents` (`src/save/save.ts`) bỏ trường hỏng khi nạp. |
| Cúp điện | `isPowerOut` đúng trong `POWER_CUT_MINUTES` (60) phút từ `powerCutStart` (13:00–15:00). Trong khoảng đó `findJob` không giao việc pha, nhân viên đang pha thì trả đơn về `pending` (`releaseTask`). Hàng việc của người chơi để việc pha đứng chờ và làm việc kế tiếp (`updatePlayerTasks`). `tickDayEvent` báo trước 30 phút, lúc cúp và lúc có điện lại. |
| KOL | Khách lẻ đầu tiên vào cửa từ `influencerHour` (12–15 giờ, `walkInArrivalsInHour`), không phải VIP hay khách đoàn, có `influencer: true`. Phục vụ trong `INFLUENCER_SERVE_MINUTES` (15) phút từ lúc vào: `stars` +0,3. Chậm hơn hay khách bỏ về: −0,3. Chỉ tính một lần. |
| Kiểm tra vệ sinh | Ở `inspectionMinute` (đầu giờ, 10–17 giờ): mỗi bàn có `trash > 0` trừ 0,1 vào `stars`, tối đa 0,5. Không bàn bẩn thì cộng `INSPECTION_TICKETS` (2) Tem, `reason: 'inspection'`. |
| Khách đoàn | Nhận: kiểm đủ nguyên liệu cho `GROUP_SIZE` (12) ly món `groupOfferItem`, trừ kho ngay (giữ kho), thu trước cả đoàn theo giá đoàn (`groupUnitPrice`: giá bán × `GROUP_PRICE_MULT` 0,8) vào doanh thu. Từ lúc đó tới hết ngày, giá món đã đặt và Mức giá không đổi được (`bookedGroupItem`, #208). Từ 09:00 tới 09:45, mỗi phút một khách đoàn vào cửa khi hàng còn chỗ (`spawnArrivals`). Khách đoàn gọi đúng món đó, không trừ kho lần nữa, không trả thêm khi được phục vụ. Quán làm lỡ khách đoàn thì hoàn `groupRefund` (giá đoàn × `GROUP_REFUND_MULT` 1,5) mỗi người, trừ vào doanh thu. Bốn kết cục: phục vụ xong (không hoàn); bỏ về trước khi gọi (hoàn, nguyên liệu về kho); bỏ về sau khi gọi (hoàn, ly đã làm tính là đã dùng); chưa vào khi hết giờ đoàn tới (hoàn, nguyên liệu về kho). |
| Quầy lễ hội | Nhận: cần một đồ uống trên menu và ít nhất một nhân viên. Trả `stallFee`, cộng vào `marketingCost`: `STALL_FEE_SHARE` (6%) doanh thu trung bình `RECENT_DAYS` (7) ngày gần nhất, ít nhất 200.000 đ × hệ số giá độ khó. Người vào làm sau cùng (`stallWorker`) đứng quầy cả ngày, không có mặt trong quán (`isAtStall`). Code hỏi "quán có người giữ vai X không" đọc `staffOnFloor(state)` (mọi người trừ người đứng quầy), không đọc `state.staff`: `findJob` không giao việc, `baristaMayCarry` cho pha chế bưng khi người phục vụ duy nhất đứng quầy, `customerMultiplier` bỏ người tiếp thị ở quầy, `skipBlockedReason` báo thiếu vai, `skipWarningMessage` nhắc thuê Pha chế thứ hai khi chỉ 1 Pha chế ở quán, `autoAssignRoles` chia vai cho người còn trong quán. Khi Tự phân vai bật, Nhận quầy chia vai lại ngay. Test `tests/sim/staff-on-floor-guard.test.ts` quét `src/sim` tìm chỗ đọc vai qua `state.staff`; gợi ý cuối ngày (`report.ts`) và insights là ngoại lệ, vì người đứng quầy quay lại ngày sau. Lời chào ghi vai của người đứng quầy, và ghi "Quán không còn ai làm <vai>" khi Tự phân vai tắt và chỉ người đó giữ vai. Từ 07:00 tới 20:00 quầy bán đều `stallCups` ly món `stallOfferItem` (`STALL_SHARE` 30% số ly bán trung bình mỗi ngày gần đây, ít nhất `STALL_MIN_CUPS` 20) từ kho của quán, theo giá bán (`tickStall`). Hết kho món đó thì quầy ngừng bán; người đứng quầy bị cho nghỉ thì quầy đóng. Lượt ghé, kiên nhẫn và giá trong quán không đổi. |
| Chào hàng | Nhận: mua ngay một lô nguyên liệu `bulkOfferIngredient`, giảm `BULK_DISCOUNT` (40%). Lô đủ cho `bulkOfferServings` ly: `BULK_SHARE` (50%) số ly bán trung bình mỗi ngày gần đây, ít nhất `BULK_MIN_SERVINGS` (30), làm tròn lên gói. `consume` (`inventory.ts`) trừ lô trước (`today.dayEvent.bulkLeft`). Lúc đóng cửa `closeDayEvent` bỏ phần lô còn dư khỏi kho và đổi giá vốn phần lô đã dùng từ giá thị trường sang giá đã trả cả lô, nên lợi nhuận ngày tính cả phần bỏ đi. |
| Báo cáo | `closeDay` gọi `closeDayEvent` trước `settleDay`. Sự kiện đã nhận ghi vào `money` lợi nhuận chênh ước tính so với Bỏ qua: quầy = tiền quầy bán − giá vốn ly của quầy − phí + (lãi gộp của quán hôm nay − lãi gộp trung bình mỗi ngày của `STALL_BASE_DAYS` (3) ngày gần nhất); đoàn = tiền đoàn trả − tiền hoàn − giá vốn phần đoàn − lãi của khách lẻ mất do đoàn (khách bỏ về thêm so với tỉ lệ thường, `GROUP_MEMBER_PUSH` (0,27) mỗi khách đoàn đã phục vụ, `GROUP_TURNED_LOST` (45%) khách lẻ bị chặn ở cửa lúc đoàn ở quán; số lấy từ `probe:events`); lô = giá thị trường phần lô đã dùng − giá đã trả. `buildDailyReport` thêm `event` (`reportEvent`). Báo cáo ngày hiện "Sự kiện: <tên> (Đã nhận) → khoảng +X đ lợi nhuận so với Bỏ qua"; sự kiện tự động hiện "−Y★ / +Z Tem". |
| UI | Bảng Việc có khối `[data-block="event-decision"]` với nút Nhận/Bỏ qua trong giờ chuẩn bị, sau đó hiện "Đã nhận" hay "Bỏ qua" (`eventDecisionView`). Câu hỏi chưa trả lời là một mục Việc `event` (huy hiệu Việc +1) và một cảnh báo của `openWarnings` (`src/ui/openGuard.ts`): nút Mở cửa ở bảng Việc và ở HUD hỏi lại trước khi mở. Link "Trả lời" đưa focus tới nút Nhận (`focusEventDecision`). `answerEvent` và `startDayEvent` phát `event_answered` (`accepted`, `declined`, `missed`); shell ghi dòng `event_answer` vào số liệu chơi. Chip sự kiện ở HUD và dòng "Hôm nay" dùng `DAY_EVENT_LABELS`, `DAY_EVENT_ICONS` và `effect`. |

### Trạng thái kho

`expectedDemand(state)` (`src/sim/inventory.ts`) là hàm duy nhất tính nhu cầu của ngày, theo số ly mỗi món (#244). Lượng gợi ý nhập, `stockOutlook` và câu "kho đủ" đều đọc hàm này. Khi thêm một yếu tố lấy hàng từ kho, sửa hàm này và thêm một dòng vào `tests/sim/restock-covers-the-day.test.ts`.

Nhu cầu gồm phần của khách và số ly quầy lễ hội đã nhận còn phải bán (`stallCupsLeft`). Ngày tham chiếu là hôm nay khi đã đóng cửa, còn lại là ngày gần nhất trong `history`. Phần của khách tính như sau:

| Trường hợp | Nhu cầu |
| --- | --- |
| Món có nhu cầu quan sát > 0 | `sold` + `outOfStock` + `missedDemand` của món, không âm. |
| Món đang bật mà nhu cầu quan sát = 0 (mới bật, hay bị ẩn vì hết hàng) | Mức nền: tổng nhu cầu quan sát của ngày tham chiếu × `popularity` món / tổng `popularity` các món đang bật. |
| Quán có thêm người ở một vai so với lúc mở cửa ngày tham chiếu (`today.crew`, #232) | Hai dòng trên, nhân lên cho tổng bằng tổng của `modelDemand` khi `modelDemand` lớn hơn. |
| Chiến dịch hôm nay kéo nhiều khách hơn ngày tham chiếu (`today.campaignMult`) | Hai dòng đầu, nhân với hệ số hôm nay / hệ số ngày tham chiếu, không vượt tổng của `modelDemand`. Quán vừa thêm người thì tính như dòng trên; `modelDemand` đã gồm chiến dịch. |
| Hôm nay đã nhận quầy lễ hội | Số lớn hơn ở từng món, giữa hai dòng đầu và `modelDemand`. |
| Tuần có chuyện của phố, quán có nhân viên (#268) | `modelDemand` mỗi sáng: khách của ngày theo chuyện, cách bán, thời tiết và sự kiện nhiều hơn theo hôm qua. Thiếu tiền thì `restockPlan` giảm mọi dòng cùng tỉ lệ. |
| Chưa có ngày tham chiếu, hoặc ngày đó tổng nhu cầu = 0; quán không có nhân viên | Như mức nền, với tổng là `DAY_ONE_SERVINGS` theo độ khó (nhịp một người tự phục vụ). |
| Chưa có ngày tham chiếu, hoặc ngày đó tổng nhu cầu = 0; quán có nhân viên | `modelDemand` (`src/sim/demand.ts`, #195). |

`modelDemand` ước số ly từ mô hình khách, theo thứ tự:

1. `expectedArrivals` cộng `arrivalRate` của mọi giờ mở cửa. Số này gồm thưởng khai trương, marketing, giá bán và sao của quán.
2. `serviceCapacity` tính số khách tối đa mà người chơi và các Pha chế phục vụ được. Hàm này dùng cùng `crewSpeedMult` với `workSpeed`. Quán không có Phục vụ thì mỗi khách tốn thêm phút bưng nước.
3. Số khách dự kiến là số nhỏ hơn trong hai số trên.
4. Số khách chia theo món bằng `orderWeight` và gu từng nhóm khách (`personaWeights`), cùng công thức với `pickOrder`. Món ăn gọi kèm (`addOnChance`) được cộng thêm.

`openShop` ghi `today.crew`: số người theo vai có mặt trong quán lúc mở cửa. Người mới thuê, người mới được giao vai và người từ quầy lễ hội quay lại đều tính là thêm người. Vai `none` và `cleaner` không tính, vì không làm tăng số khách phục vụ được. Save cũ thiếu trường này thì nhu cầu chỉ theo số bán. Sau giờ đóng cửa, nhu cầu cũng chỉ theo số bán.

`openShop` cũng ghi `today.campaignMult`: hệ số khách của chiến dịch mạnh nhất lúc mở cửa (`campaignMultiplier`, 1 khi không có). Sáng hôm sau, chiến dịch chỉ được tính thêm khi hệ số hôm nay lớn hơn. Chiến dịch đã chạy hôm qua thì số bán hôm qua đã gồm nó. Save cũ thiếu trường này thì nhu cầu chỉ theo số bán.

Các ngày khác không đọc `modelDemand`. Nếu ngày nào cũng mua theo số lớn hơn, 88% ván Thường đạt 3 cốc ở tuần 1. Biên trong `tests/integration/p22-order.ts` là 75%.

Khi gợi ý trống, `restockedFor(state)` chọn câu cho bảng Việc và bảng Kho, ở mọi ngày:

| Kết quả | Khi nào | Câu ở bảng Việc |
| --- | --- | --- |
| `guests` | Kho đủ cho `modelDemand` của hôm nay và số ly quầy lễ hội còn phải bán (`stallCupsLeft`), cộng `RESTOCK_BUFFER`. | "kho đủ cho lượng khách dự kiến" |
| `solo` | Kho ít hơn mức trên, chưa có ngày bán nào và quán không có nhân viên. | "đã nhập đủ gợi ý cho một người phục vụ" |
| `crew` | Kho ít hơn mức `guests`, và sáng nay có thêm người, trừ Dọn dẹp. | "đã nhập đủ gợi ý cho đội hôm nay" |
| `campaign` | Kho ít hơn mức `guests`, và chiến dịch hôm nay mạnh hơn ngày tham chiếu. | "đã nhập đủ gợi ý cho chiến dịch hôm nay" |
| `crew_campaign` | Như trên, và sáng nay có thêm người. | "đã nhập đủ gợi ý cho đội và chiến dịch hôm nay" |
| `sales` | Các trường hợp còn lại, gồm mọi lúc sau giờ đóng cửa. | "đã nhập đủ gợi ý theo lượng bán gần nhất" |

Câu dưới nút Gợi ý ở bảng Kho cũng đổi theo cách tính, đọc từ `planSource(state)`.

`DayStats.missedDemand` ghi nhu cầu bị bỏ lỡ. Cách tính khi `pickOrder` chỉ chọn trong các món còn làm được:

1. Mỗi món đang bật bị loại vì hết hàng được cộng trọng số của nó / tổng trọng số mọi món đang bật.
2. Món khách chọn thay bị trừ đúng tổng phần đó (giá trị có thể âm).
3. Kết quả: mỗi khách vẫn tính là một ly.

Không rút thêm số ngẫu nhiên. Save cũ thiếu trường này coi như `{}`.

`autoRestockSuggestion` lấy nhu cầu này nhân lượng nguyên liệu mỗi ly, cộng `RESTOCK_BUFFER` (20%), trừ tồn kho, làm tròn lên theo gói.

`restockPlan` là phần thật sự mua. Khi tiền không đủ cho danh sách dài thêm vì chiến dịch bật sáng nay, `restockPlan` làm theo thứ tự:

1. Bớt phần thêm vì chiến dịch, đều ở mọi dòng, tới khi đủ tiền.
2. Nếu vẫn không đủ, mua theo danh sách của ngày không có chiến dịch đó.

`restockPlan` trả ba trường: `buy`, `skipped` (dòng bị bỏ) và `short` (tiền còn thiếu để mua cả gợi ý, tính bằng `restockShort`). `short` có thể lớn hơn 0 khi `skipped` trống. Bảng Kho và bảng Việc hiện `short` trước và sau khi nhập.

Phần chưa mua vẫn nằm trong gợi ý. Mua lần lượt từng dòng sẽ bỏ hẳn dòng cuối, ví dụ Ly, và quán không bán được món nào.

`stockOutlook(state)` (`src/sim/inventory.ts`) trả cho mỗi nguyên liệu `{ qty, need, level, cups }`:

| Trường | Ý nghĩa |
| --- | --- |
| `need` | Lượng mà số bán dự kiến còn lại trong ngày sẽ dùng: phần của khách trong `expectedDemand` nhân phần ngày còn lại (cả ngày khi chuẩn bị và báo cáo, 0 khi đóng cửa), cộng số ly quầy lễ hội còn phải bán. |
| `level` | `out` khi hết; `low` khi ít hơn `need` hoặc dưới ngưỡng cố định `lowStock`; còn lại `ok`. |
| `cups` | Số ly của cơ cấu món hôm nay mà kho còn đủ; `null` khi menu không dùng nguyên liệu đó. |

Kết quả cache theo state. Hàm chỉ tính lại khi tồn kho, menu, pha, ngày, khung 15 phút game hoặc nhu cầu của ngày đổi. Vì vậy gọi mỗi khung được. Ba chỗ cùng đọc hàm này: nhãn Đủ / Sắp hết / Hết trong bảng Kho, huy hiệu dock Kho (`lowStockCount`) và toast `low_stock`. Bảng Kho đang mở cập nhật theo sim qua `Watcher`, không cần bấm Gợi ý.

### Chỉ số kinh doanh

`buildInsights(state, stats)` (`src/sim/insights.ts`) dựng `Insights` lúc `closeDay` và gắn vào `DailyReport.insights`: tám KPI (`metrics`), lãi gộp từng món (`itemProfits`) và lượng khách theo giờ (`arrivalsByHour`). Tab Chỉ số của Daily Report (`src/ui/report/insights.ts`) vẽ chúng; save cũ không có `insights` thì tab hiện ô rỗng.

`today.baristaWaitMinutes` cộng mỗi phút game số khách đang xếp hàng và số order chưa ai pha. Order không tính khi cúp điện. `baristaBottleneck` chia số này cho số khách đến. Kết quả từ `BARISTA_WAIT_MINUTES` (10) phút, với 1 Pha chế và có Phục vụ, nghĩa là Pha chế là chỗ nghẽn. Khi đó `buildSuggestions` gợi ý thuê Pha chế thứ hai, và lời khuyên của `avg_wait` nói cùng ý. Save cũ thiếu trường này thì không có gợi ý đó. Điều kiện đầy đủ: [reports/steady-30.md](reports/steady-30.md#gợi-ý-mới).

Ngưỡng ở `src/sim/data/benchmarks.ts` là mốc huấn luyện theo thông lệ quán cà phê (food cost, lương, prime cost). Các ngưỡng đã tinh chỉnh cho kinh tế trong game, không phải số kế toán thật. `lowerStatus` / `upperStatus` xếp mỗi KPI thành `good` / `watch` / `bad`:

| KPI | Tốt | Cần chú ý | Chiều |
| --- | --- | --- | --- |
| Food cost % (giá vốn / doanh thu) | ≤ 35 | ≤ 40 | thấp tốt |
| Chi phí lương % | ≤ 35 | ≤ 40 | thấp tốt |
| Prime cost % (vốn + lương) | ≤ 65 | ≤ 72 | thấp tốt |
| Tỷ lệ bỏ về % | ≤ 10 | ≤ 20 | thấp tốt |
| Chờ trung bình (phút game) | ≤ 8 | ≤ 15 | thấp tốt |
| Hao hụt % (trên giá vốn) | ≤ 5 | ≤ 12 | thấp tốt |
| Lấp ghế % (trên khung phục vụ) | ≤ 70 | ≤ 90 | cao = thiếu ghế |
| Biên món % | ≥ 65 | ≥ 58 | cao tốt |

Đơn trung bình (AOV) và giờ cao điểm chỉ để tham khảo, không có ngưỡng. KPI `watch` hoặc `bad` kèm một câu gợi ý và một `panel` để UI mở thẳng bảng sửa (Nhân viên, Nâng cấp, Menu, Kho, Marketing).

### Thống kê ngày và tuần

`src/sim/stats.ts` gồm các hàm thuần, chỉ đọc `state.history` (28 ngày gần nhất), `state.today` và `state.week.archive`; không lưu gì thêm vào state. Mỗi phép so có 5 chỉ số (`STAT_IDS`):

- Lợi nhuận.
- Doanh thu.
- Khách đã phục vụ.
- Tỉ lệ bỏ về (0–100).
- Sao lúc đóng ngày.

| Hàm | Trả về | Ai dùng |
| --- | --- | --- |
| `dayCompare(state, report)` | `StatDelta[]`: giá trị hôm nay, `vsYesterday` (`null` khi không có hôm qua) và `vsWeekAvg` so trung bình các ngày trước trong tuần (`null` ở ngày 1 của tuần hay khi không có `week`) | Ô số của tab Tổng kết (`src/ui/report/report.ts`) |
| `weekToDate(state)` | `WeekToDate`: số ngày đã xong, tổng, trung bình ngày, mục tiêu và `revenueProgress` (doanh thu / mục tiêu); `null` khi không có `week` | Dòng tiến độ tuần của tab Tổng kết |
| `weekCompare(state)` | Tuần vừa xong so tuần trước, mỗi chỉ số `value`, `previous`, `delta`; lợi nhuận là lợi nhuận tuần của điểm (lãi các ngày trừ `upgradeCharge`, UX-511), cùng số với khối Lợi nhuận tuần; `null` khi `archive` chưa đủ 2 tuần | Bảng "So với tuần N" của màn Tổng kết tuần (`src/ui/screens/weekEnd.ts`) |
| `bestDay(state)` | Ngày doanh thu cao nhất của tuần | Cột được đánh dấu trên biểu đồ doanh thu 7 ngày |

Tỉ lệ bỏ về của tuần cũ là `null` khi các ngày của tuần đó đã ra khỏi `history`.

## FSM khách

```mermaid
stateDiagram-v2
  [*] --> entering: đến cửa
  entering --> queueing: vào tới hàng
  queueing --> ordering: take_order
  ordering --> queueing: việc nhận order bị hủy
  ordering --> waiting: đã gọi món
  ordering --> angry_leave: món hết nguyên liệu
  queueing --> angry_leave: hết kiên nhẫn
  waiting --> angry_leave: hết kiên nhẫn
  waiting --> drinking: được mang đồ, có bàn sạch
  waiting --> leaving: được mang đồ, không có bàn (trả tiền và mang đi)
  drinking --> paying: uống xong
  paying --> leaving: để tiền và ly bẩn trên bàn
  leaving --> [*]
  angry_leave --> [*]
```

- Cá tính (`persona`, `src/sim/data/personas.ts`): chọn lúc đến bằng hash của seed và id khách (không rút từ RNG), tỷ lệ theo giờ và thời tiết. Có 5 kiểu: văn phòng, sinh viên, khách quen, người sành cà phê, gia đình. Mỗi kiểu đổi trọng số món, hệ số kiên nhẫn, thời gian ngồi và độ khắt khe. Kiểu khách còn đổi câu chữ review và xác suất gọi kèm bánh (`extraItem`, cộng doanh thu và nguyên liệu). Trường tùy chọn; save cũ thiếu thì coi là trung tính.
- Hình cá tính trong cảnh 3D (`src/render/actors/`, chỉ phần vẽ: tốc độ đi và đường đi như nhau, sim không đọc):

  | Cá tính | Phụ kiện (`ACCESSORIES`, `rig.ts`) | Dáng đi (`PERSONA_GAITS`, `animations.ts`) | Lúc đứng chờ (`stylePose`) |
  | --- | --- | --- | --- |
  | Văn phòng | Cặp da | Bước ngắn, nhanh, cúi đầu | Xem điện thoại |
  | Sinh viên | Ba lô | Nảy, vung tay mạnh | Ngả người, tay đút túi, gật gù |
  | Khách quen | Mũ len tím | Bình thường | Bình thường |
  | Sành cà phê | Khăn quàng | Chậm, thẳng lưng, ngẩng cằm | Chắp tay sau lưng |
  | Gia đình | Túi vải vàng tay trái | Thong thả | Nhìn quanh |

  Mỗi nhân vật có một ô mesh phụ kiện, không đổ bóng. Giảm chuyển động giữ tư thế, bỏ gật, lắc người và vẫy tay. Chất lượng Thấp chỉ giảm nảy và nhịp thở, tắt chớp mắt. Khách sốt ruột (`impatient`) khoanh tay, gõ chân, mỗi vòng gỡ tay ra xem đồng hồ. Khách ngồi thì cặp, ba lô và túi vải ẩn đi. Khách vẫy tay sau khi nhận đồ và khi rời quán.
- Biểu cảm (`src/render/actors/sync.ts` chọn, `emotes.ts` vẽ; chỉ phần vẽ): mỗi khách hiện tối đa một khối 3D nhỏ trên đầu. Tim hay mây đang chạy ưu tiên hơn giọt mồ hôi. Mặt (`setMood`) đi theo:

  | Biểu cảm | Bật khi | Thời lượng (`EMOTE_SECONDS`) | Mặt |
  | --- | --- | --- | --- |
  | `heart` | `served` | 1,2 giây | Theo trạng thái (`customerMood`) |
  | `sweat` | `customerMood` ra `impatient`: dưới 40% kiên nhẫn (`IMPATIENT_FRAC`) khi `entering`, `queueing`, `waiting` | Lặp mỗi 1,4 giây | `impatient` |
  | `cloud` | `angry` khi khách còn kiên nhẫn (món hết hàng, cùng luật `experienceOf`) | 2,2 giây | `sad` (`moodWithEmote`), rồi `angry` |

  Mỗi loại là một geometry gộp dùng chung, mỗi khách giữ sẵn một mesh ẩn cho mỗi loại nên hiện biểu cảm không cấp phát. Đồng hồ biểu cảm dừng khi tạm dừng game. Chất lượng Thấp hoặc Giảm chuyển động giữ biểu cảm đứng yên, đủ cỡ. Luật và số ở [spec/p30-characters.md](spec/p30-characters.md#biểu-cảm).
- Khách quen có tên (`src/sim/data/regulars.ts`, `admitRegular` trong `src/sim/customers.ts`): từ ngày 2 (`REGULARS_FROM_DAY`), khách cá tính Khách quen được gán một trong 8 tên `REGULARS`. Tên chọn bằng hash của seed và id khách, không rút RNG. Mỗi tên ghé tối đa 1 lần mỗi ngày; lần trùng giữ vô danh. Lượt ghé đếm trong `state.regulars`, khách mang `regularId`, sim phát `regular_arrived`. Review của khách quen lấy tên đó làm tác giả. Code vẫn rút `pick(state, STAFF_NAMES)` để chuỗi RNG không đổi. Không đổi món, kiên nhẫn hay sao ([spec/p30-characters.md](spec/p30-characters.md#khách-quen)).
- Khách có tên, "bạn của quán" (#246, `src/sim/namedGuests.ts`, danh sách `src/sim/data/namedGuests.ts`): 6 khách, tách khỏi Sổ khách quen, không có Tem. Mỗi ngày tối đa 2 khách (`NAMED_GUESTS_PER_DAY`).
  - Chọn khách: `namedGuestsDue` xếp khách hẹn đúng hôm nay, rồi khách lỡ hẹn, rồi khách mới. Khách mới cần món thích đang bán. Giờ tới lấy từ hash của seed, khách và ngày, không rút từ RNG chung.
  - Món quen: món của lượt ghé trước. Khách chưa ghé lần nào thì dùng món thích.
  - Gắn tên ngày 1: khách vãng lai đầu tiên là chị Sương. Khách giữ món đã gọi, và món đó thành món quen. Nhờ vậy người chơi chậm vẫn kịp phục vụ.
  - Gắn tên từ ngày 2: `nextNamedGuest` chọn một khách vãng lai vốn đã gọi món quen. Trong 60 phút đầu, khách đó còn phải cùng cá tính. Khi món hết hàng, hoặc từ 16:00, khách vãng lai nào cũng được.
  - Món của khách được gắn tên: `namedGuestOrder`. Chỉ khi món quen hết hàng trước 16:00, khách mới đổi món đã gọi. Nhờ vậy doanh thu và sao gần như không đổi.
  - Hẹn lại: lượt đầu tốt thì mai quay lại. Lượt tốt sau đó hẹn 2–3 ngày, lượt tệ hẹn 4–5 ngày. Lượt tệ là chờ lâu (`SLOW_WAIT`), bỏ về hoặc món hết hàng.
  - Bạn của quán: đủ 3 lượt tốt (`FRIEND_VISITS`). Lần tới sau đó khách dẫn theo một người bạn gọi cùng món, chỉ một lần. `expectedDemand` cộng ly đó vào gợi ý nhập (`friendDrinks`). Người bạn có id riêng (`friendId`), không lấy từ `nextId`, vì cá tính của khách sau là hash của id.
  - Món đồ tặng quán (#257, `giftAfter`): từ lượt tốt thứ 3, khách tặng một món đồ. Mỗi ngày cả quán nhận tối đa một món (`DayStats.guestGift`). Khách thứ hai mang đồ ở lượt tốt sau. Từ lượt tốt thứ 8, món đồ đổi một lần, ở lượt sau lượt tặng.
  - Món đồ không đổi tiền, khách, sao hay RNG. `tests/integration/guest-gifts-same-result.test.ts` so 10 seed, 30 ngày, giữa có quà, không quà và cất hết.
  - Danh sách món đồ: `src/sim/data/shopObjects.ts`. File này gồm cả đồ của chị Hoa, bác Hùng và cô Lan trong Sổ khách quen. Cảnh 3D vẽ `objectsOnShow`. Việc hiện mục "Bạn của quán" khi có ít nhất một món.
  - Câu lúc tới cửa: sau lượt tốt, khoảng một nửa số ngày khách nói về món đồ đang bày (`talksOfObject`, chọn bằng hash).
  - Câu nói và toast tặng quà không hiện cùng lúc. Toast chờ câu nói hết 4 giây, câu tiếp theo chờ toast đóng (`GiftHooks`).
  - Báo cáo ngày: mỗi khách có tên ghé hôm đó có một dòng. Lượt tốt ghi lời hẹn. Lượt chờ lâu hoặc hết món ghi vài hôm nữa khách ghé lại.
  - Nhãn tên: `guestTags.ts` vẽ bằng HTML trên canvas, không nhận chạm. Trên điện thoại, câu nói ở cửa dừng đồng hồ khi có bảng mở. `placeOffsets` tìm chỗ trống gần nhất cho từng nhãn: sang trái, sang phải hoặc lên trên. Chỗ đó không đè bong bóng khách hay nhãn kia.
- Kiên nhẫn (`patience`) chỉ giảm khi xếp hàng và chờ đồ.
- `served` và `angry` sinh trải nghiệm: khách để lại review (1–5 sao, lý do `ReviewReason`). Xác suất là 30% khi được phục vụ, 60% khi bỏ đi.
- Game giữ tối đa 30 review (`MAX_REVIEWS`).

Chuyển trạng thái đi theo đồng hồ, không chờ khách tới nơi. Đích đi (`target`) theo trạng thái:

| Trạng thái | Đích |
| --- | --- |
| `entering`, `queueing`, `ordering` | Chỗ thứ i của hàng chờ (`queueSlot`). |
| `waiting` có bàn, `drinking`, `paying` | Ghế của bàn (tâm bàn ± `CHAIR_OFFSET`, phía còn trống). |
| `waiting` chưa có bàn | Một ô lấy đồ mang đi riêng cạnh quầy. |
| `leaving`, `angry_leave` | Cửa (`DOOR_POS`). |

## Điều hướng và va chạm

Sim giữ mọi người trên sàn trống: không xuyên tường, quầy, máy, bàn, ghế, chậu cây, và không hai người đứng chồng một chỗ. Code ở `src/sim/nav/` (lưới, A*, kiểm bố cục) và `src/sim/customers.ts`, `src/sim/staff.ts` (chỗ đứng).

| Phần | Cách làm |
| --- | --- |
| Footprint | `layoutFootprints(layout)` (`src/sim/nav/footprints.ts`) trả hình chiếu sàn của tường, khung cửa, hai chậu cây hai bên cửa (`doorPlanters`), quầy, quầy sau, máy, bàn, ghế, cột dù, chậu cây, kệ sách (`BOOKSHELF_SIZE`), góc sofa (`SOFA_SIZE`). Biển neon treo tường và máy hát đĩa đặt trên quầy sau không có footprint; `backCounterSpan` kéo quầy sau tới dưới máy hát (`RECORD_PLAYER_MARGIN`). Bậc thềm và thảm thấp, đi qua được, không có footprint. Render vẽ bằng cùng hằng số kích thước. |
| Lưới | `buildNavGrid(layout)`: ô `NAV_CELL` = 0,25; ô bị chặn khi tâm ô nằm ngoài sàn hoặc cách footprint dưới `AGENT_RADIUS` = 0,2. Lưới cache theo `navLayoutKey`, chỉ dựng lại khi bố cục đổi (mua nâng cấp). |
| Tìm đường | `findPath(grid, from, to)`: A* 8 hướng, không cắt góc ô chặn, hòa thì chọn chỉ số ô nhỏ hơn; đường được rút gọn theo tầm nhìn và cache LRU 128 đường. Đầu mút bị chặn được dời tới ô trống gần nhất (`nearestFree`). |
| Đi bộ của khách | Mỗi tick khách đi 4 đơn vị bằng `walkToward(grid, pos, target, 4)`: lần theo bản đồ khoảng cách (Dijkstra 8 hướng) tới ô đích, chỉ xét đoạn đi được trong tick và cắt góc khi tầm nhìn thông. Bản đồ dựng một lần cho mỗi ô đích, cache LRU 96 bản đồ cho bố cục hiện tại và xóa khi bố cục đổi; sim không chạy A* mỗi tick. `navSearchCount()` đếm số lần chạy A* và dựng bản đồ. Đường không lưu vào state. Khách ngồi dừng ở ô trống cạnh ghế; render vẽ họ trên ghế. |
| Hàng chờ và ô mang đi | `floorSpots(layout)` tính một lần cho mỗi bố cục: 6 chỗ hàng chờ (`MAX_QUEUE`) cách nhau 0,8 dọc lối đi từ trước quầy về phía cửa, 12 ô mang đi (`PICKUP_SPOTS`) quanh `layout.pickup`, rồi các ô dự phòng `overflow`: 4 ô ở lối đi trong cửa, còn lại trên vỉa hè trước quán, đủ cho mọi khách quán nhận (số ghế + hàng chờ, ít nhất 8 ô); lối cửa luôn để trống. Khách mang đi giữ ô của mình; khách mới lấy ô trống đầu tiên trong `takeaway` (ô quanh chỗ lấy đồ trước, rồi ô dự phòng). Không có hai khách chung một ô. |
| Giữ chỗ đứng | `claimSpot(grid, wants, taken)` chọn ô đầu tiên trong `wants` còn mở, nếu không thì ô mở gần nhất. Ô mở là ô trống, tới được từ cửa, và không có ô đã giữ trong ô 3×3 quanh nó, nên hai người đứng yên cách nhau ít nhất 0,5. |
| Chỗ đứng của nhân viên | `staffSpots(state)` giữ trước ô đích của khách, rồi xét nhân viên theo id: trạm của vai (nhiều người cùng vai tỏa ra ô kế bên), sau quầy khi nhận order, sau quầy trước máy khi pha, ô mở cạnh khách khi mang đồ, phía trước hoặc sau bàn (phía còn trống) khi dọn và thu tiền. Mỗi tick nhân viên được đặt lại sau khi khách nhận chỗ, nên không đứng lên ô mang đi vừa cấp. |
| Bố cục bàn | `tablePosition(i)` (`src/sim/state.ts`): hai khối hai cột hai bên lối đi chính `x = 0` (cột `x` = ±1,5 rồi ±3,5, cách nhau `TABLE_PITCH` = 2), hàng từ `TABLE_ROW_Z` = 0,75 về phía cửa cách nhau `TABLE_ROW_PITCH` = 2 (ba hằng số ở `src/sim/data/floor.ts`), chừa lối ngang giữa hai hàng. Ghế hai bên bàn (`CHAIR_OFFSET` = 0,62, mép ghế dưới mặt bàn) quay vào bàn. Bàn khu mở rộng nằm trên cùng các hàng, bàn ngoài hiên theo cùng bước. Mọi tâm bàn nằm trên lưới điều hướng. |
| Đi bộ trên màn hình | `src/render/actors/sync.ts`: khách đi tới `target` của sim, nhân viên tới `staff.pos`, người chơi tới `playerSpot()` (giữ chỗ bằng `claimSpot` sau khách và nhân viên). `setGoal` gọi `findPath` chỉ khi đích đổi, rồi bước nốt lên ghế với khách ngồi. Người đang đi gần nhau dưới 0,3 được `separate()` đẩy lệch phần vẽ (tối đa 0,3, không vào ô chặn); đứng yên thì về đúng chỗ. |
| Dáng đi | Chỉ ở phía render; sim và kết quả tất định không đổi. `roundCorners()` thay mỗi góc của đường A* bằng cung Bézier bậc hai bán kính tối đa `CORNER_RADIUS` = 0,35 (không quá nửa mỗi cạnh), giữ góc nhọn khi cung đi qua ô chặn. `easedStep()` tăng tốc từ đứng yên trong `ACCEL_MINUTES` và giảm tốc trên `BRAKE_DISTANCE` = 0,6 cuối. Thân quay về điểm phía trước trên đường (`lookAhead`) bằng `turnToward()`, tối đa `MAX_TURN_SPEED` = 10 rad/s. Nhịp bước theo quãng đường (`strideCycles`: một bước `STRIDE` = 0,9, tối đa 3 bước/giây) nên chân không trượt; đổi giữa đứng và đi trộn tư thế bằng `blendPose`. |
| Người đi bộ ngoài phố | `src/render/street/layout.ts`: `walkerSlots(n)` chia người đều trên 4 làn, cùng làn cùng tốc độ nên khoảng cách không đổi (`minWalkerGap`). Làn cách hàng cây/đèn ít nhất `PROP_CLEARANCE`; khách rời quán biến mất ở `exitPoint` trước làn gần nhất. |
| Kiểm bố cục | `validateLayout(layout)` báo footprint chồng nhau, cửa bị chặn, chỗ trước/sau quầy hay chỗ lấy đồ không tới được, bàn không tới được ghế. |

Mọi bước tất định: cùng state cho cùng đường và cùng chỗ đứng. Nếu đổi kích thước đồ vật, sửa hằng số trong `src/sim/nav/footprints.ts`. Nếu thêm đồ đặt trên sàn, thêm footprint vào `layoutFootprints`.

## Save schema

| Khóa `localStorage` | Nội dung |
| --- | --- |
| `cst3d:save:line:<id>` | Tự lưu của một **dòng chơi** (#120). Mỗi lần `startGame` (Ván mới, Chơi lại, Tải game, Tiếp tục, tải từ màn phá sản) là một dòng mới: `state.branchId` = UUID mới, và chỉ tab đó ghi key `line:<branchId>`, khi có `dayEnded`, lúc ẩn tab hay `pagehide`, lúc Về màn hình chính, khi bấm "Thử lưu lại" và khi bấm **Tải lại trang** (#205). Ghi qua `writeLine` (`src/save/save.ts`) theo thứ tự: (0) đọc thử key của dòng, đọc lỗi thì không ghi gì; (1) ghi bản mới (`saveGame`; state hỏng #86 hay hết quota thì dừng, không key nào khác bị đụng, toast "Bộ nhớ trình duyệt đầy, chưa tự lưu. Về màn hình chính, xoá bớt bản trong Quán khác."); (2) chỉ khi ghi xong, nếu dòng được mở từ một mục Tự lưu (`parent` = key và các byte lúc mở), thì `retire` xoá key đó khi nó vẫn đúng các byte ấy. Đúng hay sai thì `parent` cũng bị bỏ: mỗi dòng thử một lần. Ô 1–3 không bao giờ là `parent`. Rủi ro còn lại: giữa `getItem` và `removeItem` ở bước 2 (cùng một task), tab đang chơi dòng cha có thể ghi chen vào; tab đó vẫn giữ state trong bộ nhớ và ghi lại key của nó ở lần lưu sau. Không giới hạn số mục: Tải game liệt kê mọi mục, mới nhất trước, mục nào cũng có Xoá. Một save sau 28 ngày khoảng 25 KB JSON (`tests/integration/save-size.test.ts`), nên 5 MB của một origin chứa khoảng 100 mục. |
| `cst3d:save:auto` | Ô Tự lưu dùng chung của bản trước #120. Không đường nào ghi vào nữa. `migrateLayout` (`src/save/lines.ts`, chạy trong `createMenuShell` trước khi menu đọc slot) chép nguyên byte sang `line:<branchId>` (key đó đã có byte khác thì id mới; đã có key `line:` đúng các byte đó thì dùng luôn), đọc lại khớp rồi mới xoá `auto`, và chỉ khi `auto` vẫn đúng các byte đã chép (tab bản cũ có thể vừa ghi). Ô 1–3 có cờ `rescue: true` (bản cứu của #112) đi cùng đường. Chép lỗi thì giữ nguồn, Tải game vẫn liệt kê `auto` như một mục Tự lưu, lần mở trang sau thử lại. Chạy lại nhiều lần không đổi gì. |
| `cst3d:save:1` … `cst3d:save:3` | Slot lưu tay từ menu Tạm dừng. Chỉ đổi khi người chơi bấm "Lưu vào Ô N" hoặc Xoá (và khi `migrateLayout` chuyển một bản cứu cũ đi). Ô đang giữ một ván mà dòng chơi này chưa ghi vào thì Tạm dừng hỏi tại chỗ trước, nêu tên: "Ô lưu N đang giữ ván <tên quán> (ngày N). Ghi đè?" (ô không đọc được, kể cả khi `getItem` ném lỗi, thì hỏi "…một bản lưu không đọc được…"). "Dòng này đã ghi" là so byte: `game.ts` giữ `manualWrites` (byte `saveGame` vừa ghi vào từng ô, ghi cả khi chỉ vào bộ nhớ tạm #85), xoá ở mỗi `startGame`; tab khác ghi đè ô đó thì byte khác và lần sau lại hỏi. Bấm "Ghi đè" thì đọc lại ô: byte khác lúc hỏi thì hỏi lại với tên mới, không ghi. State hỏng (#86) không hỏi, báo lỗi ngay. Ô trống thì lưu ngay. Nhập file ở Tải game (#130) cũng ghi vào đây, cùng luật hỏi (xem mục Xuất và nhập file). |
| `cst3d:settings` | Cài đặt: âm lượng, chất lượng, tốc độ, kiểu phím camera, tốc độ xoay camera (`cameraRotateSpeed`, thiếu thì `normal`), giảm chuyển động (`reducedMotion`: `system` hay `reduce`, thiếu thì `system`). |
| `cst3d:hint:serve` | Các bài học phục vụ ngày 1 đã xong, ví dụ `order,brew` (`src/ui/hud/serveHints.ts`). Quán không có ai phục vụ thì 5 bài hiện đúng thứ tự. Quán có người phục vụ thì hiện bài đang có việc còn trống cho người chơi (`nextServeLesson`, #238). |
| `cst3d:hint:hire` | Gợi ý thuê Pha chế ngày 1 đã hiện (`src/ui/hud/hireTip.ts`, #239). Mỗi trình duyệt hiện một lần, sau 4 bài đầu và trước 13:00. |
| `cst3d:hint:speed` | Gợi ý **Chuyển 2x** ngày 2 đã hiện (`src/ui/screens/game.ts`). |
| `cst3d:playlog` | Số liệu chơi ẩn danh: `{ "v": 1, "entries": [...] }`, giữ 1000 dòng mới nhất (`src/save/playlog.ts`). |

Mỗi slot là JSON:

```json
{ "version": 3, "savedAt": 1760364000000, "state": { "...": "GameState, events = []" } }
```

- `SAVE_VERSION` khai trong `src/save/slots.ts` (`src/save/save.ts` xuất lại) là phiên bản hiện tại (3). Phiên bản 0 là `GameState` trần không có vỏ bọc. Phiên bản 1 chưa có cấp quán. Phiên bản 2 chưa có số tuần (`week.index`) và `week.archive`.
- Migration 1→2 thêm `shopLevel`, `xp`, `missions` và `seed`. Cấp tính từ số khách đã phục vụ trong `history`. Cấp không thấp hơn mức giữ mọi món đang bật và nâng cấp đã mua ở trạng thái mở khóa. Vì vậy save cũ không mất quyền đã có. `xp` được nâng lên ít nhất `xpToReach(shopLevel)`.
- Migration 2→3 cho `week` có sẵn thêm `index = 1` (nếu thiếu) và `archive`. Tuần đã có `result` được ghi một dòng `WeekSummary` vào `archive` và giữ `result`. Lợi nhuận và khách trong dòng đó cộng từ các ngày của tuần trong `history` và `today`, không có thì 0. Vì vậy màn kết tuần vẫn hiện và `next_day` mở tuần 2. `history` dài hơn `HISTORY_DAYS` (28) bị cắt còn 28 ngày cuối. Save không có `week` giữ nguyên.
- Migration 4→5 (tiền thuê mặt bằng, E-04) không đổi dữ liệu. Ngày đã chốt không có `DayStats.rent`, và `profit()` tính giá trị đó là 0. Vì vậy tiền, `history`, `lastReport`, `week.result` và `week.archive` giữ nguyên; tuần đã chơi không bị tính lại. Tiền thuê (`dailyRent`) lấy từ bảng `RENT` ở `src/sim/data/rent.ts`, theo độ khó và cấp quán. Tiền thuê trừ từ lần chốt ngày kế tiếp, kể cả hôm nay nếu save ghi giữa ngày.
- Migration 9→10 (chuyện của phố, #268) không đổi dữ liệu. Tuần đang chơi không có `week.street`, nên giữ mục tiêu và quyết định giá, lương tới hết tuần. `cleanStreet` sửa riêng từng trường hỏng. Chuyện hỏng thì tính lại từ `seed`. Cách bán lạ thành chưa chọn. `booked` hỏng thì ghi lại các ngày đã xong theo cỡ quán hiện tại.
- Chỉ năm hàm ghi hay xoá key `cst3d:save:*`: `saveGame`, `deleteSave` (`save.ts`), `retire`, `copyBytes`, `dropMigrated` (`lines.ts`). `tests/save/save-writes.test.ts` quét `src` và đỏ khi có thêm một trong các chỗ sau:

  - Chỗ gọi `setItem`/`removeItem`.
  - Chỗ dùng `saveGame`/`deleteSave` (kể cả import đổi tên).
  - Chỗ nhắc `localStorage`/`sessionStorage` ngoài `defaultStorage`.
  - Một lệnh `clear` trên storage.
- **Xuất và nhập file (#130).**
  - Tải game có nút "Xuất file" trên mọi mục đọc được (Tự lưu và Ô lưu). Khi bấm, `openSave` đọc ô **lúc bấm** và tải đúng `text` đó thành file `coffee-shop-<tên quán không dấu>-day<N>-<yyyymmdd theo savedAt>.cst3d.json`. Hàm dùng là `downloadText` và `saveFileName` ở `src/ui/core/download.ts`, dùng chung với nút Xuất file của Số liệu chơi.
  - Trình duyệt không có blob URL thì mục đó báo `role=alert`, không ghi gì.
  - "Nhập file" mở `<input type="file" accept=".json,application/json">` (có `<label>`). File trên 5 MB bị từ chối, không đọc.
  - `readImport` (`src/save/transfer.ts`) phân bốn lỗi:
    1. Không phải JSON.
    2. JSON không phải save: không có `state` và không phải state v0 có `shopName`.
    3. Save mới hơn game.
    4. Save hỏng (`migrate` báo `invalid`).
  - Đọc được thì hỏi ghi vào Ô lưu 1–3. Ô có ván thì hỏi "Ghi đè?" bằng cùng hộp và cùng hàm với Tạm dừng (`slotOverwrite`, `overwriteBox`, `overwriteChanged` ở `src/ui/core/overwrite.ts`). Code kiểm lại lúc bấm ô và lúc bấm "Ghi đè".
  - `importSave` ghi qua `saveGame` với vỏ mới. Consent thống kê là `unasked`: tải ô đó giữ lựa chọn của trình duyệt này, không lấy của máy kia. Cờ `rescue` không theo. `savedAt` lấy của file nhưng không vượt giờ máy này.
  - Chỉ ghi Ô 1–3, không đụng key `line:`. Tải ô đã nhập là một dòng mới như mọi Ô lưu.
  - Máy chưa có save vẫn mở được Tải game (#172). Nút trên Menu chính không khoá. Dòng dưới nút nói ván từ máy khác nhập ở đây. Không có ô nào tải được thì focus đầu tiên là "Nhập file".
- **Link chuyển ván `#save=` (#176).**
  - Payload là text save, nén `deflate-raw` bằng `CompressionStream`, rồi mã hoá base64url không đệm (`encodeTransfer`, `decodeTransfer` ở `src/save/transfer.ts`). Fragment không gửi lên server.
  - Lúc khởi động, `readTransfer` (`src/save/transferLink.ts`, không import gì để ở chunk menu) đọc payload.
  - Khi game chunk vào và người chơi đang ở Menu chính, `menuShell` gọi `openTransfer`: mở Tải game và gọi `receive(payload)`. Link thắng nút Ván mới/Tải game bấm lúc game chunk chưa về. Người chơi đang ở Cài đặt thì link chờ tới khi bấm Xong.
  - Dán link vào tab đang mở game chỉ đổi fragment, trang không tải lại. `menuShell` nghe `hashchange` và đọc payload bằng `readTransfer` (#198). Ở Menu chính hoặc Tải game thì mở link ngay. Ở màn khác hoặc đang chơi thì link chờ tới khi về Menu chính. Trong quán có một toast báo link đang chờ. Màn nào đang che quán thì toast hiện sau khi màn đó đóng.
  - Link đến sau luôn thắng, kể cả link hỏng: nó thay link đang chờ, link đang hỏi và file đang hỏi ở Tải game. Không ô nào bị ghi.
  - Tải game nhận payload thì `clearTransfer` xoá fragment bằng `history.replaceState`. Trước đó, trang tải lại (game chunk lỗi) vẫn còn link.
  - Tải game giữ ván từ link qua Quay lại, Esc và đổi ngôn ngữ. Ván chỉ hết khi đã ghi vào ô, khi bấm Huỷ, khi bị từ chối, hoặc khi người chơi chọn file khác.
  - `decodeTransfer` trả `bad_link` khi payload không phải base64url, bị cắt, không phải deflate hoặc không phải UTF-8. Text giải nén vượt 5 MB cũng là `bad_link`, như Nhập file. Trình duyệt không có `DecompressionStream` thì báo `unsupported`.
  - Text đọc được đi qua `readImport`, rồi hỏi Ô lưu 1–3 với tóm tắt tên quán, ngày, tiền. Từ đây giống hệt Nhập file: cùng hỏi "Ghi đè?", cùng kiểm lại lúc bấm. File chọn trong lúc link đang đọc thì thắng.
  - Nút "Chuyển sang máy khác" nằm cạnh "Xuất file". Khi bấm, `openSave` đọc ô **lúc bấm**, rồi `encodeTransfer` và `transferUrl` tạo link `#save=`.
  - Trình duyệt có Web Share (`navigator.share`, `canShare` nhận link) thì mở share sheet ngay. Bảng gửi có nút "Chia sẻ link" để mở lại. Không có Web Share thì bảng có nút "Chép link" (`navigator.clipboard`).
  - Link ≤ 2.953 byte (`QR_MAX_BYTES`) thì bảng hiện mã QR. `src/ui/core/qr.ts` tự vẽ mã (chế độ byte, version 1–40), không dùng package. Link dài hơn thì bảng chỉ có một câu: gửi link qua app chat, hoặc dùng Xuất file.
  - Save thật cuối ngày 1 đã dài hơn một mã QR (4.268 ký tự), save ngày 30 khoảng 17.500–19.800 ký tự. Mã QR chỉ hiện với ván rất ngắn.
- `StorageLike` có `length` và `key(i)` (như Web Storage) để liệt kê key `line:`; không có key chỉ mục riêng.
- `migrate()` nâng lần lượt từng phiên bản qua bảng `MIGRATIONS`, rồi kiểm các trường bắt buộc. Save mới hơn bản game báo `version_unsupported`; JSON hỏng báo `corrupt`; thiếu trường báo `invalid`. Đọc slot không bao giờ sửa hay xóa dữ liệu đã lưu.
- Sau khi nâng, menu được bổ sung các món có trong `MENU` mà save chưa có, ở trạng thái tắt và giá mặc định. Ví dụ: `frappe` với save viết trước khi có món này. Bước này chạy với mọi save, kể cả save v2. Món đã có giữ nguyên giá và trạng thái bật/tắt. Món mà bản game không còn biết vẫn nằm cuối menu nhưng bị tắt. Món đó bị bỏ khỏi thống kê ngày: `sold`, `outOfStock`, `missedDemand`, `soldRevenue` của `today` và `history`. Món đó cũng bị bỏ khỏi `lastReport`: bán chạy, hết hàng, `insights`, `levelUp`, `specialOrder`. Lý do: sim và Daily Report tra từng món và sẽ throw.
- Tiếp đó `relayoutTables()` (`src/sim/upgrades.ts`) đặt lại mọi bàn vào chỗ của bố cục hiện tại. Mỗi khu có trong nhà, mở rộng và ngoài hiên. Bàn thứ n (theo id) của mỗi khu lấy chỗ thứ n của khu đó. Khách đang ngồi hay đang đi tới bàn chuyển theo sang ghế cùng phía. Tiền, đồ đã mua và các trường khác giữ nguyên.
- Tiếp đó `settleActors()` (`src/sim/index.ts`) dời khách và nhân viên đang đứng trong vật cản ra ô trống gần nhất. Ví dụ: save cũ có hàng chờ chạy qua ghế. Người đứng trên sàn trống giữ nguyên vị trí.
- `week` và `policies` là trường tùy chọn. Save không có `week` chơi không lịch tuần, không màn kết tuần ([Tuần 7 ngày](#tuần-7-ngày)). Thiếu `policies` thì cả giá và lương là `standard`.
- Bậc hình nâng cấp (`upgradeTier`) tính lại từ `state.upgrades` mỗi lần dựng bố cục. Mục "Mới" (`fresh`) chỉ có trong phiên chơi hiện tại. Không trường nào được lưu, nên save vẫn là phiên bản 3. Save cũ hiện đúng bậc theo cấp đã mua.
- Nhân viên, quà ngày, đơn đặc biệt, VIP, khách quen và đồng phục chỉ thêm trường tùy chọn. Save vẫn là phiên bản 3, không có migration mới:

  | Trường | Thiếu thì |
  | --- | --- |
  | `GameState.retention` | Tạo bằng `ensureRetention` lần đầu cần tới: Tem 0, chưa nhận quà (`lastDate: null`, chuỗi 0), chưa có thành tựu. HUD hiện Tem 0. |
  | `GameState.specialOrder` | Không có đơn hôm nay; ngày mở cửa tiếp theo rút đơn mới. |
  | `Staff.trait`, `Staff.level`, `Staff.exp` | Đặc điểm tính từ hash của seed và id (không ghi vào save), cấp 1, kinh nghiệm 0. |
  | `Customer.vip` | Không phải VIP. |
  | `Order.readyAt` (PO việc 5) | Ly `ready` coi như đã chờ đủ `BARISTA_CARRY_WAIT`: quán không có Phục vụ thì Pha chế rảnh mang ngay. |
  | `GameState.regulars` | Chưa gặp khách quen nào; đếm từ lần ghé tiếp theo. |
  | `GameState.namedGuests` (#246) | Chưa quen khách có tên nào. Mục hỏng hay id lạ bị bỏ khi nạp, các mục còn lại giữ (`cleanNamedGuests`). |
  | `NamedGuestVisits.gift`, `.away`, `RegularVisits.away` (#257) | Chưa tặng, đang bày. Bạn có sẵn trong save cũ mang đồ ở một lượt tốt sau, mỗi ngày một món. Giá trị hỏng bị bỏ một mình, khách vẫn giữ. |
  | `DayStats.guestGift` (#257) | Hôm đó không ai tặng đồ. Id lạ bị bỏ khi nạp. |
  | `Customer.guestId`, `Customer.friendOf` (#246) | Khách vô danh. |
  | `GameState.uniform` | Đồng phục `classic` (`uniformOf`); id lạ cũng mặc `classic`. |
  | `Customer.regularId` | Khách vô danh. |
  | `WeekState.challenge` (E-16) | Tuần đang chơi không có thử thách; nạp đúng sáng ngày 1 của tuần ≥ 5 (pha chuẩn bị) thì `migrate` gọi `ensureWeekChallenge` rút luôn, còn lại tuần kế tiếp tự rút. Thử thách đọc không được (mẫu hay món lạ) bị bỏ. |
  | `DayStats.regularsServed` | 0 khách quen được phục vụ hôm đó. |
  | `DayStats.crew` (#232) | Sáng hôm sau, gợi ý nhập chỉ theo số bán, kể cả khi vừa tuyển người. Giá trị không phải số người theo vai bị bỏ khi nạp. |
  | `DayStats.campaignMult` | Sáng hôm sau, gợi ý nhập chỉ theo số bán, kể cả khi vừa bật chiến dịch. Giá trị không phải số bị bỏ khi nạp. |
  | `GameState.assist` (#137) | Tắt. Giá trị hỏng (không phải `{ patience: boolean }`) cũng thành tắt (`cleanAssist`). |
  | `Customer.assisted`, `DayStats.assisted`, `DailyReport.assisted`, `WeekResult.assisted` (#137) | Không có hỗ trợ; giá trị khác `true` bị bỏ khi nạp. |
  | `GameState.newItemsAnswered` (#214) | Chưa trả lời lời mời Bán thử nào. Giá trị không phải mảng và id món lạ bị bỏ khi nạp (`cleanNewItems`). |
  | `GameState.mode` (#136) | Ván thường. Giá trị khác `'sandbox'` bị `migrate` bỏ (`cleanMode`). |
  | `GameState.custom` (#136) | Ván theo số của độ khó. Giá trị ngoài `CUSTOM_LIMITS` được kẹp lại. Hệ số không phải số bị bỏ, phần còn lại giữ. `custom` không phải object hoặc `startMoney` không hợp lệ thì bị bỏ. Bản build trước hệ số đọc save có hệ số thì giữ `startMoney` và bỏ hai hệ số. |
  | `DayStats.moneyStart`, `DailyReport.moneyStart` (UX-509) | Báo cáo ngày ghi "Tiền hiện có: B" thay cho "Tiền: A → B" và không có dòng "Chênh". Ngày kế tiếp ghi lại từ `state.money` lúc sang ngày. |

  `retention.lifetime` của save cũ được điền khi tạo (`backfillLifetime`). `served` và `revenue` cộng từ các tuần đã xong trong `week.archive`. Sau đó cộng các ngày trong `history` không thuộc tuần đó, và hôm nay nếu đang ở pha `report`. `fiveStar`, `perfectDays`, `threeCupWeeks` bắt đầu từ 0. Mốc thành tựu đã đủ nhờ phần điền này được trả Tem ở `closeDay` đầu tiên.
- Để thêm trường bắt buộc vào `GameState`: tăng `SAVE_VERSION`. Thêm hàm điền giá trị mặc định vào `MIGRATIONS`. Thêm ca kiểm trong `tests/save/`. Trường tùy chọn (`?`) không cần tăng phiên bản.

### Số liệu chơi

Shell ghi một dòng vào `cst3d:playlog` qua `appendPlayLog` khi có một trong các việc sau:

- Bắt đầu hay nạp ván (`run_start`).
- Đổi pha (`phase`).
- Hết ngày (`day_end`) hay hết tuần (`week_end`).
- Tab ẩn hay hiện lại (`hidden`, `visible`, cả `pagehide`).
- Về Main Menu (`quit_to_menu`) hay bấm Chơi lại (`replay`).
- Trả lời sự kiện chọn, hay mở cửa khi chưa trả lời (`event_answer`, #133).

Mỗi dòng chỉ có các field trong `PLAYLOG_FIELDS`:

| Field | Nội dung |
| --- | --- |
| `v` | Phiên bản dòng (1). |
| `run` | Id ngẫu nhiên của một lượt chơi (`crypto.randomUUID`), không gắn với save hay người chơi. |
| `kind` | Loại dòng, như trên. |
| `day` | Ngày game. |
| `phase` | Pha (`preparation` … `report`), `menu` hoặc `week_end` (dòng `hidden`, `visible`, `quit_to_menu` khi màn kết tuần đang mở). |
| `minute` | Phút game tính từ nửa đêm. |
| `at` | Giờ thật, epoch ms. |
| `answer` | Chỉ ở dòng `event_answer`: `accepted`, `declined` hay `missed` (mở cửa khi chưa trả lời). Dòng `event_answer` thiếu field này thì bị bỏ. |

`sanitizePlayLogEntry` bỏ mọi field khác và dòng sai kiểu, cả khi đọc lại dữ liệu đã lưu. Cài đặt › Số liệu chơi có các mục sau:

- Lần dừng gần nhất.
- **Xem chi tiết**: JSON của nhật ký.
- **Xuất file**: tải file `playlog-<YYYYMMDD>.json` từ `exportPlayLog`. File có `version`, `exportedAt`, `entries` và `lastStops` (dòng cuối của mỗi `run`).
- **Xoá** (bấm hai lần).

## Âm thanh

Mọi tiếng đều tạo bằng Web Audio, không có file. `src/audio` không đọc state: mỗi khung, `main.ts` đưa cho nó sự kiện và `ShopNow`.

| File | Nội dung |
| --- | --- |
| `src/audio/cues.ts` | Sự kiện nào thành tiếng nào, khoảng cách và độ to theo số khách. Thuần, không gọi Web Audio. |
| `src/audio/instruments.ts` | Bảy nhạc cụ, vòng tiếng nói và vòng tiếng mưa, mỗi thứ là một buffer tính bằng code. |
| `src/audio/sounds.ts` | Nốt của từng tiếng. Ba nốt Sol, La, Đô (`SHOP`) là ba nốt của quán. |
| `src/audio/music.ts` | Quán lúc này cần loại nhạc nào (`moodOf`), và nốt của từng ô nhịp (`createComposer`). Thuần. |
| `src/audio/room.ts` | Tiếng phòng: âm lượng theo quán (`roomLevels`), chạy và dừng các vòng lặp (`createRoom`). |
| `src/audio/index.ts` | `AudioContext`, limiter, lịch phát nhạc, ly trên bàn, `unlock`, `setHidden`. |

| Tiếng | Khi nào |
| --- | --- |
| `doorbell`, `steam`, `cup`, `coin` | Khách vào, máy bắt đầu pha, món được phục vụ, khách trả tiền. |
| `good`, `angry` | Đánh giá 5 sao, khách bỏ về. |
| `notify` | `notify` khác mức `info`, hoặc `low_stock`. |
| `open`, `close` | `notify` có khoá `shop.opened`, và `dayEnded`. Không dùng phase `opening`: phase này quay lại sau mỗi giờ cao điểm. |
| `gift`, `levelup`, `upgrade` | `named_guest_gift` hoặc `regular_milestone`, `level_up`, mua nâng cấp. |
| `week` | Mở Tổng kết tuần: `onWeekShown(cups)` của `ShellOptions`, mỗi cúp một cụm nốt. |

`audio.play('doorbell')` phát tiếng chuông cửa từ ngoài vòng khung hình.

Khoảng cách giữa hai tiếng cùng loại:

- `MIN_GAP_S` tính bằng giây thật, nên tốc độ game không đổi khoảng cách.
- Tiếng đi theo từng khách (`CROWDED`) thưa dần khi quán đông, và nhỏ đi tối đa 30 %. Quán đầy là 16 khách.
- `shopNow()` trong `src/shopScene.ts` đếm khách từ state. Vì vậy, số khách vẫn đúng khi tua, lúc `drawWorld` không chạy.

Khi tua (#132), chỉ có tiếng lên cấp và tiếng đóng cửa. Tiếng đóng cửa phát sau khi tiếng lên cấp hết.

`prepare()` tính từng phần nhạc cụ lúc rảnh, cách nhau 40 ms, và dừng khi trang ẩn. Vòng tiếng nói có sáu phần, vòng mưa có hai phần. Tiếng nào tới trước nhạc cụ của nó thì tính nhạc cụ đó ngay, nên lần chạm đầu vẫn có tiếng.

Nhạc có sáu loại. Mọi loại đều ở Đô trưởng hoặc La thứ, nên ba nốt của quán hợp với mọi hợp âm.

| Loại | Khi nào |
| --- | --- |
| `morning`, `day` | Quán mở, trước và từ 10:00. |
| `rush` | Giờ cao điểm trước 17:30, kể cả khi mưa. |
| `evening` | Từ 17:30, kể cả giờ cao điểm. |
| `rain` | Trời mưa ngoài giờ cao điểm, và buổi tối có mưa. |
| `rest` | Menu, chuẩn bị, báo cáo, tạm dừng, tua. |

- Mỗi khung hình, `main.ts` gọi `handleEvents(events, shop)`, kể cả khi không có sự kiện. `shop` là `null` ở menu.
- Lịch phát viết trước 1 giây, mỗi lần một ô nhịp. Vì vậy, loại nhạc đổi chậm nhất sau một ô nhịp và 1 giây.
- Mỗi nhóm 8 ô nhịp có giai điệu mới, luôn khác nhóm trước. Sau một nhóm có giai điệu, 45 % số nhóm không có giai điệu.

Tiếng phòng gồm tiếng khách nói (gần và xa), ly đặt trên bàn và mưa. Tiếng phòng đi theo thanh Âm thanh.

- Một vòng lặp chỉ có source node khi âm lượng của nó lớn hơn 0.
- Khi thanh Âm thanh bằng 0, game tạm dừng, về menu hoặc hết ngày, vòng nhỏ dần rồi dừng sau 0,5 giây.
- Khi trang ẩn, vòng dừng ngay. Context bị `suspend` đứng yên, nên không chạy hết đoạn nhỏ dần.
- Khi tua, không có tiếng phòng. Khi chuẩn bị, chỉ có tiếng mưa.
- Vòng chờ buffer của nó. Không khung hình nào tính cả buffer dài.

Nhạc lùi còn 25 % khi có `close`, `levelup` hoặc `week`, rồi trở lại. Hàm của tiếng trả về số giây nhạc lùi.

Nếu có tiếng trong lúc context đang resume, tiếng đó phát khi context chạy. Chờ quá 1 giây thì bỏ tiếng đó.

Mọi tiếng đi qua một limiter (`DynamicsCompressorNode`) trước khi ra loa, để nhiều tiếng cùng lúc không vỡ. Node này tự tăng khoảng 4 dB cho tiếng dưới ngưỡng và không tắt được. Đổi thông số thì đo lại LUFS của mọi cảnh.

Chạy `npm run audio` để đo số tiếng mỗi giây, tỉ lệ lặp, LUFS và true peak từ code thật. Thêm `-- --base <commit>` để so với bản cũ, `-- --wav <thư mục>` để nghe.

## Mẹo hiệu năng

### Khởi động

1. `index.html` vẽ ảnh phố `#street` ngay khi HTML tới (#263). Lớp này có màu nền trời, một ảnh tĩnh và dãy 18 bóng đèn `#bulbs`. CSS và SVG đều inline. Bản build dời `<link rel="stylesheet">` xuống dưới `#boot`, nên lần vẽ đầu không đợi CSS. JS vẫn chỉ chạy khi CSS đã tải.
   - Có bốn ảnh: ngày và tối, khổ dọc (`street-day.webp`, `street-evening.webp`) và khổ ngang (`street-day-wide.webp`, `street-evening-wide.webp`). Trang chỉ tải một ảnh, theo giờ và theo chiều của màn. Service Worker giữ cả bốn.
   - Script inline chọn ảnh ngày hoặc ảnh tối. Nếu save mới nhất đang giữa ngày chơi, script dùng giờ của quán. Nếu không, script dùng giờ trên máy. Lần đầu mở trang, ảnh chỉ được tải sau khi menu hiện. Ảnh không tải được thì màu nền trời giữ nguyên, không có thông báo.
   - Cảnh 3D sau menu tiếp nối ảnh đã chọn: ảnh tối thì ở 18:30, ảnh ngày thì ở 11:00 (`createStreetScene` trong `src/shopScene.ts`). Có save thì cảnh là quán trong save mới nhất. Sim không chạy trên cảnh này.
   - `#street-door` trong `index.html` ghi chỗ của cửa quán và số px mỗi mét. `main.ts` đọc phần tử này để đặt camera, nên cảnh 3D trùng với ảnh. Ở màn ngang, `--door-x`, `--door-y` và `--m` tính chỗ này từ bề ngang thẻ menu (`--card-w`). Nhờ vậy, thẻ không che lối vào và ảnh phủ kín màn.
   - Ở màn ngang từ 1000 px, bóng đèn nằm trên tường quán, trùng với bóng đèn của cảnh 3D (`bulbSpot`). Trong lúc tải, cảnh 3D chỉ thắp số bóng mà trang đã thắp (`OpeningPose.lit`).
   - `main.ts` xoá ảnh và tên quán một giây sau khi canvas có `is-ready`. Bóng đèn ở lại tới khi quán sẵn sàng. `#street-door` ở lại.
   - `#boot` chỉ dành cho trình đọc màn hình cho tới khi mạng chậm hoặc file lỗi. Khi đó thẻ của nó hiện, với một mẹo chơi. Mẹo về phím (`KEYBOARD_TIP_KEYS`, `src/ui/core/tips.ts`) chỉ được chọn khi máy không phải màn cảm ứng.
2. Bóng đèn là chỗ duy nhất hiện tiến độ. Số bóng sáng bằng `floor(% × 18 / 100)`, nên đủ 18 bóng chỉ khi quán đã sẵn sàng. Trình đọc màn hình đọc % qua `role="progressbar"`.
   - Trước khi có menu, script inline tính theo dung lượng file `boot` đã tải xong (Resource Timing). Tổng là file `boot` cộng `scene`, nhân 0,55 (trọng số của mục `code`).
   - Khi có menu, `showOnBulbs` (`src/ui/core/bulbs.ts`) vẽ tiếp từ `SceneGate` bằng cùng công thức (`codeAssets`), nên số bóng không lùi. Khi có lỗi, số bóng dừng lại.
   - Sau 8 s chưa có menu, thẻ `#boot` hiện "Mạng đang chậm, quán vẫn đang mở.". Nếu script hoặc stylesheet tải lỗi, thẻ hiện "Không tải được game" và nút **Thử lại** (tải lại trang).
3. Chunk chính chỉ có UI của menu: `src/ui/screens/menuShell.ts`, `mainMenu.ts`, `settings.ts`, `sceneLost.ts` và phần `src/ui/core` các màn đó dùng. Chunk chính còn có `src/save/settings.ts`, `slots.ts`, `storage.ts`, `playlog.ts`. `main.ts` chạy `createMenuShell`, hiện Main Menu rồi làm mờ `#boot`; đánh dấu `performance.mark('cst:menu')`. Màn Cài đặt và thông báo mất cảnh 3D chỉ dựng khi mở lần đầu (`screens.addLater`), nên menu không chờ hai màn này.
   - Trước khi hiện menu, `createMenuShell` đặt lên `<html>` class `reduce-motion`, biến `--font-scale` và thuộc tính `data-text-size` (#137). Nhờ vậy, menu không vẽ ở cỡ chữ khác rồi mới đổi. Script inline đặt `data-text-size` trước đó, để dãy bóng đèn đứng yên.
   - Ngôn ngữ là `en`: `main.ts` chờ `loadLocale('en')` rồi mới dựng menu (#191). Script inline đã thêm `modulepreload` cho chunk `en-*.js`, nên chunk đó tải song song với chunk chính.
   - Chunk `en-*.js` không tới: menu hiện bằng tiếng Việt và có dòng báo lỗi. Lựa chọn `en` đã lưu vẫn giữ, lần mở sau tải lại.
   - Đổi sang English trong Cài đặt: màn cũ giữ nguyên tới khi chunk tới, rồi mọi màn đổi trong một bước. Tải lỗi thì giữ tiếng Việt và báo ở dòng trạng thái.
   - Chunk có thể tới khi người chơi đã sang Ván mới, Tải game hoặc vào quán. Khi đó `syncLanguage` (`menuShell.ts`) đổi ngôn ngữ ở lần Main Menu, Cài đặt hoặc Tạm dừng hiện tiếp theo. Nhờ vậy, nội dung đang nhập không mất.
   - `--font-scale` là 1, 1,15 hoặc 1,3 theo Cài đặt › Trợ năng › Cỡ chữ. Mọi `--font-size-*` trong `tokens.css` nhân với biến này. `#boot` dùng px cố định, không theo cỡ chữ.
   - `--px` là 1px, 1,2px từ khổ 1920×900 và 1,4px từ khổ 2400×1200. Mọi cỡ chữ, khoảng cách và bề ngang thẻ nhân với biến này. Đặt kích thước mới từ 5 px trở lên thì viết `calc(N * var(--px))`.
   - `.hud` và `.rpt-layer` khai lại các token, nên đặt `--px` riêng ở hai chỗ này được. Từ 1920 px, `fitRow` thử `.is-snug` rồi `.is-plain` (cỡ 1 px) trước khi `.is-compact` ẩn chữ.
   - Main Menu đọc tóm tắt slot bằng `listSlotSummaries`, không nâng cấp hay ghi save. Tóm tắt có tên quán, ngày, tiền, giờ lưu, ngày nhận quà gần nhất và chuỗi quà trong `retention.login`.
   - Dòng "Quà ngày N đang chờ" dưới **Tiếp tục** so ngày đó với ngày trên máy, không import sim. Hàm dùng là `localDateKey` trong `src/ui/core/today.ts` và `pendingGiftDay` trong `mainMenu.ts`.
   - Phần quà ngày chỉ thêm vào chunk chính hai hàm nhỏ đó và phần đọc `retention.login.lastDate`, `streak` trong `slots.ts`. Bấm **Tiếp tục** mới đọc đầy đủ qua `loadGame`.
4. Khi menu đã vẽ (`afterPaint()`), `main.ts` gọi song song `import('./shopScene')` và `import('./render/scene')`, rồi `watchIconAtlas()` tải atlas @1x. Cảnh 3D chỉ chờ hai chunk này. Phần còn lại của game tải trong lúc dựng cảnh, khi mạng đang rảnh.
   - `src/shopScene.ts`: sim, `src/save/save.ts`, quán sau menu (`createStreetScene`) và đường vào quán (`createOpening`). `useShop` trong `main.ts` gắn phần này.
   - `src/game.ts`: HUD, Daily Report, panel, màn chơi `mountGame` và âm thanh. `useGame` tạo âm thanh (`createAudio`) rồi gắn phần game vào menu bằng `attachGame`.
   - Khi hai chunk đầu đã tới, `loadGame` gọi `import('./game')`, rồi việc dựng cảnh bắt đầu ngay. `useGame` chạy sau `cst:world`, nên cảnh không chờ phần này.
   - Nếu Service Worker đang giữ file (lần mở lại), việc dựng cảnh chờ chunk game tới trước. Chờ như vậy tốn vài ms. Nếu không chờ, một khung hình 3D chạy trước `useGame` và quán mở chậm hơn khoảng 25 ms.
   - Người chơi bấm **Ván mới**, **Tải game** hoặc mở link `#save=` trước lúc đó: menu gọi `onGameWanted`, và chunk game được tải ngay. Màn ấy mở khi chunk tới, nếu người chơi vẫn ở Main Menu.
   - Dây bóng đèn ở lại trên canvas tới khi quán sẵn sàng, kể cả khi ảnh phố đã bị xoá (`#street.is-gone`). `#ui` nằm trên dây đèn, nên dây đèn không che màn nào.
   - `appUpdate` chỉ báo `ran` khi cảnh đã hiện và phần game đã gắn. Service Worker xoá cache của bản cũ theo tín hiệu này. Vì vậy một bản có chunk game lỗi không làm mất bản cũ còn chạy được.
   - Chunk game lỗi: cảnh vẫn hiện, mục `code` báo lỗi. Nút **Thử lại** tải lại chunk và không dựng lại cảnh.

   Các việc dựng cảnh chạy theo thứ tự:
   1. `createWorld` dựng cảnh.
   2. `world.prepare()` làm sẵn nhãn của mọi icon (`LABEL_BUBBLES`, `LABEL_FACES`, gồm ngôi sao `VIP_ICON` trên đầu khách `vip`).
   3. `world.prepare()` đưa `WARM_BODIES` nhân vật và `WARM_COINS` popup xu vào pool.
   4. `world.prepare()` biên dịch shader bằng `compileAsync` và nạp texture nhãn bằng `renderer.initTexture`.
   5. `world.prepare()` vẽ một khung warm-up trên canvas còn ẩn, để nạp geometry lên GPU. Khung này có nhân vật đủ kiểu khách và tâm trạng, kèm nhãn, hơi, xu. Ở mức Cao, khung này nạp cả shader bóng đổ. Ở mức Vừa, bóng vào cảnh sau `cst:world` ([Khi chơi](#khi-chơi)).

   Sau đó canvas `#scene` hiện dần (`is-ready`) và đánh dấu `cst:world`. Trước lúc đó vòng khung hình vẫn chạy, chỉ bỏ qua phần vẽ.
5. Khi phần game đã gắn, `enableHdIcons()` tải atlas @2x cho icon trên màn 2x và nhãn 3D ([Icon và font](#icon-và-font)). `holdHdAtlas` giữ atlas này lại tới lúc đó. Nhãn 3D xin atlas ngay khi dựng cảnh, và 294 kB đó sẽ chiếm mạng của chunk game.
6. Sau đó, khi trang rảnh, `world.loadModels()` tải mẫu Blender ([Mẫu Blender](#mẫu-blender-266)). Sau đó `appUpdate.start()` đăng ký Service Worker ([Service Worker](#service-worker-193)).

Lúc build, plugin `cst-loading-screen` trong `vite.config.ts` ghi danh sách file và dung lượng vào `window.__cstAssets`. Có bốn danh sách:

- `boot`: cho Main Menu.
- `scene`: mọi file đến từ `import()` của chunk chính. Đó là chunk `shopScene`, chunk game kèm CSS của nó, chunk dùng chung, `src/render` và `three`.
- `en`: danh mục tiếng Anh. Script inline cộng danh sách này vào `boot` khi ngôn ngữ là `en`. `scripts/check-dist.mjs` kiểm chunk này không lẫn vào chunk khác.
- `fonts`: bốn file Nunito. Script inline `preload` các file này khi trang do Service Worker mở.

Lúc `npm run dev` các danh sách rỗng: trước khi có menu không bóng nào sáng, sau đó số bóng chỉ nhảy theo bước.

Tiến độ cảnh 3D là danh sách thành phần (`LOAD_COMPONENTS` trong `src/ui/core/loadProgress.ts`, hiện bằng `src/ui/core/sceneGate.ts`). Mỗi mục có trạng thái chờ, đang tải, xong hoặc lỗi và tiến độ 0–1; tổng % là trung bình có trọng số.

| Mục (`id`) | Trọng số | Tiến độ lấy từ |
| --- | --- | --- |
| Mã game (`code`) | 55 | `watchDownloads`: dung lượng file `boot` và `scene` (chunk game, chunk dùng chung, `src/render`, `three`) đã xong; lúc dev nhảy thẳng từ 0 lên xong |
| Font (`fonts`) | 5 | `loadFonts()`: `document.fonts.load` cho `Nunito Canvas` 700, cả hai subset |
| Icon (`icons`) | 5 | `onIconAtlas()`: atlas @1x của `watchIconAtlas()` |
| Dựng quán (`world`) | 10 | `createWorld` xong |
| Biên dịch shader (`shaders`) | 15 | `onStep('shaders', f)` của `world.prepare()` (`compileAsync`) |
| Nhãn và texture (`labels`) | 10 | `onStep('labels', f)` của `world.prepare()`: tăng theo từng texture nhãn đã `initTexture`, xong sau khung warm-up |

Âm thanh tổng hợp bằng Web Audio, không có file, nên không có trong danh sách.

`AudioContext` đầu tiên của trình duyệt chặn main thread khoảng 145 ms (#194). Vì vậy, `prepareAudioWhenIdle` gọi `audio.prepare()` lúc rảnh, sau `cst:world`:

- `useGame` tạo âm thanh trước, nên hàm này chỉ được gọi sau `useGame`.
- `prepare()` tạo context, các bus, rồi tính nhạc cụ lúc rảnh ([Âm thanh](#âm-thanh)). Hàm không gọi `resume()` và không phát nhạc.
- Safari không có `requestIdleCallback`: `whenIdle` dùng `setTimeout` 500 ms.
- Trang đang ẩn thì chưa tạo context; hàm chờ tới khi trang hiện.
- Người chơi đã chạm trước khi có audio (nút chờ cảnh 3D, #263) thì hàm gọi luôn `unlock()`, để vào quán là có tiếng.
- `running()` là false tới khi có `unlock()`, kể cả khi trình duyệt cho context chạy ngay.

Cử chỉ đầu tiên gọi `unlock()`: nhạc bắt đầu và context resume. Nếu chưa có context, `unlock()` tự tạo. `watchAudioUnlock` nghe `pointerdown`, `pointerup`, `keydown` trong suốt thời gian trang mở. Hàm gọi `unlock()` mỗi khi `audio.running()` là false, vì iOS có thể suspend hay interrupt context bất cứ lúc nào (#90).

`watchAudioVisibility` gọi `audio.setHidden()` theo `visibilitychange`:

- Trang ẩn thì `ctx.suspend()`, dừng timer nhạc và timer tính nhạc cụ.
- Trang hiện thì resume, kể cả khi đang Tạm dừng. Nhạc chạy tiếp sau ô nhịp đã xếp.
- Cử chỉ lúc trang ẩn không resume (#80).

- Các nút vào quán (**Tiếp tục**, **Bắt đầu ngày 1**, **Tải ô lưu**) nhận lượt chạm ngay khi hiện. Nút gọi `SceneGate.enter(btn, run)`:
  - Cảnh đã sẵn sàng: `run` chạy ngay.
  - Cảnh đang tải: lượt chạm chờ. Nút ghi "Đang mở cửa…" và giữ nguyên kích thước. `run` chạy đúng một lần sau `cst:world`. Chạm lại cùng nút không thêm gì. Chạm nút khác thì lượt mới thay lượt cũ.
  - Người chơi sang màn khác, hoặc cảnh lỗi: lượt chờ bị huỷ. Khi lỗi, nút bị khoá và ghi "Chưa tải được".
- **Ván mới** và **Tải game** mở màn của mình ngay khi chunk game đã tới.
- Quán sẵn sàng (đủ 18 bóng, lượt chờ được chạy) chỉ khi mọi mục đã xong. `main.ts` đánh dấu mục `code` và `labels` xong sau khi phần game đã gắn, tức là sau `cst:world`.
- Sau 8 s chưa xong, tính từ lúc mở trang: dưới các nút có dòng "Mạng đang chậm, quán vẫn đang mở.". Main Menu luôn giữ chỗ cho dòng này.
- Một mục lỗi: dưới các nút có dòng báo lỗi và riêng dòng của mục đó (icon, tên, nút **Thử lại**). Font và Icon tải lại riêng mục đó. Bốn mục còn lại tải lại cùng nhau: `retryModule` gọi lại `import()` cho chunk `shopScene`, chunk game và chunk cảnh. Trình duyệt có thể giữ lỗi của module cũ. Vì vậy, nếu vẫn lỗi mà trang trả lời được, code tải lại trang. Lỗi khi dựng quán hay biên dịch shader (WebGL) báo riêng.
- Khi đang chơi, quán, mở rộng, khu mới và hình theo bậc đều dựng bằng code. Ba thứ tải giữa game. Thứ nhất là chunk confetti, khi Daily Report đầu tiên có lên cấp. Thứ hai là atlas `tiers`, khi mở bảng Nâng cấp lần đầu. Hai thứ này không có chỉ báo tải; lỗi thì bỏ qua: không confetti, icon giữ bậc 1. Thứ ba là chunk thẻ chia sẻ, khi bấm **Chia sẻ** lần đầu. Dòng trạng thái cạnh nút ghi "Đang tạo ảnh…"; lỗi thì ghi để người chơi bấm lại.
- Main Menu không tải thêm file nào cho phần lên cấp và bậc. `equipment.ts`, `upgradeFx.ts` nằm trong chunk `src/render`. Confetti và atlas `tiers` chỉ tải như trên. `fresh.ts` và phần atlas bậc của `icons.ts` nằm trong chunk chính nhưng không tải gì khi menu hiện.

Không import `src/render` hay `three` tĩnh từ `main.ts`, `src/ui`, `src/sim`, `src/save`: làm vậy kéo three.js trở lại chunk chính.

Không import tĩnh `src/sim`, `src/ui/hud`, `src/ui/report`, `src/ui/panels`, `src/audio` hay `src/save/save.ts` từ `main.ts`. Luật này áp cả cho các màn của menu: `menuShell.ts`, `mainMenu.ts`, `settings.ts`. Import tĩnh kéo phần game trở lại chunk chính. Chỉ `import type` được phép. `tests/scripts/startup-graph.test.ts` chặn việc này.

Chunk JS, CSS và font do `npm run build` sinh trong `dist/assets/`. Số đo dưới đây theo `npm run build` của v0.44.0 (Vite 7.3, 1 kB = 1000 byte, như Vite in ra). Sau mỗi đợt làm to bundle, đo lại bảng này. Atlas icon ghi theo file nguồn `public/icons3d/…`; `npm run build` chép nguyên tên sang `dist/icons3d/…`, trang tải qua URL tương đối `icons3d/…`.

| Chunk (`npm run build`) hoặc file nguồn | Raw | Gzip | Tải khi |
| --- | --- | --- | --- |
| `index-*.js` (chunk chính; từ `public/icons3d/atlas.json` chỉ lấy số đo lưới) | 44,7 kB | 17,5 kB | Ngay khi mở trang, cần cho Main Menu |
| `en-*.js` (`src/i18n/en.ts`, #191; đo ở v0.57.2) | 104,5 kB | 30,2 kB | Chỉ khi ngôn ngữ là `en`: ngay khi mở trang, hoặc khi chọn English trong Cài đặt |
| `index-*.css` | 58,6 kB | 10,2 kB | Ngay khi mở trang |
| `shopScene-*.js` (`src/shopScene.ts`; đo ở v0.63.0 cộng PR #289) | 21,8 kB | 7,8 kB | Sau khi Main Menu đã vẽ |
| `game-*.js` (`src/game.ts`; đo cùng lúc) | 301,9 kB | 95,3 kB | Khi chunk của cảnh 3D đã tới; gắn vào sau `cst:world` |
| `game-*.css` (`src/ui/panels/panels.css`, `src/ui/report/report.css`) | 44,8 kB | 7,2 kB | Cùng chunk game |
| `serveCommands-*.js` (chunk dùng chung của chunk game và `src/render`: phần `src/sim` cả hai cần, `src/ui/core/iconMap.ts`, `src/ui/core/serveCommands.ts`; trước #87 tên là `iconMap-*.js`, Rollup đặt tên theo một module trong chunk) | 146,9 kB | 49,4 kB | Sau khi Main Menu đã vẽ |
| `index-*.js` (`src/render`) | 123,4 kB | 44,3 kB | Sau khi Main Menu đã vẽ |
| `three-*.js` | 505,4 kB | 125,8 kB | Sau khi Main Menu đã vẽ; tách riêng để giữ cache giữa các lần deploy. Lớn hơn mức cảnh báo mặc định 500 kB của Vite, nên `build.chunkSizeWarningLimit` là 520 kB |
| `models-*.js` (`src/render/scene/models.ts`, #266) + `shop-models-*.glb` | 4,3 kB + 84,0 kB | 2,1 kB + 46,1 kB | Khi trang rảnh sau `cst:world`, từ mức Vừa |
| `confetti-*.js` (`src/ui/fx/confetti.ts`) | 2,3 kB | 1,2 kB | Daily Report đầu tiên có lên cấp, khi không giảm chuyển động |
| `weekCard-*.js` (`src/ui/share/weekCard.ts`) | 5,7 kB | 2,6 kB | Lần đầu bấm **Chia sẻ** ở màn Tổng kết tuần |
| `nunito-*.woff2` (4 file: latin, vietnamese × 400, 700) | 44,6 kB | (đã nén) | Khi trang dùng tới chữ; không chặn Main Menu |
| `public/icons3d/atlas@1x.webp` | 119,3 kB | (đã nén) | Sau khi Main Menu đã vẽ, ngay sau lệnh xin chunk cảnh, `priority: 'low'`; không chặn Main Menu |
| `public/icons3d/atlas@2x.webp` | 294,5 kB | (đã nén) | Sau `cst:world` trên màn 2x, hoặc khi nhãn 3D cần; một lần cho cả hai |
| `public/icons3d/tiers.json` + `public/icons3d/tiers@1x.webp` hoặc `public/icons3d/tiers@2x.webp` (tải từ `TIER_ATLAS_URLS`) | 10,0 kB + 47,0 kB hoặc 110,7 kB | (ảnh đã nén) | Lần đầu mở bảng Nâng cấp; @2x khi `html.icons-hd` đã có, hoặc thêm @2x khi `icons-hd` bật sau |

Trước khi tách, mọi thứ nằm trong một file `index-*.js` 653,1 kB (180,3 kB gzip). Lúc đó menu chỉ hiện sau khi dựng cảnh và vẽ xong khung hình 3D đầu tiên. JS cần trước khi thấy menu giảm từ 180,3 kB xuống 44,8 kB gzip (số đo lúc tách).

Thời gian tính từ lúc mở trang, bản build qua `vite preview`, Chrome headless không cache trên Apple M2 (ANGLE Metal), trung vị 3 lần:

| Cấu hình | Bản | Nội dung đầu tiên hiện | Main Menu hiện | Cảnh 3D hiện |
| --- | --- | --- | --- | --- |
| Máy bàn, không giới hạn | Một chunk, không màn chờ | 140 ms (menu) | 127 ms | 127 ms |
| Máy bàn, không giới hạn | Tách chunk + màn chờ | 64 ms (màn chờ) | 81 ms | 179 ms |
| Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần | Một chunk, không màn chờ | 1580 ms (menu) | 1582 ms | 1582 ms |
| Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần | Tách chunk + màn chờ | 584 ms (màn chờ) | 743 ms | 1840 ms |
| Máy bàn, không giới hạn | Tách chunk + giao diện hoạt hình (icon SVG, Nunito) | 52 ms (màn chờ) | 146 ms | 249 ms |
| Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần | Tách chunk + giao diện hoạt hình (icon SVG, Nunito) | 624 ms (màn chờ) | 812 ms | 2153 ms |

Trong cùng lượt đo, bản tách chunk trước giao diện hoạt hình là `56ce5ca`. Bản đó cho Main Menu 101 ms trên máy bàn và 757 ms trên di động.

Số đo thay đổi giữa các lượt đo; chỉ so các bản trong cùng một lượt. Lượt đo bản có mặt tiền, đèn ấm, lưới điều hướng và icon 3D, so với `07439cf`:

| Cấu hình | Bản | Nội dung đầu tiên hiện | Main Menu hiện | Cảnh 3D hiện |
| --- | --- | --- | --- | --- |
| Máy bàn, không giới hạn | `07439cf` | 124 ms | 446 ms | 794 ms |
| Máy bàn, không giới hạn | Mặt tiền, đèn ấm, điều hướng, icon 3D | 112 ms | 361 ms | 599 ms |
| Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần | `07439cf` | 780 ms | 1165 ms | 3181 ms |
| Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần | Mặt tiền, đèn ấm, điều hướng, icon 3D | 476 ms | 669 ms | 2515 ms |

Số đo thứ tải hiện tại so với v0.4.0 `f720b6f`: [p22-review.md](reports/p22-review.md#4-hiệu-năng).

Lệnh sau đo thời gian tới khi Main Menu hiện, so với một commit cũ. Lệnh cần Chrome. Nếu Chrome không ở chỗ mặc định, đặt `CHROME_PATH`:

```sh
node scripts/measure-startup.mjs --base <git-ref> --runs 3
```

Script build cả hai bản, chạy `vite preview` và mở bằng Chrome headless không cache. Script in bảng kích thước chunk và trung vị thời gian tới first paint, Main Menu và cảnh 3D. Script đo ở ba cấu hình:

- Máy bàn không giới hạn.
- Di động: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần.
- Phone 390×844 @3x: cùng mạng và CPU, màn hình cảm ứng 390×844, tỉ lệ điểm ảnh 3.

Các bản build chạy ở cổng `PORT` (mặc định 4173) trở lên, mỗi bản một cổng. Nếu `PORT` rỗng, không phải số nguyên hoặc ngoài 1–65535, script báo lỗi và thoát mã 1.

Đo frame time và long task 5 s đầu sau `cst:world`, để kiểm phần warm-up của `world.prepare()` còn chặn giật:

```sh
npm run perf:frames -- --base <git-ref> --runs 5
```

Thêm `--headed` để đo frame time trên cửa sổ có vsync; headless chỉ có số long task đáng tin. Script in tên GPU và cảnh báo khi WebGL vẽ bằng CPU (SwiftShader). Cách đọc kết quả và số đo: [reports/p23-loading-frames.md](reports/p23-loading-frames.md).

### Service Worker (#193)

Service Worker là script trình duyệt chạy riêng với trang. Script này trả file từ cache trên máy người chơi, nên lần mở sau không hỏi lại server. Game cũng mở được khi mất mạng.

| File | Việc |
| --- | --- |
| `src/sw/sw.js` | Worker. JS thuần, không qua bundle. |
| `src/sw/kill.js` | Bản gỡ, xem [deploy.md](deploy.md#gỡ-service-worker). |
| `scripts/lib/service-worker.mjs` | Đọc `dist/` cuối mỗi `vite build`, ghi `dist/sw.js` với danh sách file và hash. |
| `src/ui/core/appUpdate.ts` | Phía trang: đăng ký, báo có bản mới, chuyển sang bản mới. |
| `scripts/check-sw.mjs` | `npm run sw`: kiểm trên Chrome thật. |

**Một cache giữ đúng một bản build.** Tên cache là `cst3d-<hash>`, đổi khi một file bất kỳ hoặc chính worker đổi. Worker không ghi file mới vào cache đang dùng. Nhờ vậy, `index.html` và các chunk trong một cache luôn cùng bản.

Khi có bản mới:

1. Trình duyệt tải `sw.js` mỗi lần mở trang. Tab đang mở hỏi lại mỗi giờ.
2. `sw.js` khác bản cũ: worker mới tải đủ file vào cache của nó. Mỗi file được so với hash (`integrity`). Một file sai hoặc thiếu thì lượt cài hỏng, bản cũ chạy tiếp, lần hỏi sau thử lại. Lượt cài đó không hiện thông báo.
3. Worker mới chờ. Main Menu, Tạm dừng và Cài đặt hiện dòng "Có hàng mới về" kèm nút **Nhận hàng** (`src/ui/core/deliveryLine.ts`). Trong quán, thẻ "Có hàng mới về" chỉ hiện khi hết ngày. Xem [Màn đêm](#màn-đêm-265).
4. Người chơi bấm **Nhận hàng**. Nút chuyển ngay sang trạng thái bận (`showBusy`). `takeDelivery` (`menuShell.ts`) chạy lần lượt.
   1. Hỏi `appUpdate.reachable()`: bản mới có cache riêng (`KEPT`), hoặc server trả lời. Hai câu hỏi đi cùng lúc, chờ tối đa 3 giây. Khi cả hai đều không đạt, trang không tải lại và ghi "Hàng chưa tới, mai có lại."
   2. Lưu ván (`saveForReload`). Nếu lưu lỗi, trang không tải lại, ghi lý do bằng màu lỗi và có nút **Thử lại**.
   3. Ghi dấu quay lại và tên quán đang gõ, khoá trang và cảnh 3D (`inert`), gửi `SKIP_WAITING`. Trang tải lại khi worker mới nhận quyền, chờ thêm tối đa 3 giây (`TAKE_OVER_MS`).
5. Trang bản mới mở lại đúng save đó, không qua Main Menu (#265). Xem [Quay lại đúng chỗ](#quay-lại-đúng-chỗ-sau-khi-tải-lại-265).
6. Nếu người chơi không bấm, bản mới nhận quyền sau khi mọi tab đã đóng.

Không gọi `applyUpdate()` ở chỗ khác. `takeDelivery` là đường duy nhất tới lượt tải lại vì bản mới. Nếu người chơi đổi màn trong lúc chờ mạng, lượt đó bị bỏ.

#### Màn đêm (#265)

Màn đêm là cảnh phố buổi tối giữa hai ngày, có thùng hàng ở cửa và một thẻ giấy (`src/ui/screens/delivery.ts`). Màn này chỉ hiện khi có bản mới đang chờ.

1. Người chơi rời báo cáo ngày: **Sang ngày mới**, link mở bảng trong báo cáo, hoặc nút của màn tổng kết tuần. Cả ba đi qua `leaveReport` trong `game.ts`.
2. `opening.night()` đưa camera ra phố và ẩn HUD. `main.ts` vẽ `createNightScene`: cùng quán, 18:30, đứng yên. Cảnh chỉ vẽ lại khi khung nhìn đổi.
3. Thẻ hiện khi worker trả lời ghi chú (`NOTES`) và cache (`KEPT`), chậm nhất sau 1 giây. Trong 0,4 giây đầu, thẻ không nhận cú bấm, để cú bấm đúp vào **Sang ngày mới** không chọn thay người chơi.
4. Phố nhường chỗ cho thẻ, để cửa và thùng hàng không bị che. `main.ts` đặt chiều cao thẻ vào `--night-card` và class `has-box` cho `#street`.
   - Màn dọc: phố dịch lên tới khi đáy thùng ở trên thẻ.
   - Màn ngang: phố dịch sang trái và lên, để thùng nằm trong màn ở cạnh thẻ.
   - Main Menu có dòng "Có hàng mới về" dùng cùng luật. Thẻ menu không dời chỗ.
   - `npm run layout` (phần `update`) đo: ít nhất 70 % khung thùng nhìn thấy được, trừ màn hẹp hơn 360 px.
5. **Nhận hàng**: xem bước 4 ở trên. `next_day` chưa chạy, nên save ghi ngày vừa hết.
6. **Để mai** hoặc Esc: ngày mới chạy ngay ở bản cũ. Thùng quay lại vào cuối ngày sau.

Quán phá sản không có màn đêm. Dòng ở Main Menu vẫn hiện.

#### Sáng hôm sau (#265)

Trang mới vẽ tiếp đúng con phố mà trang cũ để lại, rồi trời sáng dần trong lúc trang tải.

1. Script inline trong `index.html` đọc dấu quay lại, không xoá. Nếu dấu có `next: true`, `#street` có class `is-dawn` và dùng ảnh tối ở mọi giờ. Tên quán (`name`) và chiều cao thẻ (`card`) lấy từ dấu.
2. Thùng hàng là SVG `#door-box`. Hình này chiếu từ `boxParts` (`src/render/scene/opening.ts`) theo `STREET_VIEW`. Nếu đổi cỡ hoặc chỗ của thùng 3D, vẽ lại SVG.
3. Ảnh ngày `#street-dawn` nằm trên ảnh tối. Độ mờ của ảnh ngày là `--dawn`, bằng phần trăm đã tải. Giá trị này chỉ tăng.
4. Cảnh 3D phía sau dùng giờ ban ngày ngay từ khung đầu, và không có thùng. Khi cảnh xong, `next_day` chạy và camera vào cửa.
5. Nếu Main Menu phải hiện ra, `endDawn` trong `main.ts` đổi `is-dawn` thành `is-day`: ảnh ngày, không có thùng, phố về chỗ cũ.

Khi bật giảm chuyển động, trời không sáng dần. Ảnh tối đứng yên, rồi cảnh ngày hiện trong 200 ms.

`npm run perf:delivery` đo từ lúc bấm tới sáng hôm sau và tìm khung trống. Trên Chrome 159, worker mới nhận sự kiện `activate` 1 giây sau `skipWaiting()`. Trang mới chỉ tải sau sự kiện đó.

#### Ghi chú cho người chơi (#265)

Ghi chú cho người chơi là 1–3 dòng ngắn về điều người chơi nhìn thấy được trong một version. File nguồn là `src/data/player-notes.json`, người viết tay. Cách viết: [deploy.md](deploy.md#ghi-chú-cho-người-chơi).

1. `vite build` chép ghi chú của 10 version mới nhất vào `sw.js`. Ghi chú không nằm trong chunk nào của game.
2. Khi hết ngày, trang cũ gửi `NOTES` cho worker đang chờ (`appUpdate.notes()`).
3. `newestLines` (`src/ui/core/playerNotes.ts`) chọn 3 dòng mới nhất của các version sau version của trang.
4. Nếu worker không trả lời trong 1 giây hoặc không có dòng nào, thẻ ghi "Quán chạy êm hơn."

Không `fetch` một file JSON để lấy ghi chú. Worker cũ có thể trả về file cũ.

#### Quay lại đúng chỗ sau khi tải lại (#265)

Dấu quay lại là một mục trong `sessionStorage` (`cst3d:return`). Dấu ghi slot vừa lưu và version của trang cũ (`src/save/returnMark.ts`). Khi nhận hàng ở màn đêm, dấu có thêm `next: true`, bảng cần mở (`panel`), tên quán (`name`) và chiều cao thẻ (`card`). Khi nhận hàng ở Tạm dừng hoặc Cài đặt, dấu có `paused: true`, và trang mới mở save ở màn Tạm dừng.

1. Lưu xong, trang cũ ghi dấu, rồi gọi `apply()`. Khi không có ván đang chạy hoặc quán đã phá sản, trang không ghi dấu.
2. Trang mới đọc dấu và xoá ngay (`takeMark`). Dấu chỉ dùng được một lần.
3. Menu shell nhận slot qua `returnTo`. Màn hình giữ ảnh phố và dây đèn cho tới khi cảnh 3D xong, rồi mở save. Nếu dấu có `next`, `continueGame` chạy `next_day` trước khi màn hình hiện gì.
4. Nếu không có dấu, dấu hỏng, hoặc save không mở được, Main Menu mở như thường.
5. Nếu cảnh 3D lỗi hoặc tải quá 8 giây, Main Menu hiện ra cùng dòng báo. **Tiếp tục** mở đúng save đó. Khi **Thử lại** phải tải lại cả trang, `recover` ghi lại dấu.

Tên quán đang gõ ở menu hoặc Ván mới cũng qua lượt tải lại, trong mục `cst3d:draft` (`leaveDraft`, `takeDraft`). Trang mới đọc một lần rồi xoá.

Các luật khác:

- Khi trình duyệt không còn chỗ cho cache thứ hai, bản mới vẫn cài xong nhưng không có cache (#235).
  - Thùng hàng hiện như thường. Thẻ ghi thêm "Máy sắp đầy, lần tới cần có mạng để mở quán." **Nhận hàng** mở bản mới từ mạng.
  - Trước khi trang bản mới chạy, cache cũ còn nguyên. Khi mất mạng hoặc server trả lỗi (kể cả 404), worker mở bản cũ từ cache đó.
  - Mỗi trang gửi `CLEAN` cho mọi worker của game: tên chunk chính và `ran` (cảnh 3D đã hiện và phần game đã gắn).
  - **Khi một trang bản mới đã `ran`, không bản cũ nào được mở nữa.** Bản cũ mở save của bản mới sẽ bỏ phần nó không biết, rồi tự lưu đè.
  - Khi mọi tab đều chạy bản mới, worker chép file dùng lại được vào bộ nhớ rồi xoá cache cũ. Sau đó, worker tải phần còn lại và ghi cache mới.
  - Khi còn tab bản cũ, worker chỉ xoá `index.html` khỏi cache cũ. Tab đó vẫn tải được chunk của nó.
  - Trang tải từ mạng có thể mới hơn worker đang giữ quyền. Worker nhận ra nhờ không cache nào có chunk chính của trang, rồi cũng loại bản cũ.
  - Worker không đụng tới cache của bản mới hơn đang chờ. Trang tự báo cho bản đó.
  - Nếu lượt tải hoặc lượt ghi hỏng, game chỉ mở được khi có mạng. Lần mở sau, worker thử lại. Save không đổi.
  - Chrome trả chỗ của cache đã xoá khi worker dừng (worker rảnh thì trình duyệt tự dừng). Vì vậy, lượt ghi lại có thể phải chờ tới một lần mở sau đó.
  - Ghi từng file một. Khi ghi song song và một file hỏng, Chrome vẫn tính chỗ của các file đang ghi dở.
  - Khi chỉ hỏi cache có file hay không, dùng `holds()`. Nếu một response từ cache không được đọc, Chrome giữ chỗ của cache đó sau khi xoá.
  - `index.html` được ghi cuối cùng, nên cache có `index.html` là cache đủ file. Khi sửa `keep()`, giữ thứ tự này.
  - Chỉ đọc cache của bản này qua `own()`. `caches.open()` tạo một cache rỗng.
- Trước khi báo có bản mới, trang gửi `RUNS` để hỏi worker mới: trang có đang chạy đúng bản đó không. Nếu đúng, trang không báo. Worker không trả lời trong 1 giây (bản cũ, bản gỡ) thì trang báo như thường.
- Trang không tự tải lại. Khi một tab bấm **Nhận hàng**, tab khác chạy tiếp bản cũ và có thùng hàng khi hết ngày.
- Cache bản cũ còn đó khi còn tab khác mở, vì tab cũ có thể cần chunk tải sau. Trang bản mới gửi `CLEAN`; worker xoá cache cũ khi mọi tab đang mở đều đã gửi.
- Worker không trả lời `HEAD`. `main.ts` dùng `HEAD` để biết server có trả lời không.
- Tải lại trang bằng trình duyệt vẫn mở bản trong cache, vì worker mới còn chờ. Khi viết chữ bảo người chơi tải lại trang để có bản mới, kiểm lại luồng này.
- Hai nút **Thử lại** (màn chờ `#boot` và danh sách tải cảnh 3D) gỡ worker rồi tải lại khi server trả lời. Nhờ vậy, một bản hỏng trong cache không giữ người chơi lại. Khi mất mạng, worker còn nguyên. Lượt cài sau so hash của file lấy từ cache cũ; file hỏng thì tải lại từ server.
- Trong iframe có `sandbox` mà không có `allow-same-origin`, đọc `navigator.serviceWorker` ném `SecurityError`. Dùng `workerContainer()` của `appUpdate.ts`, không đọc trực tiếp.
- Bản lưu hoặc link `#save=` đến từ bản mới hơn: `takeLatest()` cho bản mới nhận quyền ngay khi cài xong. Payload của link trở lại địa chỉ. Khi người chơi tải lại trang, bản mới mở đúng link đó.
- Từ lúc mở cửa tới lúc hết ngày, màn chơi không báo gì về bản mới (#265). Chỉ Tạm dừng và Cài đặt có dòng yên lặng. Ba dòng đó còn tới khi tải lại.
- Danh sách có mọi file của `dist/`, trừ `sw.js` và `og.jpg`. `scripts/check-dist.mjs` so danh sách với `dist/`; thiếu một file thì `npm run check` lỗi.
- `npm run dev` không có worker. Script đo và script chụp chặn worker (`serviceWorkers: 'block'` trong `scripts/lib/browser.mjs`), nên số đo so được với báo cáo cũ.

Đo lần mở đầu, lần quay lại sau 10 phút và lần mở khi mất mạng:

```sh
npm run perf:repeat -- --base <git-ref> --runs 5
```

Số đo trước/sau: [reports/service-worker.md](reports/service-worker.md).

### Khi chơi

- `getShopLayout(state)` (`src/sim/upgrades.ts`) giữ layout theo từng state, nên một lần gọi chỉ tra một `WeakMap` (#165). Sim gọi hàm này nhiều lần mỗi tick.
  - Layout chỉ dựng lại khi phiên bản layout của state đổi, hoặc khi `state.upgrades`, mảng `state.tables` hay số bàn đổi.
  - Mọi chỗ ghi cấp nâng cấp hay bàn phải gọi `layoutChanged(state)` để tăng phiên bản: `grantUpgradeLevel`, `removeDecor`, `relayoutTables`. Nếu không gọi, sim dùng layout cũ.
  - `tests/sim/layout-writes.test.ts` quét `src/` và chặn chỗ ghi mới ở hàm khác.
  - Phiên bản nằm ngoài state, nên save không đổi. State vừa nạp hay clone dùng chung layout theo chữ ký nâng cấp và bàn.
  - Bot `d_manage` 20 tuần: 6,56 s xuống 5,41 s; một lần gọi: khoảng 3,7 µs xuống khoảng 17 ns.
- Gợi ý phím (keycap `<kbd>`, câu nêu tên phím) bọc trong `keyHint(...)` (`src/ui/core/keyHint.ts`, #202). Khối `@media (hover: none), (pointer: coarse)` trong `ui.css` ẩn `.key-hint` và `kbd` cho mọi màn. Không thêm class riêng cho từng màn. Chữ chọn trong code (mẹo màn tải) thì hỏi `isTouchScreen()`. Test: `tests/ui/touch-key-hints.test.ts`.
- UI dựng DOM một lần bằng `h()` và cập nhật qua `Watcher` (`src/ui/core/dom.ts`); khung hình không đổi gì thì không chạm DOM. Daily Report chỉ dựng lại khi `state.lastReport` đổi.
- Bàn, ghế, đồ trang trí trong quán và nhà, cây, đèn ngoài phố dùng `InstancedMesh` với vật liệu dùng chung.
- Nhân vật (`src/render/actors/rig.ts`, #264) là một `SkinnedMesh` với 11 xương: hông, thân, đầu, hai cánh tay trên, hai cẳng tay, hai đùi, hai cẳng chân. Hệ thống lấy nhân vật từ pool (`src/render/actors/pool.ts`) thay vì tạo mới.
  - Mọi người dùng chung buffer vị trí, pháp tuyến, trọng số xương và một vật liệu màu theo đỉnh. Mỗi người chỉ giữ buffer màu của mình.
  - Không `dispose` geometry của một người khi cảnh còn chạy. Three.js sẽ xoá buffer chung của mọi người.
  - Mức Thấp dùng cùng bộ xương với lưới ít đoạn hơn (`setDetail`), trung bình khoảng 1.000 tam giác mỗi khách thay vì khoảng 2.700. `tests/render/body.test.ts` giữ hai trần: 5.000 tam giác mỗi người, và mức Thấp không nặng hơn trước khi có mặt và tóc.
  - Mắt, má, lông mày và miệng là hai mesh màu theo đỉnh, dùng `SHARED_MATERIAL`. `FACES` giữ số đo của năm tâm trạng. Đốm sáng nằm trong mesh mắt, nên chớp mắt khép cả hai.
  - Có 5 kiểu tóc (`HAIR_STYLES`), chọn theo `look`. Dưới mũ, mọi người dùng một mái tóc chung nằm gọn trong mũ. Mức Thấp ẩn mái tóc đó.
  - `addRim` thêm viền sáng ấm vào vật liệu của thân, tóc và phụ kiện. Mọi vật liệu này dùng một hàm, nên chung một shader program.
  - Khách cao thấp và rộng hẹp khác nhau vài phần trăm theo `look`. Khi khách ngồi, cỡ trở về 1 để vừa ghế và bàn. Nhân viên và người chơi luôn cỡ 1.
  - Cốc, khay, ca sữa, khăn và túi là mesh rời gắn vào cẳng tay. `applyPose` xoay chúng về phương đứng sau mỗi lần đổi dáng.
  - Dáng (`poseFor` trong `animations.ts`) viết bằng code. Đổi dáng đi từ dáng đang hiện: ngồi xuống 0,7 giây (`SIT_SECONDS`), đứng lên 0,45 giây (`STAND_SECONDS`), còn lại 0,18 giây.
  - `fitSeat` nâng hông và tay theo nệm ghế cấp 2–3 và mặt bàn đá. Số đo bàn ghế chỉ có ở `TABLE` và `CHAIR` trong `scene/shop.ts`. Hình vẽ, dáng ngồi và test cùng đọc hai hằng số đó.
- Âm thanh cùng loại có khoảng cách tối thiểu tính bằng giây thật, nên tốc độ 8x không chồng tiếng. Xem [Âm thanh](#âm-thanh).
- Khi `state.paused` (màn Tạm dừng, Cài đặt mở từ Tạm dừng), `world.update` vẫn chạy mỗi khung. Hàm chỉ gọi `renderer.render` khi khung hình đổi (`RenderGate` trong `src/render/scene/renderGate.ts`, #111). Khung hình đổi trong các trường hợp sau:

  - Khung tạm dừng đầu tiên.
  - Camera đổi pose quá `POSE_EPSILON`.
  - Tường còn đang hạ hay nâng (`ShopView.wallsMoving`).
  - Pháo sáng nâng cấp còn bay (`UpgradeFx.active`).
  - Quán dựng lại.
  - `invalidate()` khi resize, đổi chất lượng, Giảm chuyển động, xem thử kiểu trang trí hay WebGL context được khôi phục.

  Giữa các lần đó canvas giữ khung đã vẽ. Đang chơi, Main Menu, Daily Report và Tổng kết tuần không tạm dừng (phố vẫn chạy) nên vẽ mỗi khung. Đồng xu xoay trên bàn đứng yên khi tạm dừng.
- Tiền bay khi bán (`CoinFx` trong `src/render/actors/fx.ts`): đồng xu nhảy theo cung, xoay quanh trục y rồi vỡ thành xu vụn ở `COIN_BURST`. Chip "+X đ" giữ kiểu nổi lên rồi mờ. Tối đa `COIN_POOL` (8) xu cùng lúc, quá thì lấy lại xu cũ nhất. Xu đứng yên khi game tạm dừng. Mức Thấp và Giảm chuyển động giữ kiểu cũ: xu đứng yên, mờ dần, không vỡ.
- HUD và Daily Report nảy bằng Web Animations (`element.animate`), không thêm CSS:

  - Tiền tăng thì số tiền phóng 1 → 1,12 → 1 trong `--duration-base` (200 ms), với easing `--easing-out` của `tokens.css`. Nếu không đọc được token, code dùng `MONEY_BOUNCE_MS`, `MONEY_BOUNCE_EASING` cùng giá trị. Hai lần nảy cách nhau ít nhất `MONEY_BOUNCE_GAP_MS` (300 ms) (`src/ui/hud/hud.ts`).
  - Thẻ lên cấp rung huy hiệu cấp ±3 px trong `BADGE_SHAKE_MS` (300 ms). Rung bắt đầu sau khi huy hiệu bật lên `BADGE_POP_MS` (400 ms) (`shakeBadge` trong `src/ui/report/report.ts`).

  Cả hai bỏ qua khi Giảm chuyển động bật (`prefers-reduced-motion` hay class `reduce-motion`).

Chất lượng đồ họa:

| Mức | `pixelRatio` tối đa | Bóng đổ | Ánh sáng môi trường | Mật độ phố | Chi tiết quán | Chuyển động nhẹ | Đèn điểm trong quán |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Thấp | 1 | Tắt | Tắt | Thấp | Bỏ lọ hạt, đèn thả, diềm mái hiên, song cửa sổ | Tắt | 0 |
| Vừa | 1,5 | Một shadow map tĩnh, bóng tiếp xúc | Bật | Vừa | Đủ, trừ hộp hoa dưới cửa sổ | Bật | 2 |
| Cao | 2 | Shadow map vẽ mỗi khung, bóng tiếp xúc | Bật | Cao | Đủ | Bật | 2 |

Hiệu ứng theo mức:

| Mức | Vệt mưa (`rainDrops`) | Giọt bắn (`rainSplashes`) | Xu vụn mỗi lần vỡ (`DEBRIS_BY_QUALITY`) | Hơi nước mỗi cột (`STEAM_PUFFS_BY_QUALITY`) | Vùng sáng dưới đèn |
| --- | --- | --- | --- | --- | --- |
| Thấp | 120 | 0 | 0 | 0 | Không |
| Vừa | 350 | 48 | 4 | 3 | Có |
| Cao | 900 | 120 | 6 | 5 | Có |

Giảm chuyển động giữ `RAIN_REDUCED_SHARE` (40%) vệt mưa, bỏ giọt bắn, xu vụn và hơi nước.

Ánh sáng và vật liệu cảnh (`src/render/scene/renderer.ts`, `dayCycle.ts`, `parts.ts`, `environment.ts`):

- Chiếu sáng gồm `HemisphereLight` + `DirectionalLight` tông ấm, cộng `scene.environment` lấy từ `RoomEnvironment` của three qua `PMREMGenerator` (0 byte tải). Env map dựng một lần, dùng lại qua các lần đổi mức; mức Thấp tắt env để bớt một lần lấy mẫu mỗi điểm ảnh.
- Mỗi mức có một bộ đèn trong `LIGHTING` (Thấp hemi 1,6 + sun 1,8; Vừa và Cao hemi 1 + sun 1,8 + env 0,1). Tổng `totalLightOf` không vượt `LIGHT_BUDGET` (3,4), env tính bằng `ENV_AS_HEMI` (6) lần hemi.
- Ánh sáng theo giờ (`createDayCycle` trong `dayCycle.ts`, gọi mỗi khung sau `street.update`): `lightingAt(minute, weather)` (`src/render/street/layout.ts`) nội suy 7 mốc 06:00–21:00. Kết quả là hệ số tương đối so với trưa nắng (`sunScale`, `fillScale`; trưa nắng là 1), màu nắng, màu trời, `lamps` và `evening`. `scaleLighting` nhân hệ số với `LIGHTING` của mức: sun × `sunScale`, hemi và env × `fillScale`, nên không giờ nào vượt `LIGHT_BUDGET`.
- Mưa: nắng × 0,72, fill × 0,9, trời pha xám, `lamps` tối thiểu 0,4. Nóng: nắng × 1,08 nhưng fill × 0,9 (tương phản gắt hơn, tổng vẫn trong ngân sách) và tông nắng ấm hơn.
- Màu buổi tối (#264) theo `evening`: 0 ban ngày, 0,5 lúc 18:00, 1 từ 19:30. `evening` chỉ theo giờ, còn `lamps` giữ tối thiểu 0,4 khi mưa. Màu nào chỉ dành cho buổi tối thì dùng `evening`.
- `tintHemisphere` đổi màu fill từ kem trên nền cát sang tím nhạt trên nền ấm. `scaleLighting` tăng hemi thêm tối đa `EVENING_HEMI` (35%). Mức Thấp chỉ nhận 35% phần tím, vì nó không có vùng sáng ấm trên sàn.
- `ShopView.tintLawn` làm bãi cỏ lạnh và tối hơn vào buổi tối. Hàm này ghi lại màu đỉnh của cỏ, nên cỏ vẫn dùng vật liệu chung.
- Hướng nắng `sunDir`: mặt trời mọc ở đông (+x) lúc 06:00, cao nhất 62° lúc trưa, lặn ở tây (−x) lúc 21:00. Góc thấp nhất là 22°. Nắng luôn nghiêng về phía phố (+z) để mặt tiền có nắng. `DirectionalLight` đặt cách tâm quán `SUN_DISTANCE` (20) theo hướng đó, nên bóng đổ đổi theo giờ; shadow camera giữ nguyên.
- Đồ trong quán và ngoài phố dùng chung một `MeshStandardMaterial` (`SHARED_MATERIAL`, roughness cao, không `flatShading`). Pháp tuyến của từng khối quyết định mặt phẳng hay mặt cong. Vật liệu này bắt ánh sáng môi trường mà vẫn giữ nét hoạt hình. Một `CanvasTexture` vân nhỏ (≤ 128 px) vẽ lúc chạy, lát lên mọi mặt làm map màu.
- Mỗi máy và dụng cụ (`espresso`, `fast`, `grinder`, `pastry_case`, `blender`, `ice_maker`, `dishwasher`) là một mesh gộp (`machineGeometry` trong `equipment.ts`), một draw call. Quầy (`counterGeometry`) cũng vậy.
- Máy và quầy đổi hình theo bậc `upgradeTier` (0..3, `getShopLayout` ghi vào `tier`). Bậc 0 và 1 là hình gốc. Bậc 2 thêm chi tiết chức năng và đế thép. Bậc 3 có đế vàng và huy hiệu sao vàng. Số tam giác bậc 3 không quá 1,6 lần bậc 1. Bàn ghế, dù và trang trí cũng đổi hình theo bậc ([Lên cấp, bậc nâng cấp và mục mới](#lên-cấp-bậc-nâng-cấp-và-mục-mới)).

#### Mẫu Blender (#266)

Cảnh mở bằng ghế, tóc và máy pha dựng từ code. Mẫu Blender vào sau, theo thứ tự:

1. Sau `cst:world`, khi trang rảnh, `main.ts` gọi `world.loadModels()`.
2. `askModels` trong `scene/index.ts` gọi `import('./models')`, rồi tải `shop-models.glb` một lần. Mức Thấp không tải. Khi người chơi đổi từ Thấp lên mức cao hơn, game mới tải.
3. `shopModels` kiểm file và dựng thử mọi món ở mọi bậc. File sai thì hàm báo lỗi ở bước này, trước khi cảnh đổi.
4. `compileAsync` biên dịch shader của tóc. Tóc cần shader riêng, vì bóng nướng nằm trong màu đỉnh.
5. `ShopView.useModels` thay geometry của ghế và máy pha trên cùng mesh và cùng vật liệu. Hai món này không có shader mới, không thêm draw call.
6. `useHairModels` đổi tóc dùng chung. `Actors.dress` và `Street.dress` thay tóc của người đang có trong cảnh. Người đến sau tự lấy tóc mới.
7. Game đánh dấu `cst:models`. Script đo và chụp chờ mark này.

- Nếu file không tới hoặc bị hỏng, hình từ code ở lại. Người chơi không thấy thông báo; console có một dòng `warn`.
- Ba bậc ghế dùng chung một mẫu. Bậc 1 có chân gỗ. Bậc 2 có chân thép và đệm. Bậc 3 có chân vàng, đệm và lưng được kéo cao tới `CHAIR.backTop`.
- Bốn kiểu tóc theo `look`: short, bob, bun, curly. Kiểu thứ năm (đuôi ngựa), tóc dưới mũ và mọi tóc ở mức Thấp vẫn từ code. Tóc không đổ bóng, nên chỉ có một lượt vẽ.
- Máy pha có bốn hình theo cấp `better_machine`. Mỗi cấp có màu riêng (`MACHINE_TIERS`). Cấp 2 có một phễu và đế thép. Cấp 3 có hai phễu, đế vàng và sao vàng. Cấp 4–6 giữ hình cấp 3.
- Vùng bấm của máy và ghế giữ như hình từ code (`pickWhole` trong `shop.ts`).
- Geometry của ghế và máy pha có thêm hình thô ở cuối. `drawRoughShadow` đổi `drawRange` để shadow map chỉ vẽ hình đó. Nhờ vậy, mức Cao không vẽ mẫu thật hai lần.
- Ba lô ẩn ngay khi khách bắt đầu ngồi (`BACKPACK_DOWN` trong `rig.ts`) và hiện lại khi khách đã đứng hẳn. Lưng ghế mới hở, nên ba lô sẽ xuyên qua nếu còn hiện.
- Service Worker giữ `.glb` trong cache như mọi file của bản build, kể cả khi máy đặt mức Thấp. Trang ở mức Thấp thì không xin file này.
- Cách dựng lại mẫu: [media.md](media.md#mẫu-blender).

Bóng đổ (`src/render/scene/shadows.ts`, `ground.ts`, `SHADOWS` trong `renderer.ts`, #264):

- Mức Vừa dùng một shadow map tĩnh 1536 px (`shadowMap.autoUpdate = false`). `ShadowClock` cho vẽ lại khi bố cục, đồ khách tặng, mức đồ họa hoặc WebGL context đổi, và sau mỗi `SHADOW_MINUTES` (6) phút game.
- Khi tường đang nâng hoặc hạ, map chỉ vẽ lại mỗi `WALL_FRAMES` (4) khung. Khi tường dừng, map vẽ thêm một lần. Khung đó luôn được vẽ, kể cả lúc tạm dừng.
- Bóng ở mức Vừa không làm game mở chậm hơn, vì chúng vào cảnh sau `cst:world`. Thứ tự:
  1. Lần `update()` đầu tiên gọi `import('./ground')`. File này là một chunk riêng.
  2. `compileAsync` biên dịch shader của bóng tiếp xúc.
  3. Shadow map được vẽ lần đầu, lúc độ đậm còn là 0.
  4. Hai loại bóng cùng đậm dần trong `SHADOW_FADE` (0,9) giây.

  Nếu chunk không tải được, quán chỉ thiếu bóng tiếp xúc.
- Yêu cầu vẽ lại giữ nguyên tới khi có một khung được vẽ, vì `RenderGate` có thể bỏ khung lúc tạm dừng.
- `Street.clearView` hạ nhà che quán theo góc camera (`clearHeight` trong `layout.ts`). Nhà thấp nhất còn `LOT_STUB` chiều cao. Nhà ngoài tầm che giữ nguyên.
- Người, xe và toà nhà không vào map tĩnh. `withoutCasters` tắt `castShadow` của chúng trong đúng khung vẽ map, rồi bật lại. Thêm vật biết đi trên phố thì thêm nó vào `Street.uncast`.
- Mức Cao vẽ map 2048 px mỗi khung, có cả người và xe.
- `GroundShadows` vẽ mọi bóng tiếp xúc bằng một mesh instanced, một draw call, tối đa `MAX_CONTACTS` (160). Mỗi bàn và các ghế của nó là một bản (`chairs`). Đồ đạc được ghi trước, rồi tới bóng chân của mọi người, sau cùng là bóng ngược nắng. Quán lớn nhất đủ 56 khách ngồi và 15 người đứng vẫn vừa giới hạn này.
- Phần đứng yên (tường, bàn, ghế, chậu cây, quầy, máy, đồ khách tặng) chỉ ghi lại khi nó đổi. Khi tường chạy, chỉ phần tường được ghi lại. Phần người ghi mỗi khung từ `Actors.eachPerson`. Hàm này cho biết mỗi người ngồi tới đâu (0 đứng, 1 đã ngồi). Nhờ vậy, bóng chân trượt theo chân lúc ngồi xuống và đứng dậy.
- Người đứng có thêm một bóng mềm ngược hướng nắng ở mức Vừa. Mức Cao đã có bóng thật nên không vẽ bóng này.
- Bóng tiếp xúc vẽ trước mọi vật trong suốt (`renderOrder` −1), nên không làm tối nhãn, bong bóng hay vùng sáng dưới đèn.
- Mức Thấp không có shadow map và không có mesh bóng tiếp xúc trong cảnh.

Cạnh bo, tán lá và cỏ (#264):

- Đồ đạc, quầy và máy dựng từ một `Kit` (`parts.ts`). Mức Vừa và Cao dùng `FINE`: hộp vát cạnh 0,018 m, trụ ít nhất 14 cạnh, mặt bàn 20 cạnh. Mức Thấp dùng `PLAIN`, giữ đúng số tam giác cũ.
- `ShopView.setQuality` đổi hình tại chỗ khi người chơi đổi mức đồ họa. Khoá cache của `tiered()` có tên kit.
- Không vát cạnh các hộp 1×1×1 của tường và sàn. Game kéo giãn chúng, nên cạnh vát cũng bị kéo dài.
- Tán lá là các quả cầu gộp lại: chậu cây tối đa 500 tam giác, cây phố tối đa 800. Mức Thấp giữ cây 88 tam giác.
- `Lawn` (`lawn.ts`) nằm trong chunk `ground`. Nó thay bãi cỏ trơn ở mức Vừa và Cao, rồi hiện dần cùng bóng đổ. Bãi cỏ mới dùng chung geometry với bãi cỏ trơn, nên `tintLawn` đổi màu cả hai.
- 330 bụi cỏ và 120 hoa tốn hai draw call. Quanh quán mọc dày, càng ra mép bãi cỏ càng thưa. `growsAt` giữ chúng ngoài quán, ngoài sân và ngoài lối vào. `plant` trồng lại khi bố cục đổi.

Mặt tiền và chi tiết quán (`src/render/scene/facade.ts`):

- `facadePlan(layout, quality)` đặt cửa sổ, cửa kính, mái hiên và biển tên quán (`state.shopName` vẽ lên canvas). Hàm còn đặt chậu cây, bậc thềm, kệ lọ hạt, bảng menu, đèn thả, thảm cửa và quạt trần. Cửa sổ bỏ chỗ có tranh hay kệ sách. Quạt trần: một ở phòng chính, khu mở rộng cứ khoảng 4,5 đơn vị một quạt (một quạt ở cấp 1–2, hai ở cấp 3–4).
- Tường, sàn và cửa sổ theo `buildingArea`, nên nối liền tới mép khu mở rộng ở mọi cấp (cấp 4 tới x = 13,5). Nhà bên phía quán ngoài phố đứng từ |x| ≥ `NEAR_BUILDINGS_MIN_X` (15), không đè quán cấp 4. Dãy nhà bên phải đứng từ x = `RIGHT_BUILDINGS_MIN_X` (18). Căn đầu cao tối đa `RIGHT_BUILDINGS_MAX_HEIGHT` (4,5 m), xa thêm 1 m thì được cao thêm 1 m. Nhờ vậy nhà không che bàn và khách ở góc camera mặc định (#274).
- `FacadeView` gộp thành vài mesh, chỉ dựng lại khi `layoutKey` hoặc mức đồ họa đổi.
- Đồ gắn tường co và ẩn theo tường khi tường hạ. Khung cửa, mái hiên và biển đứng riêng, nên vẫn thấy khi tường trước hạ.

Đồ khách tặng (`src/render/scene/gifts.ts`, #257):

- `GiftsView` vẽ các món của `objectsOnShow(state)`: 6 món của khách có tên, 3 món của khách quen. Mỗi món có dạng 1 và dạng 2, trừ đồng hồ và thiệp.
- `giftSpot(id, layout)` cho chỗ của từng món theo bề ngang quầy (3, 4,5 và 6 m). Món đồ nằm trên quầy, trước mặt quầy hoặc trên tường sau.
- Không món nào có footprint, nên đường đi của khách không đổi. `ShopView.pickables` không có đồ khách tặng, nên cú bấm đi xuyên qua tới vật phía sau.
- Dây cờ, đồng hồ và thiệp co và ẩn theo tường sau (`syncWall`).
- Khi mua nâng cấp quầy, đồ trên quầy co giãn cùng quầy (`followCounter`). `UpgradeFx` gọi hàm này sau khi đặt tư thế nảy.
- Mỗi khung chỉ so các số mà `shopObjects()` đọc, không cấp phát. Mesh chỉ dựng lại khi danh sách món, tên trên dây cờ, bề ngang quầy hay phòng đổi. Lần dựng lại bật `giftsChanged`, nên `RenderGate` vẽ một khung cả khi game tạm dừng.
- `garlandLetters(name)` tách tên quán thành từng chữ viết hoa, giữ đủ dấu. Mọi chữ vẽ trên một canvas. Tên dài thì cờ nhỏ lại để vừa tường.
- `UpgradeFx` so `gifts.stages` như so cấp nâng cấp. Cất đi hay bày lại không đổi `stages`, nên không lấp lánh.
- Đèn nhỏ dùng `GLOW_MATERIAL`, mép chao đèn bàn dùng `GLASS_MATERIAL`. Vệt sáng trên quầy theo `setGlow`. Không món nào thêm `PointLight`.
- `world.prepare()` gọi `gifts.warm(true)` để biên dịch sẵn hai vật liệu riêng (chữ và vệt sáng). Nhờ vậy, món đầu tiên tới không làm khựng khung hình.

Đèn ấm và chuyển động (`src/render/scene/ambient.ts`):

- `shopLightsOn(minute, weather)`: đèn quán bật từ chiều, khi `lamps` của `lightingAt` đạt `LIGHTS_ON_LAMPS` (0,44, khoảng 17:45 ngày nắng). Trời mưa bật sớm hơn `RAIN_LEAD` (45 phút game).
- `warmGlow(minute, weather)`: 0 trước lúc bật, tăng mượt lên 1 trong `LIGHTS_ON_RAMP` (20 phút game) sau lúc bật. Trời mưa giữ tối thiểu 0,4 cả ngày.
- Hệ số này làm kính cửa sổ, cửa và ống biển neon phát sáng (`GLASS_MATERIAL` emissive), bóng đèn sáng hơn và biển hiệu ấm lên.
- Mức Vừa và Cao thêm vùng sáng ấm trên sàn: một ở quầy và một ở mỗi dãy bàn trong nhà (`floorPools`, tối đa `MAX_POOLS`). Mọi vùng là một `InstancedMesh` phẳng blending cộng, chỉ đổi opacity theo hệ số. Ban ngày opacity là 0. Mesh luôn `visible` để `compileAsync` trong `world.prepare()` biên dịch sẵn shader. Mức Thấp không có.
- Mức Vừa và Cao thêm 2 `PointLight` ấm không đổ bóng. Đèn và vùng sáng tạo theo mức đồ họa chứ không theo giờ.
- Chuyển động chỉ xoay mesh có sẵn. Chuyển động gồm quạt trần quay, chậu cây và cây cửa rung lệch pha, diềm mái hiên phấp phới. Hơi nước trên máy pha khi có đơn `brewing` cũng là chuyển động.
- Chuyển động dừng khi game tạm dừng. Chuyển động tắt ở mức Thấp và khi Giảm chuyển động bật. Giảm chuyển động bật khi cài đặt `reducedMotion` là `reduce` (`world.setReducedMotion`) hay trình duyệt bật `prefers-reduced-motion`.
- Hơi nước máy pha và cốc nóng dùng chung `Steam` của `src/render/actors/fx.ts`. Mỗi cột dựng sẵn `STEAM_PUFFS` (5) sprite. `setSteamQuality` chọn số sprite hiện theo mức (Vừa 3, Cao 5).

Mưa (`src/render/street/rain.ts`):

- `createRain` vẽ vệt mưa xiên theo gió `RAIN_WIND` trong một `LineSegments`, dài và đậm khác nhau từng giọt (`rainDrop`). Mức Vừa và Cao thêm vòng giọt bắn trên vỉa hè, mặt đường và mái hiên trong một `InstancedMesh` (`splashAt`, sống `SPLASH_LIFE` 0,3 s).
- Buffer cấp một lần theo mức Cao; mỗi khung chỉ ghi lại vị trí và số vẽ. Không mưa thì không vẽ gì. Mưa theo đồng hồ phố nên đứng yên khi tạm dừng.
