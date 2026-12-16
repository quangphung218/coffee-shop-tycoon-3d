/**
 * Vietnamese strings of the sim names area (#134): the sim sends ids and keys
 * here instead of writing Vietnamese text (src/sim/messageNames.ts).
 * `data.role.*` and `data.review.*` are table texts read by id; the rest are
 * messages and labels the sim builds.
 */
export const viSimNames = {
  // notify messages split by the kind of id they carry
  'buy.noMoneyIngredient': 'Không đủ tiền mua {ingredient}',
  'buy.noMoneyStyle': 'Không đủ tiền mua {style}',
  'unlock.upgradeNotAtLevel': '{upgrade} chưa mở khoá ở cấp quán này',

  // skip.ts
  'skip.notOpen': 'Chỉ tua được khi quán đang mở cửa',
  'skip.missingRoles': 'Thiếu {roles}: cần người cho mọi vai mới tua được',
  'skip.playerBusy': 'Bạn còn việc trong hàng: làm xong rồi hãy tua',
  'skip.dayOneSelfServe': 'Ngày 1 tự phục vụ; tua được khi đã có nhân viên',
  'skip.oneBarista': 'Chỉ có 1 Pha chế: khi tua, khách chờ đồ uống lâu. Thuê Pha chế thứ hai ở Nhân viên',

  // inventory.ts
  'buy.badQty': 'Số lượng không hợp lệ',
  'menu.itemOff': 'Món đang tắt trong menu hôm nay',
  'menu.missingIngredients': 'Thiếu {ingredients}',

  // spend lines (the 'spend' event)
  'spend.upgradeLevel': '{upgrade} lên cấp {level}',
  'spend.train': 'Đào tạo {person} lên cấp {level}',

  // state.ts
  'shop.defaultName': 'Quán của tôi',

  // custom.ts
  'custom.sandboxRules': 'Chơi tự do: không có mục tiêu tuần, cúp, thử thách, thành tích, Tem hay quà hằng ngày. Món, nâng cấp, dụng cụ mở hết; nợ không làm phá sản.',
  'custom.moneyThousand': '{n} nghìn đ',
  'custom.moneyMillion': '{n} tr đ',
  'custom.startMoney': 'Vốn {money}',
  'custom.customers': 'Khách {mult}',
  'custom.patience': 'Kiên nhẫn {mult}',

  // staff.ts: role names
  'data.role.barista': 'Pha chế',
  'data.role.server': 'Phục vụ',
  'data.role.cleaner': 'Dọn dẹp',
  'data.role.marketer': 'Tiếp thị',
  'data.role.none': 'Chưa phân vai',

  // reviews.ts: review sentences, `data.review.<list>.<reason>.<index>` (list: general or a persona id)
  'data.review.general.fast_service.0': 'Phục vụ nhanh, vừa gọi đã có nước.',
  'data.review.general.fast_service.1': 'Nhân viên nhanh nhẹn, không phải chờ lâu.',
  'data.review.general.tasty.0': 'Đồ uống ngon, đậm vị, sẽ quay lại!',
  'data.review.general.tasty.1': 'Cà phê thơm, uống rất đã.',
  'data.review.general.nice_decor.0': 'Quán đẹp, ngồi rất thích.',
  'data.review.general.nice_decor.1': 'Không gian xinh xắn, chụp ảnh đẹp.',
  'data.review.general.long_wait.0': 'Đợi lâu quá, mãi không thấy đồ uống.',
  'data.review.general.long_wait.1': 'Chờ dài cổ mà vẫn chưa được phục vụ.',
  'data.review.general.out_of_stock.0': 'Món mình gọi lại hết, thất vọng.',
  'data.review.general.out_of_stock.1': 'Quán hết món, phải đi chỗ khác.',
  'data.review.general.dirty_table.0': 'Bàn bẩn không ai dọn, phải mang đi.',
  'data.review.general.dirty_table.1': 'Bàn còn ly bẩn, chẳng có chỗ ngồi.',
  'data.review.office.fast_service.0': 'Nhanh gọn, kịp giờ vào làm.',
  'data.review.office.fast_service.1': 'Pha nhanh, mua mang đi rất tiện.',
  'data.review.office.long_wait.0': 'Chờ lâu quá, suýt trễ giờ làm.',
  'data.review.office.long_wait.1': 'Đợi mãi mới có nước, sốt ruột ghê.',
  'data.review.student.tasty.0': 'Trà sữa ngon mà giá hợp túi sinh viên.',
  'data.review.student.tasty.1': 'Đồ uống ổn áp, ngồi học cả buổi được.',
  'data.review.student.nice_decor.0': 'Quán xinh, có chỗ ngồi học bài lâu.',
  'data.review.student.nice_decor.1': 'Không gian thoải mái, ngồi mãi không chán.',
  'data.review.regular.tasty.0': 'Vẫn đậm vị như mọi khi, quán ruột của mình.',
  'data.review.regular.tasty.1': 'Ngon quen thuộc, ngày nào cũng ghé.',
  'data.review.regular.fast_service.0': 'Nhân viên nhớ mặt, phục vụ chu đáo.',
  'data.review.regular.fast_service.1': 'Quen rồi nên lúc nào cũng nhanh.',
  'data.review.connoisseur.tasty.0': 'Hạt pha chuẩn, hậu vị sạch, rất đáng.',
  'data.review.connoisseur.tasty.1': 'Chiết xuất đều tay, cà phê có chiều sâu.',
  'data.review.connoisseur.long_wait.0': 'Chờ lâu mà ly chưa tới chuẩn, tiếc.',
  'data.review.connoisseur.long_wait.1': 'Đợi lâu, cà phê nguội mất cả hương.',
  'data.review.family.tasty.0': 'Cả nhà gọi nước lẫn bánh, ai cũng thích.',
  'data.review.family.tasty.1': 'Đồ uống và bánh đều ngon, hợp đi cùng gia đình.',
  'data.review.family.nice_decor.0': 'Quán rộng rãi, cho trẻ con ngồi thoải mái.',
  'data.review.family.nice_decor.1': 'Không gian ấm cúng, cả nhà ngồi vui.',
  // An old review whose stored text matches no sentence above and has no reason: by its stars.
  'data.review.neutral.good': 'Một lần ghé quán dễ chịu.',
  'data.review.neutral.mixed': 'Quán tạm ổn.',
  'data.review.neutral.bad': 'Lần ghé quán chưa vui.',
} as const;
