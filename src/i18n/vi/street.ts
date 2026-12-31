/**
 * Vietnamese strings of the street stories (#268): the Monday box, the weekly
 * report and the panels in a week with stories. Only the game needs them, so
 * ../viStreet.ts adds them from the game chunk and they
 * stay out of the menu's first download.
 */
export const viStreet = {
  'street.story.rival': 'Quán đối diện giảm giá',
  'street.story.rush': 'Phố có hội, rất đông khách',
  'street.story.feast': 'Khách vừa lĩnh thưởng',
  'street.feastRush': 'Hội có nhiều hàng quán, nên Giá cao tuần này chỉ {pct} (tuần lĩnh thưởng khác: {usual}).',
  'street.way.soft': 'Giá mềm',
  'street.way.high': 'Giá cao',
  'street.way.hands': 'Thêm người phụ',
  'street.way.usual': 'Giá thường',
  'street.effect.price': 'Bán {pct}',
  'street.effect.wage': 'Lương {pct}',
  // The Monday box
  'street.pick': 'Chọn cách bán của tuần',
  'street.ads': 'Khi có quảng cáo',
  'street.counted': 'Số khách và lãi đã tính thời tiết, hội chợ và giá nhập của tuần này.',
  'street.goalMoves': 'Mục tiêu đã tính thời tiết, hội chợ và giá nhập của tuần này. Mục tiêu chỉ đổi theo cỡ quán và số sao.',
  'street.change': 'Đổi',
  'street.changeSr': 'Đổi cách bán của tuần',
  'street.booked': 'Khách đoàn đã trả trước {item}, mai mới chọn được cách bán.',
  'street.groupFirst': 'Hãy chọn cách bán tuần này trước khi nhận đoàn. Nhận rồi thì mai mới chọn được.',
  'street.notPicked': 'Chưa chọn cách bán tuần này.',
  'street.notPickedOpen': 'Chưa chọn cách bán tuần này. Vẫn mở cửa được.',
  // A way read out: name, effect, room, coins
  'street.room.none': 'Gần như không có khách vào',
  'street.room.free': '{n} nhóm khách vào, quán còn chỗ',
  'street.room.full': '{n} nhóm khách vào, quán kín',
  'street.room.queue': '{n} nhóm khách vào, quán kín, có khách đứng ngoài',
  'street.coins': '{n}/{max} xu mỗi nhóm khách',
  // Menu, Nhân viên, Kho
  'street.wayTitle': 'Cách bán tuần này',
  'street.openTasks': 'Mở Việc',
  'street.itemPriceIntro':
    'Đặt giá từng món từ {min}% đến {max}% giá gốc. Món đắt ít người gọi, trên {walkout}% có khách không vào; giá cả menu cao thì ít khách vào. Cách bán của tuần tính thêm trên giá này.',
  'street.restock': 'Kho đủ cho lượng khách dự kiến với {way}.',
  'street.restockDone': 'Xong · kho đủ cho lượng khách dự kiến với {way}.',
  // Tổng kết tuần
  'street.report.title': 'Chuyện của tuần',
  'street.report.way': 'Quán chọn: {way}',
  'street.report.noWay': 'Quán không chọn cách bán nên bán giá thường.',
  'street.report.now': 'Tuần này',
  'street.report.before': 'Tuần trước',
  'street.report.guests': 'Khách mỗi ngày',
  'street.report.profit': 'Lãi mỗi khách',
  'street.reason.full_best': '{way} hợp với tuần này nên quán đủ 3 cúp.',
  'street.reason.full': 'Quán đủ 3 cúp.',
  'street.reason.stars_low': 'Khách chấm quán dưới mức sao của tuần nên điểm bị trừ.',
  'street.reason.wrong_few_guests': 'Quán làm kịp {capacity} khách mỗi ngày, nhưng với {way} chỉ khoảng {wanted} người chịu vào.',
  'street.reason.wrong_price_low': 'Quán đã kín khách với {way}, mà tuần này khách sẵn trả giá cao hơn.',
  'street.reason.wrong_need_hands': 'Mỗi ngày khoảng {wanted} người muốn vào, mà quán chỉ làm kịp {capacity}.',
  'street.reason.wrong_other': 'Với {way}, nhiều khách thấy đắt nên bỏ sang quán khác.',
  'street.reason.stockout': 'Chọn đúng cách bán, nhưng quán hết hàng {n} lần.',
  'street.reason.underserved': 'Chọn đúng cách bán, nhưng quán chỉ phục vụ {served} khách mỗi ngày, dưới sức của quán là {capacity}.',
  'street.reason.profit_short': 'Chọn đúng cách bán, chỉ còn thiếu {short:money} lãi so với mục tiêu.',
  'street.reason.revenue_short': 'Chọn đúng cách bán, chỉ còn thiếu {short:money} doanh thu so với mục tiêu.',
  // More than a tenth of the target missing (reasonText)
  'street.reason.profit_short.far': 'Chọn đúng cách bán, còn thiếu {short:money} lãi so với mục tiêu.',
  'street.reason.revenue_short.far': 'Chọn đúng cách bán, còn thiếu {short:money} doanh thu so với mục tiêu.',
  // The same for a player who picked no way
  'street.reason.stockout.noWay': 'Quán hết hàng {n} lần.',
  'street.reason.underserved.noWay': 'Quán chỉ phục vụ {served} khách mỗi ngày, dưới sức của quán là {capacity}.',
  'street.reason.profit_short.noWay': 'Quán còn thiếu {short:money} lãi so với mục tiêu.',
  'street.reason.revenue_short.noWay': 'Quán còn thiếu {short:money} doanh thu so với mục tiêu.',
} as const;
