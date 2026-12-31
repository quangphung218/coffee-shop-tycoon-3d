# CLAUDE.md

Game web 3D low-poly quản lý quán cà phê, viết bằng TypeScript + Three.js, build bằng Vite, chạy trên GitHub Pages.
Lõi mô phỏng (`src/sim`) tất định và tách khỏi phần vẽ; chữ trong game và docs đều là tiếng Việt.

## Lệnh

| Lệnh | Khi nào |
| --- | --- |
| `npm run check` | **Cổng kiểm bắt buộc trước khi commit**: `tsc --noEmit` → `vitest run` → `vite build`. |
| `npm test` | Chỉ chạy test (`vitest run`, gom `tests/**/*.test.ts`). |
| `npx vitest run tests/sim/day.test.ts` | Chạy một file test. |
| `npm run test:changed` | Khi đang code: chạy test có nhắc tên file đã đổi so với `origin/main`, bỏ qua ván dài (`// @long-game`). Không thay `npm run check`. |
| `node scripts/mutate.mjs --files … --tests …` | Đột biến: đổi từng chỗ nhỏ trong code, ghi test nào đỏ. Chạy trước khi xoá test. Tối đa 2 worker, không đưa vào CI. |
| `npm run layout` | Build rồi kiểm tràn ngang, HUD, các bảng ở 390–2560 px (1.246 phép đo; `LAYOUT_JOBS=4` hết khoảng 4 phút). Mặc định `LAYOUT_JOBS=1` vì máy chạy chung nhiều agent. Chạy khi sửa `src/ui`. Giữ chung lockfile đo hiệu năng với `perf:frames`, `measure-startup`: chờ lượt đo đang chạy xong. |
| `npm run layout -- --changed` | Chỉ đo phần liên quan tới file giao diện đã đổi so với `origin/main`, khoảng 1–2 phút. Chạy trong lúc sửa `src/ui`; CI đo cả bộ. |
| `npm run layout -- --locale en` | Như trên, mọi trang mở bằng tiếng Anh (`LAYOUT_LOCALE=en`). Chạy khi đổi chữ trong danh mục `en`. |
| `npm run perf:frames` | Build rồi đo frame time; `-- --base <commit>` để so bản cũ, `-- --scene dusk-rain` hoặc `noon-sunny` để đo cảnh P29. Giữ lockfile chung cả máy: hai lượt đo (kể cả ở hai worktree) không chạy song song. |
| `npm run media -- --scenario <id>` | Build rồi chụp theo kịch bản `scripts/scenarios/<id>.mjs` (`p29`, `p30`…); `media:p29`, `media:p30` là tên tắt. Xem `docs/media.md` mục Kịch bản chụp. |
| `npm run sw` | Kiểm Service Worker trên Chrome thật, khoảng 20 giây: cập nhật, hai tab, mất mạng, link `#save=`, bản gỡ. Chạy khi sửa `src/sw`, `src/ui/core/appUpdate.ts` hoặc phần build trong `vite.config.ts`. |
| `npm run opening` | Build rồi kiểm mấy giây mở game trên Chrome thật, khoảng 1 phút: CLS, font, bóng đèn, chạm sớm, mất mạng, mạng chậm, ảnh hoặc cảnh lỗi, safe area. Chạy khi sửa `index.html`, `sceneGate.ts` hoặc màn menu. |
| `npm run perf:delivery` | Đo từ lúc bấm **Nhận hàng** tới sáng hôm sau trên Chrome thật, khoảng 1 phút; lỗi khi quá 2,0 giây hoặc có khung trống. `-- --film <thư mục>` giữ các khung đã quay. Chạy khi sửa `index.html`, `src/sw`, `appUpdate.ts` hoặc lượt vào quán. |
| `npm run audio` | Đo âm thanh từ code thật bằng OfflineAudioContext, khoảng 10 giây: tiếng mỗi giây, tỉ lệ lặp, LUFS, true peak; `-- --base <commit>` để so bản cũ. Chạy khi sửa `src/audio`. |
| `npm run models` | Dựng lại mẫu Blender `src/render/scene/models/shop-models.glb`, khoảng 5 giây. Chạy khi sửa `scripts/models`, `CHAIR`, số đo đầu trong `rig.ts` (`HEAD_*`) hoặc `BACK_COUNTER_HEIGHT`. Cần `bpy` ngoài repo: `docs/media.md` mục Mẫu Blender. |
| `npm run dev` | Dev server; `/?preview=actors` xem nhân vật riêng. |
| `node scripts/release.mjs --dry-run` | Xem version kế tiếp, không sửa gì. |

- `layout`, `perf:frames`, `media*` mở **Google Chrome cài sẵn** (hoặc `CHROME_PATH`) qua `scripts/lib/browser.mjs` để WebGL chạy trên GPU; mỗi lượt in dòng `browser: … WebGL: …`. Thiếu Chrome thì rơi về Chromium của Playwright (`npx playwright install chromium`) vẽ bằng CPU và in `!! WebGL chạy bằng CPU`: ảnh và số đo lúc đó không dùng được.
- Các `media:pNN` (p20–p27) và `review:p22` là script chụp ảnh theo từng đợt cũ. Chỉ chạy khi task nhắc đúng tên. Ảnh hiện hành dùng `npm run media`; P29, P30 là kịch bản của `scripts/capture.mjs`.

## Hạng mục verify (chụp ảnh, đo hiệu năng)

