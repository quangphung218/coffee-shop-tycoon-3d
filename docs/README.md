# Tài liệu

Trang này liệt kê tài liệu của repo và nội dung của từng trang.
Đọc trang này khi cần tìm luật chơi, kiến trúc, cách deploy hoặc báo cáo kiểm chứng.

## Hướng dẫn và đặc tả

| Trang | Nội dung |
| --- | --- |
| [writing-style.md](writing-style.md) | Văn phong viết docs: luật câu, trang, cảnh báo theo ASD-STE100 và Google developer documentation style; lệnh kiểm câu dài. |
| [architecture.md](architecture.md) | Ba lớp sim/render/ui, lệnh và sự kiện, vòng ngày, tuần cuốn chiếu trong code, thống kê ngày và tuần, FSM khách, định dạng save v3 và số liệu chơi, thành phần tải và warm-up lúc khởi động, mẹo hiệu năng. |
| [deploy.md](deploy.md) | Build, tự tăng version theo Conventional Commits và deploy lên GitHub Pages. |
| [spec/week-7-days.md](spec/week-7-days.md) | Luật tuần: lịch mở khoá tuần 1, mở rộng quán ngày 7, sự kiện và thời tiết, mục tiêu tuần N, chấm điểm và cúp, sang tuần mới, cấp quán 7–10, nâng save cũ. |
| [spec/p27-retention.md](spec/p27-retention.md) | Nhân viên có đặc điểm và lên cấp, quà ngày và Tem, thành tựu, đơn đặc biệt, khách VIP, nội thất mới, mở rộng quán 4 cấp: luật và bảng con số. |
| [spec/p31-equipment.md](spec/p31-equipment.md) | Tháp cold brew, Lò nướng và hai món mở ở cấp quán 7–8: giá, hiệu ứng, điều kiện cần dụng cụ, nhãn "Cần …" ở Menu, chỗ đặt trên quầy sau, save cũ. |
| [media.md](media.md) | Tạo lại ảnh chụp, GIF và mp4 demo trong `docs/media/`, các bảng ảnh trước/sau, review tuần 7 ngày (`review:p22`), và atlas icon 3D trong `public/icons3d/`. |

## Báo cáo

Mỗi báo cáo ghi kết quả kiểm chứng của một đợt hoặc một việc.
Báo cáo mới thêm một hàng vào bảng dưới đây.

