# Build, version và deploy lên GitHub Pages

Trang này hướng dẫn build game, tăng version và đưa bản build lên GitHub Pages bằng `scripts/deploy-pages.sh`.
Trang dành cho người bảo trì repo có quyền push `main`.

- [Yêu cầu](#yêu-cầu)
- [Build thử ở máy](#build-thử-ở-máy)
- [Version và phát hành](#version-và-phát-hành)
- [Deploy](#deploy)
- [Gỡ Service Worker](#gỡ-service-worker)
- [Bật Pages bằng tay](#bật-pages-bằng-tay)
- [Lỗi hay gặp](#lỗi-hay-gặp)

## Yêu cầu

- Node.js và npm.
- Remote `origin` trỏ tới repo GitHub, có quyền push.
- [GitHub CLI](https://cli.github.com/) (`gh`) đã đăng nhập (`gh auth login`). Script dùng `gh` để tự bật Pages. Nếu không có `gh`, [bật Pages bằng tay](#bật-pages-bằng-tay).
- Lịch sử git có tag `v*` (ví dụ `v0.1.0`) để tính version. Xem [Tạo tag gốc](#tạo-tag-gốc-lần-đầu).

## Build thử ở máy

1. Cài thư viện: `npm ci`.
2. Build: `npm run build` (kiểm tra kiểu rồi build ra `dist/`).
3. Xem bản build: `npm run preview`, mở `http://localhost:4173`.

- `npm run preview` ở mọi worktree dùng chung `localhost:4173`, nên Service Worker của bản build trước có thể trả bản cũ. Mở bằng cửa sổ ẩn danh, hoặc build bằng `CST_SW=off npm run build`.
- `vite.config.ts` đặt `base: './'`, nên `dist/` chạy được ở mọi đường dẫn con, kể cả `https://<owner>.github.io/<repo>/`.
- Đo tốc độ mở trang: xem [Kiến trúc → Khởi động](architecture.md#khởi-động).
- `dist/index.html` có `<meta http-equiv="Content-Security-Policy">`. Hàm `contentSecurityPolicy()` trong `vite.config.ts` sinh thẻ này lúc build, vì GitHub Pages không gửi header được.
  - CSP cho phép script inline của màn chờ theo hash của đúng bản build.
  - Ngoài file của game, CSP chỉ cho `https://gc.zgo.at` (script thống kê) và endpoint GoatCounter.
  - Nếu thêm dịch vụ ngoài, sửa hàm đó và `tests/scripts/csp.test.ts`.
  - `npm run dev` không có CSP.
- Script thống kê ghim bản `count.vN.js` kèm `integrity` (`GOATCOUNTER_SCRIPT`, `GOATCOUNTER_SRI` trong `src/ui/analytics.ts`). Khi lên bản mới, đổi cả hai trong một PR.

## Version và phát hành

### Version hiện ở đâu

| Nơi | Nội dung |
| --- | --- |
| `package.json` → `"version"` | Nguồn duy nhất của version. |
| `src/version.ts` | `APP_VERSION`, `VERSION_LABEL` (`v0.1.0`); Vite thay `__APP_VERSION__` bằng version trong `package.json` lúc build (`define` trong `vite.config.ts`). |
| Chân Main Menu, cuối màn Cài đặt | Dòng `v0.1.0` / `Phiên bản v0.1.0`. |
| [CHANGELOG.md](../CHANGELOG.md) | Thay đổi của từng version, mới nhất ở trên. |
| Tag git `vX.Y.Z` | Commit của mỗi bản phát hành. |

### Quy tắc tăng

`scripts/release.mjs` đọc các commit từ tag `v*` gần nhất tới `HEAD`, theo [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

| Commit | Mức tăng | Ví dụ từ `1.2.3` | Ví dụ từ `0.1.0` |
| --- | --- | --- | --- |
| `BREAKING CHANGE:` trong thân, hoặc `!` trước `:` | major (minor khi còn `0.x`) | `2.0.0` | `0.2.0` |
| `feat` | minor | `1.3.0` | `0.2.0` |
| `fix`, `perf` | patch | `1.2.4` | `0.1.1` |
| `docs`, `test`, `chore`, `refactor`, `build`, `ci`, merge commit | không tăng | `1.2.3` | `0.1.0` |

- Nhiều commit thì lấy mức cao nhất.
- CHANGELOG nhóm commit: `feat` → **Added**, `fix` → **Fixed**, `perf` và breaking loại khác → **Changed**.

### Script làm gì

`node scripts/release.mjs` (deploy gọi sẵn):

1. Tìm tag `v*` gần nhất. Nếu không có tag, in hướng dẫn tạo tag gốc và không đổi gì.
2. Tính version mới. Nếu bằng version cũ, in `release: none (...)` và dừng.
3. Dừng với lỗi nếu `package.json`, `package-lock.json`, `CHANGELOG.md` hay `src/data/player-notes.json` còn thay đổi chưa commit, hoặc tag mới đã có.
4. Ghi version mới bằng `npm version <x.y.z> --no-git-tag-version` (sửa `package.json` và `package-lock.json`).
5. Thêm mục `## [x.y.z] - YYYY-MM-DD` lên đầu `CHANGELOG.md`.
6. Đổi `"next"` trong `src/data/player-notes.json` thành version mới.
7. Commit đúng 4 file đó với message `chore(release): vX.Y.Z` và tạo tag có chú thích `vX.Y.Z`.

Xem trước version kế tiếp và ghi chú cho người chơi, không sửa gì:

```sh
node scripts/release.mjs --dry-run
```

### Ghi chú cho người chơi

Khi có bản mới, thẻ "Có hàng mới về" ở cuối ngày hiện tối đa 3 dòng từ `src/data/player-notes.json` ([cách chạy](architecture.md#ghi-chú-cho-người-chơi-265)). `CHANGELOG.md` lấy từ commit nên không dùng cho người chơi.

Khi PR đổi một điều người chơi nhìn thấy được:

1. Thêm một dòng vào `vi` và một dòng vào `en` của mục `"version": "next"`. Nếu chưa có mục đó, thêm vào đầu file.
2. Giữ mỗi dòng tối đa 45 ký tự.
3. Viết điều người chơi thấy, không viết dòng commit. Ví dụ: "Kho báo sẵn số tiền còn thiếu".
4. Chạy `npx vitest run tests/data`.

Nếu PR không đổi gì người chơi thấy, không thêm dòng nào.

### Tạo tag gốc lần đầu

Script cần một tag `v*` làm mốc. Nếu repo chưa có tag, tạo một lần:

1. Chạy `git log --oneline` và chọn commit của bản `0.1.0` đang chạy trên Pages. Ví dụ: commit `main` lúc deploy gần nhất.
2. Tạo tag: `git tag -a v0.1.0 <commit> -m v0.1.0`.
3. Đẩy tag: `git push origin v0.1.0`.
4. Kiểm tra: `node scripts/release.mjs --dry-run` in version kế tiếp hoặc `release: none`.

## Deploy

**Cảnh báo:** chỉ chạy script này khi muốn phát hành lên production. Script force-push `gh-pages`, rồi push `main` và tag `vX.Y.Z`.

```sh
sh scripts/deploy-pages.sh
```

Script làm lần lượt:

1. Chạy `git fetch origin`. Nếu một điều sau sai, dừng trước khi build hay tạo commit và in cách xử lý (xem [Lỗi hay gặp](#lỗi-hay-gặp)):
   - Đang ở nhánh `main`.
   - Không có file đã track nào chưa commit. File chưa track không tính.
   - `HEAD` trùng `origin/main`.
2. Chạy `npm ci` và in `Running npm ci: <lý do>.` khi gặp một trường hợp sau:
   - Chưa có `node_modules/`.
   - Thiếu `node_modules/.bin/tsc` hoặc `node_modules/.bin/vite`.
   - `node_modules/.package-lock.json` không có hoặc khác `package-lock.json` (so bằng `cmp`).
3. Chạy `npm run check` (kiểu, toàn bộ `vitest`, build). Nếu chưa đặt `VITEST_MAX_WORKERS`, script đặt `2` để test ổn định khi máy bận. Nếu lỗi, dừng với `npm run check failed`, chưa tạo commit hay tag phát hành.
4. Chạy `node scripts/release.mjs`. Nếu có `feat`/`fix`/`perf`/breaking kể từ tag trước, script tăng version, commit và tag (xem [Script làm gì](#script-làm-gì)). Sau đó chạy `npm run build`. Bản build mang version mới.
5. Chép `dist/` vào thư mục tạm, thêm `.nojekyll`, tạo commit `deploy: build from <sha>` và force-push lên nhánh `gh-pages` của `origin`.
6. Gọi `gh api repos/<owner>/<repo>/pages`. Nếu Pages chưa bật, bật với nguồn `gh-pages`, thư mục `/`.
7. In địa chỉ trang: `Site: https://<owner>.github.io/<repo>/`.
8. Nếu vừa phát hành, chạy `git push origin main vX.Y.Z` (push thường, không force). Nếu push lỗi, in cảnh báo đỏ `WARNING: pushing the release commit and tag vX.Y.Z failed.` kèm lệnh chạy lại, rồi thoát mã 1.

Sau khi deploy:

- Nếu push ở bước 8 lỗi, chạy lại lệnh `git push` trong cảnh báo trước khi merge PR mới.
- Script chạy lại được nhiều lần. Mỗi lần thay toàn bộ `gh-pages` và không tăng version khi không có commit mới.
- Để test các nhánh dừng và bước push, chạy `npx vitest run tests/scripts/deploy-pages.test.ts`. Test dùng repo git tạm và `npm`/`gh` giả.

### Service Worker sau khi deploy

- Người chơi đã từng mở game thấy bản cũ ở lần mở kế tiếp, kèm dòng "Có hàng mới về". Bấm **Nhận hàng** để sang bản mới.
- Để xem đúng bản trên server, dùng `curl` hoặc cửa sổ ẩn danh. `curl` không qua worker.
- Rollback cũng là một bản mới với worker: người chơi nhận bản cũ hơn theo cùng cách. Nếu rollback về bản trước #193, bản đó không có `sw.js`. Khi đó, [deploy bản gỡ](#gỡ-service-worker) trước.

### Rollback và đổi bố cục save

Rollback là deploy lại một bản cũ hơn. Nếu bố cục `localStorage` không đổi, bản cũ vẫn mở được save của người chơi. Mốc #120 đổi bố cục: mỗi dòng chơi có một key Tự lưu riêng.

- Bản trước #120 chỉ đọc `cst3d:save:auto` và Ô 1–3. Sau rollback về bản đó, các key `cst3d:save:line:<id>` không hiện trong Tải game hay Tiếp tục. Dữ liệu vẫn nằm trong trình duyệt, không bị xoá. Khi deploy lại bản có #120, các key đó hiện lại.
- Lần đầu mở trang với bản có #120, `migrateLayout` chép `auto` và các ô `rescue` sang key `line:`, rồi xoá bản gốc.
  - Sau rollback, người chơi mở lại game thấy Tự lưu trống và Ô có bản cứu đã trống.
  - Ván chơi tiếp trên bản cũ ghi lại `auto` như trước.
- Tab bản cũ còn mở sau khi deploy bản có #120 vẫn chạy luật cũ tới khi đóng tab. Tab đó ghi `auto` và có thể chép bản cứu vào Ô 1–3. Lần mở trang sau, bản mới migrate các key đó sang `line:`. Không key nào bị ghi đè.

Chỉ rollback qua mốc #120 khi bản mới hỏng nặng. Khi đó, báo người chơi rằng các bản Tự lưu hiện lại khi bản mới quay về.

## Gỡ Service Worker

Service Worker giữ bản build trên máy người chơi ([cách chạy](architecture.md#service-worker-193)). Nếu một bản worker hỏng đã lên production, deploy bản gỡ. Bản gỡ là một `sw.js` tự xoá cache của game và tự huỷ đăng ký. Save trong `localStorage` không đổi.

1. Trong `vite.config.ts`, đổi `SERVICE_WORKER` từ `'on'` sang `'off'`.
2. Chạy `npm run check`. Kiểm dòng `check-dist: sw.js is the KILL SWITCH`.
3. Mở PR, merge vào `main`, rồi [deploy](#deploy).
4. Chạy `curl -s https://<owner>.github.io/<repo>/sw.js`. Kiểm kết quả có `registration.unregister()`.

Sau khi deploy:

- Lần mở trang đầu tiên vẫn hiện bản trong cache. Trong lần mở đó, trình duyệt tải `sw.js` mới, rồi worker và cache bị xoá.
- Trên máy vẽ 3D rất chậm, bản gỡ có thể tới sau khoảng một phút hoặc ở lần mở sau.
- Khi bản gỡ đã chạy xong, lần mở sau tải mọi file từ server và không đăng ký worker.
- Tab đang mở không bị tải lại. Tab đó hiện "Có hàng mới về" ở Main Menu, Tạm dừng, Cài đặt và cuối ngày.
- Nếu worker cũ vừa được cài ngay trước lúc deploy, Chrome có lúc giữ bản gỡ ở trạng thái chờ. Bấm **Nhận hàng**, hoặc đóng mọi tab của game rồi mở lại.

> **Chú ý:** giữ `'off'` tới khi bản worker đã sửa sẵn sàng. Không xoá `sw.js` khỏi bản build. Khi `sw.js` trả 404, trình duyệt có thể giữ worker cũ.

Để bật lại, đổi `SERVICE_WORKER` về `'on'` rồi deploy.

Thử bản gỡ ở máy, không sửa file: `CST_SW=off npm run build`. Ca `kill` của `npm run sw` cài worker thật, đổi sang bản gỡ, rồi kiểm registration và cache đều hết.

## Bật Pages bằng tay

Khi máy không có `gh`:

1. Vào repo trên GitHub → **Settings** → **Pages**.
2. **Build and deployment** → Source: **Deploy from a branch**.
3. Branch `gh-pages`, thư mục `/ (root)` → **Save**.

## Lỗi hay gặp

| Triệu chứng | Cách xử lý |
| --- | --- |
| `deploy only runs on main (current: <nhánh>)` | `git switch main && git pull --ff-only`, rồi chạy lại. |
| `the working tree has uncommitted changes` | Commit qua PR hoặc bỏ thay đổi trong các file được liệt kê, rồi chạy lại. |
| `local main is N commit(s) behind origin/main` | `git pull --ff-only`, rồi chạy lại. |
| `local main has N commit(s) that origin/main does not, ending at release vX.Y.Z` | Bản phát hành trước chưa được push: `git push origin main vX.Y.Z`. |
| `local main has N commit(s) that origin/main does not` | Push các commit đó (`git push origin main`) hoặc chuyển sang nhánh riêng và mở PR. |
| `local main and origin/main have split` | Xem `git log --oneline --left-right main...origin/main`; giữ commit cần bằng nhánh backup, rồi `git reset --hard origin/main`. |
| `WARNING: pushing the release commit and tag vX.Y.Z failed.` | Trang đã deploy nhưng `origin/main` chưa có commit phát hành; sửa quyền hoặc mạng rồi chạy `git push origin main vX.Y.Z` trước khi merge PR. |
| `release: none (no v* tag yet)` | Chưa có tag mốc; làm theo [Tạo tag gốc lần đầu](#tạo-tag-gốc-lần-đầu). Deploy vẫn chạy với version cũ. |
| `release: commit or discard changes first` | Commit hoặc bỏ thay đổi trong `package.json`, `package-lock.json`, `CHANGELOG.md`, rồi chạy lại. |
| `release: tag vX.Y.Z already exists` | Tag trùng với version mới; kiểm tra `git tag --list 'v*'` và `"version"` trong `package.json`. |
| `sh: tsc: command not found` (exit 127) khi `npm run build` | `node_modules/` cài dở; chạy `npm ci` rồi build lại. |
| `npm run build` báo lỗi kiểu | Sửa lỗi TypeScript; chạy `npm run check` để xem cả test. |
| `npm run check failed (types, tests or build)` | Có test, lỗi kiểu hoặc build hỏng trên `main`; chưa có commit hay tag phát hành nào. Sửa qua PR rồi deploy lại. |
| Push bị từ chối | Kiểm tra quyền push và `git remote get-url origin`. |
| `gh api` trả 404 hoặc 403 khi bật Pages | Chạy `gh auth status`; tài khoản cần quyền admin trên repo. |
| Trang trắng sau deploy | Đợi 1–2 phút cho Pages build xong. Sau đó tải lại trang, không dùng cache. |
| Máy mình vẫn thấy bản cũ sau deploy | Bấm **Nhận hàng** ở dòng "Có hàng mới về", hoặc đóng mọi tab của game rồi mở lại. |
| `check-dist: … sw.js does not precache <file>` | File có trong `dist/` nhưng không có trong danh sách của worker. Build lại; nếu vẫn lỗi, xem `scripts/lib/service-worker.mjs`. |