- **Chụp ảnh đợt mới: viết kịch bản, không chép script.** Thêm `scripts/scenarios/<id>.mjs` (save nào, chụp gì, bảng nào; mẫu: `p30.mjs`, `p29.mjs`) rồi chạy `npm run media -- --scenario <id>`. Phần dựng preview, nạp save, chờ `cst:world`, chụp, so với bản gốc, vẽ bảng đã có trong `scripts/lib/`; thiếu kiểu shot thì thêm vào `scripts/lib/shots.mjs`, không tạo `capture-pNN.mjs` mới.
- **Đo hiệu năng tuần tự.** `perf:frames`, `measure-startup` và `layout` giữ một lockfile chung cả máy (`scripts/lib/perf-lock.mjs`, mọi worktree dùng chung vì chung GPU; test trỏ lock sang thư mục tạm qua `PERF_LOCK_DIR`); không chạy hai lượt đo (hay một lượt đo cạnh một lượt chụp) cùng lúc, số đo sẽ nhiễu vì giành GPU. Trước khi chạy `media*` (chưa lấy lock) thì xem `$TMPDIR/cst3d-perf.lock` còn ai giữ không.
- **Luôn kiểm renderer là GPU.** Dòng `WebGL:` phải là GPU (vd `ANGLE Metal Renderer: Apple M2`), không phải `SwiftShader`; thấy `!! WebGL chạy bằng CPU` thì sửa môi trường (cài Chrome, `CHROME_PATH`) rồi chạy lại, không ghi số đo đó vào báo cáo.

## Cấu trúc

| Thư mục | Nội dung | Luật |
| --- | --- | --- |
| `src/sim/` | Luật chơi trong `GameState`: `step(state, dt)`, `dispatch(state, cmd)`, sự kiện vào `state.events`. `data/` là bảng số. | Không import DOM, `three`, `Math.random` (dùng RNG trong `state.rngState`). |
| `src/render/` | Three.js: `scene/`, `actors/`, `street/`. | Chỉ đọc state; cú bấm đổi thành `Command`. |
| `src/ui/` | HUD, bảng, màn hình HTML/CSS. | Gửi `Command` qua `dispatch`, không sửa state trực tiếp. |
| `src/i18n/` | Danh mục chuỗi `vi.ts` (nguồn khoá), `en.ts`, `formatMessage` (#134). | Thiếu khoá ở `en` là lỗi `tsc`; sim phát thông báo chỉ qua `src/sim/notify.ts`. |
| `src/audio/`, `src/save/` | Web Audio theo `GameEvent`; save `localStorage` + nâng save cũ. | Đổi schema save thì thêm migration và test trong `tests/save/`. |
| `tests/` | Cùng cấu trúc `src/`, cộng `integration/` (chạy cả ngày chơi) và `scripts/`. `setup/` chia file test thành hai nhóm. | Test chơi nhiều ngày thì mở đầu file bằng dòng `// @long-game`; file đó không dùng `vi.mock`, `import.meta`. |
| `scripts/` | Deploy, release, chụp media, dựng icon, đo hiệu năng. | |
| `docs/` | `architecture.md`, `deploy.md`, `media.md`, `spec/`, `reports/`. | |

Quy ước dữ liệu: `GameState` là JSON thuần; tiền là số nguyên đồng (`25000`); thời gian là phút từ nửa đêm (`420` = 07:00).

### Đọc mục nào khi sửa gì

`docs/architecture.md` dài khoảng 680 dòng. Chỉ đọc mục cần:

| Sửa | Đọc |
| --- | --- |
| Lệnh, sự kiện giữa các lớp | `## Hợp đồng Command và GameEvent` |
| Vòng ngày, tuần, cấp, nâng cấp, nhân viên, kho | `## Vòng ngày` và mục con tương ứng; luật tuần ở `docs/spec/week-7-days.md`, P27 ở `docs/spec/p27-retention.md` |
| Khách, đường đi | `## FSM khách`, `## Điều hướng và va chạm` |
| Khách quen, đồng phục, biểu cảm | `## FSM khách`; luật và số ở `docs/spec/p30-characters.md` |
| Save | `## Save schema` |
| Âm thanh | `## Âm thanh` |
| Chữ thông báo, danh mục chuỗi | `### Chuỗi hiển thị (#134)` |
| Tốc độ mở trang, giật khung | `## Mẹo hiệu năng` |
| Ảnh demo, icon, mẫu Blender | `docs/media.md` |

## Branch, commit, báo cáo

- Branch: `<type>/tNNN-mo-ta-ngan` theo mã task (vd `fix/t471-deploy-script-origin-guard`), hoặc `<type>/pNN-…` cho cả đợt.
- Commit theo **Conventional Commits**, có scope: `fix(hud): …`, `docs(reports): …`, `test(layout): …`. Loại commit quyết định version lúc release (`feat` → minor, `fix`/`perf` → patch, còn lại giữ nguyên), nên chọn đúng loại.
- Báo cáo ghi vào `docs/reports/pNN-<chu-de>.md` (theo đợt) hoặc `docs/reports/<chu-de>.md`, và thêm một hàng vào bảng Báo cáo trong `docs/README.md`.
- Viết hoặc sửa docs theo `docs/writing-style.md` (ASD-STE100 + Google developer docs style). Trước khi commit, chạy `python3 scripts/check-doc-sentences.py <file>`.
- Mở PR vào `main`, không tự merge.

## Điều cấm

- **Không chạy `scripts/deploy-pages.sh`** (`sh`/`bash` đều cấm). Script build, force-push `gh-pages` rồi push `main` + tag: đó là production.
- Không chạy `node scripts/release.mjs` khi không có `--dry-run`. Script này sửa `package.json`, `package-lock.json`, `CHANGELOG.md`, tạo commit và tag.
- Không sửa tay `version` trong `package.json`, không sửa `CHANGELOG.md`, không tạo hay push tag `v*`.
- Không push `main` hay `gh-pages`, không force-push. Chỉ push branch của task.
- Không commit `dist/`, `node_modules/`, `.review-p22/` (đã có trong `.gitignore`).