| Báo cáo | Nội dung |
| --- | --- |
| [reports/test-speed.md](reports/test-speed.md) | Test nhanh hơn: tách ván dài, gộp code mô phỏng, dùng chung module, `npm run test:changed`; số đo CI trước/sau và kết quả đột biến. |
| [reports/p31-desktop-opening.md](reports/p31-desktop-opening.md) | #263 #264 #265, sửa lỗi desktop: màn mở đầu khổ ngang, nhà lân cận, chuột, chữ trên màn từ 1920 px. Thời gian mở game và khung hình so với `60441fa`. |
| [reports/blender-hair-machine.md](reports/blender-hair-machine.md) | #266 phần 2 và 3, bốn kiểu tóc và máy pha espresso làm bằng Blender: dung lượng, tam giác, thời gian mở game và khung hình so với v0.63.0 và main. |
| [reports/blender-chair.md](reports/blender-chair.md) | #266 phần 1, ghế làm bằng Blender: dung lượng, tam giác, thời gian mở game và khung hình so với `06391c8`, phần còn lại cho máy pha và tóc. |
| [reports/street-stories.md](reports/street-stories.md) | #268, chuyện của phố và cách bán của tuần (đang bật): tiêu chí, số màn thứ Hai so với chơi thật, kết quả ở ba mức khó, bốn mẹo hạ mục tiêu, tỉ lệ khách gặp món hết hàng, chỗ khác với issue. |
| [reports/campaign-stock.md](reports/campaign-stock.md) | Gợi ý nhập tính cả khách của chiến dịch bật sáng nay: cách tính, ca ít tiền, lãi mỗi chiến dịch và số cốc tuần 1 trước/sau (24 seed), lý do giữ mục tiêu tuần 1. |
| [reports/steady-30.md](reports/steady-30.md) | Người chơi đều tay (bấm mỗi 30 phút game, thuê theo gợi ý): gợi ý Pha chế thứ hai, tốc độ thấp nhất của ứng viên ở Dễ, mục tiêu tuần 1 Dễ, giá Người nổi tiếng. Số đo trước/sau và phần chưa đạt. |
| [reports/week1-balance.md](reports/week1-balance.md) | Cân tuần 1: chiến dịch không cộng dồn, các Pha chế dùng chung máy, mục tiêu tuần 1 mới. Số đo trước/sau ở cả hai thứ tự nhập và thuê. |
| [reports/day-events.md](reports/day-events.md) | #133, 6 sự kiện ngày mới từ tuần 3 (3 tự động, 3 có Nhận/Bỏ qua), luật rút lịch tuần mới, tần suất sự kiện và số `sim:long` trước/sau (mọi band giữ nguyên). |
| [reports/day-events-choice.md](reports/day-events-choice.md) | Follow-up #150: 3 sự kiện chọn lời hay lỗ theo tình trạng quán (48–52% ngày), dòng báo cáo ghi lợi nhuận chênh ước tính, câu hỏi chưa trả lời thành việc; probe `probe:events` trước/sau. |
| [reports/sandbox-seed.md](reports/sandbox-seed.md) | #136, Chơi tự do (mở hết, không phá sản, không thưởng, Tem, thành tích, thử thách) và Tuỳ chỉnh có seed và vốn đầu: tiêu chí và test tương ứng, phần chưa làm (hệ số khách và kiên nhẫn vì `customers.ts` đang khoá, HUD vì `hud.ts` đang khoá). |
| [reports/e18-regulars-book.md](reports/e18-regulars-book.md) | E-18, Sổ khách quen: bảng mốc 10/40/100 lượt và Tem 1/2/3, mô phỏng seed 1 và 42, p22/p23 không đổi, save cũ không migration, UI 390 px, kết quả check, phần chưa kiểm chứng, kịch bản media e17. |
| [reports/e22-regulars-spread-and-ux.md](reports/e22-regulars-spread-and-ux.md) | E-22, mốc khách quen 8 × 4 trải đều (mốc 4 ở 235–270 lượt, Tem 1/2/3/3), bảng mốc mỗi tuần trước/sau, p22/p23 không đổi, mục UX, kết quả test, layout chưa kiểm chứng trên máy thật. |
| [reports/po-0471-training-lever.md](reports/po-0471-training-lever.md) | PO v0.47.1 việc 1: đào tạo nhân mục tiêu tuần 1% mỗi cấp thay cho cộng một hàng `SIZE_GOAL`, bot mới `b2_spend_train` và chặn hai chiều tuần 9–40 cho các bot đào tạo (bảng trước/sau). |
| [reports/po-0471-hints-floor.md](reports/po-0471-hints-floor.md) | PO v0.47.1 việc 2, 3 và UX-511: gợi ý thuê người khi quán dưới 2 nhân viên rơi dưới 2 cúp, sàn không-decor từ tuần 9 với tỉ lệ 1,45 (bảng chấm lại), một tên "trừ dần tiền nâng cấp" và một số lợi nhuận tuần. |
| [reports/service-worker.md](reports/service-worker.md) | #193, Service Worker: thời gian mở lần đầu, quay lại sau 10 phút và mất mạng trước/sau, 23 ca kiểm trên Chrome thật, chỗ làm khác issue và giới hạn còn lại. |
| [reports/text-faults.md](reports/text-faults.md) | #233 #236 #237 #243, chữ bị cắt giữa từ, lòi khỏi ô, đè lên nhau: phép đo 3 luật trong `npm run layout`, số màn lỗi trên `main`, cách sửa từng chỗ bằng `@container` theo `em`. |
| [reports/layout-speed.md](reports/layout-speed.md) | Bộ đo layout trên CI từ 30–47 phút còn khoảng 5 phút mỗi job: không vẽ cảnh 3D, 6 phần cùng lúc, bề rộng chữ như CI trên Mac, `--changed`; so với bộ cũ và 11 lỗi cấy lại. |
| [reports/layout-saves.md](reports/layout-saves.md) | `npm run layout` nạp save ngày 1 do sim chơi (tick cuối trước báo cáo) thay vì chờ một ngày 4x mỗi khổ: thời gian trước/sau, 98 kiểm tra giữ nguyên, cùng FAIL khi cố làm hỏng CSS báo cáo. |
| [reports/verify-infra-capture-gpu.md](reports/verify-infra-capture-gpu.md) | Hạ tầng verify: mọi script chụp/kiểm mở Chrome trên GPU thay vì headless shell SwiftShader (`media:p30` 348 s → dưới 1 phút, CPU 1486 s → dưới 60 s), lockfile cho `perf:frames`/`measure-startup`, chụp theo kịch bản `scripts/capture.mjs` với P29/P30 đã chuyển và so ảnh. |
| [reports/phone-play.md](reports/phone-play.md) | #162 #160 #165, điện thoại cầm dọc: thanh trạng thái 52 px, rail 5 tab với sheet Thêm, thông báo một dòng, số khách bỏ đi trong serve hint. Số đo phần `rail`, ảnh trước/sau ở 390×664 và 1280×800. |
| [reports/landscape-layout.md](reports/landscape-layout.md) | #106 #107 #109 #114, màn ngang và dải 641–1023 px: HUD không chồng ở 320–1440 px, dock một hàng ở 568×320 (dải cảnh 56 → 156 px), thân báo cáo ngang 57 → 186 px, tab Biển hiệu dư ≥ 2 px; phần `landscape` mới của `npm run layout`, lý do chưa chạy layout trên CI. |
| [reports/hud-390-overlap.md](reports/hud-390-overlap.md) | HUD 390 px, cụm Tiến độ đè Điều khiển lúc chuẩn bị với số liệu cuối game; ba phương án sửa có ảnh mô phỏng và số đo; kết quả sửa theo phương án A (tiền gọn ở ≤ 480 px) với ảnh trước/sau. |
| [reports/hud-top-row.md](reports/hud-top-row.md) | HUD trên, nguyên nhân cụm Điều khiển rớt hàng ở ngày sự kiện cuối game, cách giữ ba cụm một hàng, ảnh trước/sau ở 1440 và 1100 px. |
| [reports/loading-experience.md](reports/loading-experience.md) | Màn tải có tiến độ thật: file nặng nhất khi mở game, thời gian tới Main Menu và cảnh 3D trước/sau so với `d35f4d9`. |
| [reports/startup-under-1s-plan.md](reports/startup-under-1s-plan.md) | Main Menu trên di động ở 390×844: dòng thời gian tải, chunk chính chứa gì, kế hoạch đưa xuống dưới 1 s. |
| [reports/p31-equipment.md](reports/p31-equipment.md) | P31, kiểm chứng Tháp cold brew, Lò nướng và hai món mở theo cấp 7–8: check, khởi động và khung hình so với `fe1fe8e`, layout, save v0–v3, ảnh trước/sau có khoanh, đối chiếu số P30. |
| [reports/p30-characters.md](reports/p30-characters.md) | P30, kiểm chứng biểu cảm khách, khách quen có tên, đồng phục mở theo cấp quán: check, khởi động và khung hình so với `9f662fd`, layout, save v0–v3, ảnh trước/sau có khoanh. |
| [reports/p29-juice-lighting.md](reports/p29-juice-lighting.md) | P29, kiểm chứng ánh sáng theo giờ, đèn quán, mưa, đồng xu và rung thẻ Lên cấp: check, khởi động và khung hình so với `774be34`, CSS chính, save v0–v3, ảnh trước/sau có khoanh. |
| [reports/p27-retention.md](reports/p27-retention.md) | P27, kiểm chứng nhân viên lên cấp, quà ngày và Tem, đơn đặc biệt, khách VIP, quán mở rộng 4 cấp: check, khởi động và khung hình so với `d58350b`, layout 92 mục, ảnh có khoanh. |
| [reports/p27-merge-state.md](reports/p27-merge-state.md) | P27, từng nhánh hạng mục, tích hợp và verify so với `origin/main` bằng ancestry và patch-id; nhánh lượt cũ chưa merge và bản thay thế đã có trong main. |
| [reports/p26-startup.md](reports/p26-startup.md) | P26, Main Menu dưới 1 s ở 390×844: thời gian tới Main Menu và cảnh 3D so với `57d7559`, chunk gzip trước/sau, kết quả kiểm các ngưỡng. |
| [reports/p25-progression.md](reports/p25-progression.md) | P25, Menu gọn, thẻ lên cấp, hình và icon theo bậc nâng cấp, hiệu ứng mua, chấm "Mới"; ý đã làm và để sau; ảnh trước/sau P24→P25 ở 390 và 1280 px; kết quả kiểm layout, khởi động, khung hình lúc có hiệu ứng. |
| [reports/p24-ui.md](reports/p24-ui.md) | P24, nguyên nhân gốc và cách sửa lỗi gợi ý nhập bỏ sót Cam, Bột bánh, Bơ; thang cỡ chữ, nút, viền, bóng chung và các chỗ đã thiết kế lại; ảnh trước/sau P23→P24 ở 390 và 1280 px; kết quả kiểm layout, khởi động, khung hình. |
| [reports/p23-ui.md](reports/p23-ui.md) | P23, ảnh trước/sau P22→P23 có khoanh ở 390 và 1280 px: HUD 3 cụm, Daily Report gọn có Δ so hôm qua và so tuần, tổng kết tuần 1 và 2, danh sách thành phần lúc tải. |
| [reports/p23-loading-frames.md](reports/p23-loading-frames.md) | P23, cách đo frame time và long task 5 s đầu sau khi cảnh 3D hiện, mỗi bước warm-up trong `world.prepare()` ứng với nguồn giật nào. |
| [reports/p23-long-economy.md](reports/p23-long-economy.md) | P23, mô phỏng 4 tuần ở 3 độ khó × 3 chiến lược × 3 seed: doanh thu, lãi, tiền, cấp, nâng cấp còn lại, cúp; lý do chọn mục tiêu tuần, thưởng cúp và cấp 7–10. |
| [reports/p22-review.md](reports/p22-review.md) | P22, review tuần 7 ngày ở 390 và 1440 px: mọi vấn đề có bằng chứng và điểm tác động × công sức, phần đã sửa với ảnh trước/sau so với v0.4.0, khởi động và FPS, phần để đợt sau. |
| [reports/p22-economy.md](reports/p22-economy.md) | P22, mô phỏng tuần 7 ngày ở 3 độ khó × 5 chiến lược × 6 seed: doanh thu, lãi, tiền thấp nhất, cúp, và danh sách vấn đề cân bằng có số liệu. |
| [reports/p21-week.md](reports/p21-week.md) | P21, tuần 7 ngày: lịch mở khoá, log mô phỏng 7 ngày cùng seed và tác động từng biến số, ảnh trước/sau v0.2.0→P21 có khoanh, mẫu JSON số liệu chơi, kết quả kiểm tra. |
| [reports/p20-gameplay-visual.md](reports/p20-gameplay-visual.md) | P20, chấm 3D hiện trạng → cải tiến, cấp quán/nhiệm vụ/chỉ số và Cài đặt, ảnh trước/sau P19→P20 có khoanh, số đo khởi động. |
| [reports/p18-collision-shop-icons.md](reports/p18-collision-shop-icons.md) | P18, các ca đi xuyên đã sửa với sơ đồ đường đi trước/sau, ảnh quán trước/sau, ảnh mặt tiền ngày/tối khoanh chỗ phát sáng, kích thước atlas icon. |
| [reports/p19-polish.md](reports/p19-polish.md) | P19, sáu mục chỉnh sau bản P18 (lề, Kho theo nhu cầu, khung tổng cố định, người đi và bố cục bàn, thanh cuộn, xoay camera) với ảnh trước/sau có khoanh. |
| [reports/p19-layout-check.md](reports/p19-layout-check.md) | P19, tràn ngang ở 8 màn × 3 khổ, CLS bảng Kho khi đổi số gói, thời gian tới Main Menu so với `origin/main`. |
| [reports/p18-icons-sample.png](reports/p18-icons-sample.png) | SVG cũ và icon 3D mẫu cạnh nhau ở 16/24/48 px. |
