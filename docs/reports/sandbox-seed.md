# Chơi tự do và ván có seed (#136)

## Kết quả

- Màn Ván mới có lựa chọn thứ tư **Chơi tự do** và phần **Tuỳ chỉnh** (đóng sẵn).
- Tuỳ chỉnh có ô Seed và ô Vốn đầu. Ô Seed điền sẵn seed ngẫu nhiên. Người chơi sửa và chép được seed.
- Tạm dừng hiện "Seed N · <độ khó>" kèm nút Chép. Ván tự do có thêm nút "+1 tr đ".
- Chơi tự do mở mọi món, nâng cấp, dụng cụ từ ngày 1, kể cả bậc nâng cấp theo cấp quán.
- Chơi tự do không phá sản. Chế độ này không có thưởng tuần, thử thách, thành tích, quà ngày hay Tem.
- Phần Tem trong giá kiểu quán, đào tạo, nâng cấp là 0, nên các thứ đó mua bằng tiền.
- Bảng Việc và Tổng kết tuần của ván tự do ghi rõ những gì bị tắt. Báo cáo ngày, Tổng kết tuần, Tạm dừng ghi "Chơi tự do" hay "Ván tuỳ chỉnh".
- Save: `GameState.mode` và `GameState.custom` là trường tuỳ chọn, `SAVE_VERSION` giữ nguyên. Save cũ nạp là ván thường. Giá trị hỏng bị bỏ hoặc kẹp lại.

## Chưa làm

- **Hệ số khách và kiên nhẫn** trong Tuỳ chỉnh. Hai hệ số này chỉ được đọc trong `src/sim/customers.ts`, file bị khoá cho PR khác (#131, #137). Khi file đó mở, thêm `customerMult`, `patienceMult` vào `CustomGame` và nhân vào `arrivalRate` và kiên nhẫn lúc `spawnCustomer`.
- HUD vẫn hiện chip Tem (luôn 0) và tooltip tiền âm vẫn nói "3 ngày liền là phá sản" trong ván tự do. Cả hai nằm trong `src/ui/hud/hud.ts`, file bị khoá cho #132.

## Kiểm chứng

| Tiêu chí của #136 | Bằng chứng |
| --- | --- |
| Cùng seed, độ khó, `custom` thì state giống hệt sau 7 ngày | `tests/integration/custom-seed.test.ts` |
| Tạm dừng hiện seed, seed chép ra chơi lại đúng ván | `tests/ui/new-game-custom.test.ts`, `custom-seed.test.ts` ("reproduces the run…") |
| Ván tự do: `isUnlocked` đúng ngày 1, không `bankrupt`, không thành tích, không Tem | `tests/sim/sandbox.test.ts` |
| Save cũ nạp là ván thường | `tests/save/sandbox-compat.test.ts` |
| Ván mới qua `npm run layout` ở 390 px khi mở Tuỳ chỉnh | `scripts/check-layout.mjs` cảnh "Ván mới: Tuỳ chỉnh mở" ở 390, 568×320, 768, 1280 px, và "Tạm dừng: Chơi tự do" |
