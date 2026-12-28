# Service Worker (#193)

Trang này ghi số đo trước/sau và kết quả kiểm khi thêm Service Worker. Trang dành cho người sửa phần khởi động hoặc `src/sw`. Cách worker chạy: [architecture.md](../architecture.md#service-worker-193).

## Thời gian mở game

Lệnh: `npm run perf:repeat -- --base origin/main --runs 5` (`24fbfaf` so với bản có worker). Cấu hình phone 390×844: 150 ms RTT, 1,6 Mbps, CPU chậm 4 lần. Chrome 159, WebGL trên Apple M2. Trung vị của 5 lượt, trong ngoặc là thấp nhất–cao nhất, đơn vị ms.

| Lần mở | Bản | Main Menu | Cảnh 3D |
| --- | --- | --- | --- |
| Lần đầu | trước | 769 (761–818) | 3717 (3664–3823) |
| Lần đầu | sau | 780 (777–823) | 3719 (3664–3885) |
| Quay lại sau 10 phút | trước | 429 (414–434) | 1145 (1139–1207) |
| Quay lại sau 10 phút | sau | **166** (159–206) | **678** (674–758) |
| Mất mạng | trước | không mở được | không mở được |
| Mất mạng | sau | 168 (158–176) | 571 (552–1061) |

- Ngưỡng của issue cho lần quay lại là Main Menu ≤ 250 ms và cảnh 3D ≤ 900 ms. Cả hai đạt.
- Ngưỡng cho lần đầu là không chậm hơn 5 %. Main Menu chậm hơn 1,4 %, cảnh 3D chậm hơn 0,1 %. Worker chỉ được đăng ký sau khi cảnh 3D hiện.
- "Mất mạng" là tắt tiến trình server, không dùng chế độ offline của trình duyệt.
- Server đo là `scripts/lib/pages-server.mjs`. Server này trả header như GitHub Pages: `max-age=600`, ETag, gzip.

## Kiểm trên Chrome thật

`npm run sw` build các bản thật và chạy 17 ca:

| Ca | Kết quả cần có |
| --- | --- |
| `first` | Worker cài sau `cst:world`, một cache, không có thông báo. |
| `offline` | Tắt server: trang mở, **Tiếp tục** mở save, chunk `en`, confetti, thẻ chia sẻ đều tải được. |
| `update` | Thông báo hiện giữa ngày, ngày chạy tiếp. **Tải lại** lưu ván, chạy bản mới, còn một cache. |
| `tabs` | Tab A tải lại. Tab B giữ nguyên và vẫn tải được chunk cũ mà server không còn. |
| `menu` | Main Menu báo có bản mới. Đóng mọi tab cũng đủ để sang bản mới. |
| `link` | Link `#save=` mở trên trang do worker trả về. |
| `newer` | Link của bản mới hơn: bản cũ từ chối, tải lại trang ra bản mới, link còn nguyên. |
| `mixed` | `sw.js` mới đi cùng `index.html` cũ: không cài; lần hỏi sau cài đủ. |
| `broken` | Bản trong cache lỗi lúc khởi động: **Thử lại** ra bản trên server; mất mạng thì giữ worker. |
| `noscene` | Bản trong cache lỗi cảnh 3D: vẫn báo có bản mới, **Thử lại** ra bản trên server. |
| `both` | Hai tab cùng sang bản mới: còn một cache khi cả hai còn mở. |
| `damaged` | File hỏng trong cache: **Thử lại** mở được, lần mở sau cũng mở được từ cache. |
| `full` | Thiếu chỗ cho cache thứ hai (#235): thông báo hiện, **Tải lại** lưu ván và mở bản mới từ mạng, tải lại đúng một lần. Cache cũ chỉ mất khi có chỗ cho cache mới. |
| `fullaway` | Như trên, nhưng người chơi đóng game rồi mở lại khi mất mạng: bản cũ mở, **Tiếp tục** mở save. |
| `dropped` | Mất kết nối khi đang tải bản mới, lúc đủ chỗ và lúc thiếu chỗ: không có thông báo, bản cũ chạy tiếp. Lần hỏi sau báo có bản mới. |
| `sandbox` | Game mở trong iframe `sandbox`, nơi không dùng được worker. |
| `kill` | Bản gỡ: 0 registration, 0 cache. Lần mở sau tải từ server và không đăng ký lại. |

CI không chạy `npm run sw`. Máy CI không có GPU, nên lệnh kiểm bản mới của trình duyệt chậm hơn 20 giây và các ca lúc đạt lúc hỏng. Chạy lệnh này ở máy có GPU trước mỗi lần deploy. Test "join the Service Worker to the UI" trong `tests/ui/startup.test.ts` giữ các dòng nối ở `src/main.ts` và `index.html`. CI chạy luật của worker và của trang qua `tests/scripts/service-worker.test.ts` và `tests/ui/app-update.test.ts`.

## Chỗ làm khác issue

- Issue đề nghị tải `index.html` mới ở nền rồi ghi vào cache. Worker không làm vậy, vì trang mới sẽ trỏ tới chunk không có trong cache cũ. Bản mới vào nguyên khối qua `sw.js` mới.
- Issue đề nghị xoá cache cũ khi worker mới nhận quyền. Worker chỉ xoá khi không còn tab nào chạy bản cũ, vì tab đó có thể cần chunk tải sau.

## Giới hạn còn lại

- Lần mở đầu tiên sau mỗi lần deploy vẫn là bản cũ, kèm thông báo.
- Khi bộ nhớ vẫn thiếu chỗ (#235), game mở khi mất mạng là bản cũ. Nếu bản mới đã đổi `SAVE_VERSION`, bản cũ không mở được save của bản mới cho tới khi có mạng. Save không bị xoá. Mỗi lần mở, worker tải lại bản mới để thử ghi cache.
- Ca `full` giới hạn bộ nhớ bằng `Storage.overrideQuotaForOrigin`. Chưa thử trên ổ đĩa đầy thật và trên Safari.
- Icon trong `icons3d/` không có hash trong tên. Tab bản cũ có thể nhận icon của bản mới sau khi tab khác tải lại.
- Sau khi deploy bản gỡ, tab bản cũ đang mở không tải được chunk chưa dùng tới. Trước khi có worker, mỗi lần deploy cũng như vậy.
