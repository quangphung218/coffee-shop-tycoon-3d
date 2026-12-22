/**
 * The Vietnamese string catalogue (#134): the source of truth for the keys.
 * `en.ts` must have the same keys (a type error otherwise).
 *
 * Placeholders, filled by formatMessage (src/i18n/format.ts):
 * - `{name}`: a string as is, a number in the locale without grouping ("0,3").
 * - `{name:money}`: đồng as formatMoney writes them ("25.000đ").
 * - `{name:clock}`: game minutes as formatClock writes them ("11:42").
 * - `{name, plural, one {…} other {…}}`: by Intl.PluralRules; `#` is the number.
 *
 * Names from the data tables (menu items, upgrades, staff…) are still passed
 * as Vietnamese strings; they move into the catalogue in a later step.
 */
export const viSim = {
  // clock.ts
  'shop.opened': 'Quán đã mở cửa!',
  'day.ended': 'Kết thúc ngày {day}',
  'shop.expanded': 'Quán mở rộng!',

  // policies.ts, menuPrice.ts
  'policy.prepOnly': 'Chỉ đổi mức giá/lương lúc chuẩn bị',
  'policy.groupBooked': 'Khách đoàn đã trả trước {item}, mai mới đổi được Mức giá',
  'policy.highPriceEnded': 'Giá cao đã hết sau {days} ngày, quán về giá thường',
  'policy.highWageEnded': 'Lương cao đã hết sau {days} ngày, quán về lương thường',
  'price.prepOnly': 'Chỉ đổi giá món lúc chuẩn bị',
  'price.groupBooked': 'Khách đoàn đã trả trước {item}, mai mới đổi được giá món này',
  'price.offBand': 'Giá {item} đặt từ {min:money} đến {max:money}, mỗi bước {step:money}',

  // shared refusals
  'buy.noMoney': 'Không đủ tiền mua {upgrade}',
  'tickets.short': 'Thiếu {n} Tem',
  'unlock.notAtLevel': '{item} chưa mở khoá ở cấp quán này',

  // inventory.ts, customers.ts, orders.ts
  'restock.short': 'Thiếu {short:money} để nhập {ingredients}',
  'stock.outWalkout': 'Hết nguyên liệu làm {item}, khách bỏ đi',
  'order.notReady': '{item} chưa pha xong',

  // upgrades.ts
  'menu.newItem': 'Món mới: {item} đã lên Menu',
  'menu.needsTool': 'Cần {upgrade}',
  'upgrade.maxLevel': '{upgrade} đã ở cấp tối đa',
  'upgrade.needsFirst': 'Cần {need} trước khi mua {upgrade}',
  'decor.cannotRemove': 'Không gỡ được {upgrade}',
  'decor.noneToRemove': 'Chưa có {upgrade} để gỡ',
  'decor.removed': 'Đã gỡ {upgrade}, còn cấp {level}',

  // index.ts
  'uniform.unknown': 'Không có bộ đồng phục này',
  'uniform.atLevel': '{uniform} mở ở cấp quán {level}',

  // marketing.ts
  'campaign.prepOnly': 'Chỉ chạy marketing được khi chuẩn bị mở cửa',
  'campaign.running': '{campaign} đang chạy',
  'campaign.noMoney': 'Không đủ tiền chạy {campaign}',

  // economy.ts
  'debt.overLimit': 'Quán đã vượt ngưỡng nợ cho phép!',
  'debt.negative': 'Quán đang âm tiền',

  // staff.ts, staffGrowth.ts
  'staff.full': 'Tối đa {cap} nhân viên',
  'staff.hired': 'Đã tuyển {person}',
  'staff.left': '{person} đã nghỉ việc',
  'train.notFound': 'Không tìm thấy nhân viên',
  'train.maxLevel': '{person} đã đạt cấp tối đa',
  'train.prepOnly': 'Chỉ đào tạo nhân viên lúc chuẩn bị',
  'train.needExp': '{person} chưa đủ kinh nghiệm lên cấp {level}',
  'train.noMoney': 'Không đủ tiền đào tạo',
  'train.needTickets': 'Cần {tickets} Tem để đào tạo lên cấp {level}',

  // styles.ts
  'style.unknown': 'Không có kiểu này',
  'style.owned': 'Đã có {style}',
  'style.notOwned': 'Chưa mua {style}',
  'style.locked': '{style} mở khi hoàn thành thử thách tuần',
  'style.notOnSale': 'Mua {style} từ tuần {week}',

  // retention.ts
  'gift.sandbox': 'Chơi tự do không có quà hằng ngày',
  'gift.badDate': 'Ngày không hợp lệ, không nhận được quà',
  'gift.claimedToday': 'Hôm nay đã nhận quà',
  'gift.clockBack': 'Ngày trên máy lùi lại, không nhận được quà',

  // progression.ts
  'week.reward': 'Thưởng tuần {cups} cúp: +{amount:money}',

  // dayEvents.ts
  'event.kolHappy': 'KOL hài lòng: điểm ngày +{stars} sao',
  'event.kolWaited': 'KOL phải chờ lâu: điểm ngày -{stars} sao',
  'event.inspectionClean': 'Kiểm tra vệ sinh: quán sạch, +{tickets} Tem',
  'event.inspectionDirty': 'Kiểm tra vệ sinh: {dirty} bàn bẩn, điểm ngày -{stars} sao',
  'event.groupNoDrink': 'Chưa bật đồ uống nào để nhận khách đoàn',
  'event.groupNoStock': 'Không đủ nguyên liệu cho {cups} ly {item}',
  'event.groupAccepted': 'Đã nhận khách đoàn: thu trước {prepaid:money}',
  'event.groupLeft': '{left} khách đoàn không vào được quán: hoàn tiền kèm bồi thường {refund:money}',
  'event.stallNoMoney': 'Không đủ {fee:money} để đặt quầy lễ hội',
  'event.stallNoDrink': 'Chưa bật đồ uống nào để bán ở quầy lễ hội',
  'event.stallNoWorker': 'Cần một nhân viên đứng quầy lễ hội',
  'event.stallAccepted': '{person} ({role}) đứng quầy lễ hội cả ngày',
  'event.stallOut': 'Quầy lễ hội hết {item}: quầy ngừng bán món này',
  'event.bulkLeftover': 'Lô {ingredient} còn dư {qty} {unit}, phải bỏ đi',
  'event.bulkNoItem': 'Thực đơn chưa có món nào dùng nguyên liệu',
  'event.powerCutSoon': 'Sắp cúp điện lúc {at:clock}, máy pha dừng {minutes} phút',
  'event.powerCut': 'Cúp điện: máy pha dừng tới {until:clock}',
  'event.powerBack': 'Có điện lại, máy pha chạy tiếp',
} as const;

