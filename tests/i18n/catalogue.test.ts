import { afterEach, describe, expect, it, vi as vitest } from 'vitest';
import { en } from '../../src/i18n/en';
import { CATALOGUES, formatLocaleMoney, formatMessage, formatNumber, placeholders, type MessageParams } from '../../src/i18n/format';
import { vi, type MessageKey } from '../../src/i18n/vi';
import { VI_AREAS } from '../../src/i18n/vi/areas';
import { currentLocale, setLocale, t } from '../../src/ui/core/i18n';
import { formatClock, formatMoney } from '../../src/ui/core/format';

const KEYS = Object.keys(vi) as MessageKey[];
const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** Thousands with '.', as progression.ts wrote the week reward before #134. */
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * The notify texts as src/sim wrote them before #134, copied from the template
 * literals at 78ac6a3, one sample per key with the params the sim now sends.
 * Numbers include ≥ 1000 and negative values: the catalogue must not group
 * or re-sign plain numbers.
 */
const OLD: [MessageKey, MessageParams, string][] = [
  ['shop.opened', {}, 'Quán đã mở cửa!'],
  ['day.ended', { day: 12 }, `Kết thúc ngày ${12}`],
  ['day.ended', { day: 1234 }, `Kết thúc ngày ${1234}`],
  ['shop.expanded', {}, 'Quán mở rộng!'],
  ['policy.prepOnly', {}, 'Chỉ đổi mức giá/lương lúc chuẩn bị'],
  ['policy.highPriceEnded', { days: 7 }, `Giá cao đã hết sau ${7} ngày, quán về giá thường`],
  ['policy.highWageEnded', { days: 7 }, `Lương cao đã hết sau ${7} ngày, quán về lương thường`],
  ['policy.groupBooked', { item: 'Latte' }, 'Khách đoàn đã trả trước Latte, mai mới đổi được Mức giá'],
  ['price.groupBooked', { item: 'Latte' }, 'Khách đoàn đã trả trước Latte, mai mới đổi được giá món này'],
  ['price.prepOnly', {}, 'Chỉ đổi giá món lúc chuẩn bị'],
  ['price.offBand', { item: 'Latte', min: 25000, max: 1250000, step: 1000 }, `Giá ${'Latte'} đặt từ ${formatMoney(25000)} đến ${formatMoney(1250000)}, mỗi bước ${formatMoney(1000)}`],
  ['buy.noMoney', { upgrade: 'Sữa tươi' }, `Không đủ tiền mua ${'Sữa tươi'}`],
  ['tickets.short', { n: 2 }, `Thiếu ${2} Tem`],
  ['tickets.short', { n: 1500 }, `Thiếu ${1500} Tem`],
  ['unlock.notAtLevel', { item: 'Cold brew' }, `${'Cold brew'} chưa mở khoá ở cấp quán này`],
  ['restock.short', { short: 1234567, ingredients: 'Cam, Bột mì' }, `Thiếu ${formatMoney(1234567)} để nhập ${'Cam, Bột mì'}`],
  ['restock.short', { short: 0, ingredients: 'Cam' }, `Thiếu ${formatMoney(0)} để nhập ${'Cam'}`],
  ['stock.outWalkout', { item: 'Bánh quy' }, `Hết nguyên liệu làm ${'Bánh quy'}, khách bỏ đi`],
  ['order.notReady', { item: 'Latte' }, `${'Latte'} chưa pha xong`],
  ['menu.newItem', { item: 'Cold brew' }, `Món mới: ${'Cold brew'} đã lên Menu`],
  ['menu.needsTool', { upgrade: 'Tháp cold brew' }, `Cần ${'Tháp cold brew'}`],
  ['upgrade.maxLevel', { upgrade: 'Cây xanh' }, `${'Cây xanh'} đã ở cấp tối đa`],
  ['upgrade.needsFirst', { need: 'Mở rộng', upgrade: 'Góc sofa' }, `Cần ${'Mở rộng'} trước khi mua ${'Góc sofa'}`],
  ['decor.cannotRemove', { upgrade: 'Quầy bar' }, `Không gỡ được ${'Quầy bar'}`],
  ['decor.noneToRemove', { upgrade: 'Cây xanh' }, `Chưa có ${'Cây xanh'} để gỡ`],
  ['decor.removed', { upgrade: 'Cây xanh', level: 0 }, `Đã gỡ ${'Cây xanh'}, còn cấp ${0}`],
  ['decor.removed', { upgrade: 'Cây xanh', level: -1 }, `Đã gỡ ${'Cây xanh'}, còn cấp ${-1}`],
  ['uniform.unknown', {}, 'Không có bộ đồng phục này'],
  ['uniform.atLevel', { uniform: 'Áo latte, mũ nồi', level: 5 }, `${'Áo latte, mũ nồi'} mở ở cấp quán ${5}`],
  ['campaign.prepOnly', {}, 'Chỉ chạy marketing được khi chuẩn bị mở cửa'],
  ['campaign.running', { campaign: 'Tờ rơi' }, `${'Tờ rơi'} đang chạy`],
  ['campaign.noMoney', { campaign: 'Tờ rơi' }, `Không đủ tiền chạy ${'Tờ rơi'}`],
  ['debt.overLimit', {}, 'Quán đã vượt ngưỡng nợ cho phép!'],
  ['debt.negative', {}, 'Quán đang âm tiền'],
  ['staff.full', { cap: 8 }, `Tối đa ${8} nhân viên`],
  ['staff.full', { cap: 1000 }, `Tối đa ${1000} nhân viên`],
  ['staff.hired', { person: 'Lan' }, `Đã tuyển ${'Lan'}`],
  ['staff.left', { person: 'Lan' }, `${'Lan'} đã nghỉ việc`],
  ['train.notFound', {}, 'Không tìm thấy nhân viên'],
  ['train.maxLevel', { person: 'Lan' }, `${'Lan'} đã đạt cấp tối đa`],
  ['train.prepOnly', {}, 'Chỉ đào tạo nhân viên lúc chuẩn bị'],
  ['train.needExp', { person: 'Lan', level: 3 }, `${'Lan'} chưa đủ kinh nghiệm lên cấp ${3}`],
  ['train.noMoney', {}, 'Không đủ tiền đào tạo'],
  ['train.needTickets', { tickets: 12, level: 4 }, `Cần ${12} Tem để đào tạo lên cấp ${4}`],
  ['train.needTickets', { tickets: 2500, level: 4 }, `Cần ${2500} Tem để đào tạo lên cấp ${4}`],
  ['style.unknown', {}, 'Không có kiểu này'],
  ['style.owned', { style: 'Tường đào' }, `Đã có ${'Tường đào'}`],
  ['style.notOwned', { style: 'Tường đào' }, `Chưa mua ${'Tường đào'}`],
  ['style.locked', { style: 'Tường đào' }, `${'Tường đào'} mở khi hoàn thành thử thách tuần`],
  ['style.notOnSale', { style: 'Tường đào', week: 48 }, `Mua ${'Tường đào'} từ tuần ${48}`],
  ['gift.sandbox', {}, 'Chơi tự do không có quà hằng ngày'],
  ['gift.badDate', {}, 'Ngày không hợp lệ, không nhận được quà'],
  ['gift.claimedToday', {}, 'Hôm nay đã nhận quà'],
  ['gift.clockBack', {}, 'Ngày trên máy lùi lại, không nhận được quà'],
  ['week.reward', { cups: 3, amount: 250000 }, `Thưởng tuần ${3} cúp: +${grouped(250000)}đ`],
  ['week.reward', { cups: 2, amount: 1500000 }, `Thưởng tuần ${2} cúp: +${grouped(1500000)}đ`],
  ['event.kolHappy', { stars: 0.3 }, 'KOL hài lòng: điểm ngày +0,3 sao'],
  ['event.kolWaited', { stars: 0.3 }, 'KOL phải chờ lâu: điểm ngày -0,3 sao'],
  ['event.inspectionClean', { tickets: 2 }, `Kiểm tra vệ sinh: quán sạch, +${2} Tem`],
  ['event.inspectionDirty', { dirty: 3, stars: 0.3 }, `Kiểm tra vệ sinh: ${3} bàn bẩn, điểm ngày -${String(0.3).replace('.', ',')} sao`],
  ['event.inspectionDirty', { dirty: 5, stars: 0.5 }, `Kiểm tra vệ sinh: ${5} bàn bẩn, điểm ngày -${String(0.5).replace('.', ',')} sao`],
  ['event.inspectionDirty', { dirty: 10, stars: 1 }, `Kiểm tra vệ sinh: ${10} bàn bẩn, điểm ngày -${String(1).replace('.', ',')} sao`],
  ['event.groupNoDrink', {}, 'Chưa bật đồ uống nào để nhận khách đoàn'],
  ['event.groupNoStock', { cups: 6, item: 'Latte' }, `Không đủ nguyên liệu cho ${6} ly ${'Latte'}`],
  ['event.groupAccepted', { prepaid: 180000 }, `Đã nhận khách đoàn: thu trước ${formatMoney(180000)}`],
  ['event.groupLeft', { left: 4, refund: 270000 }, `${4} khách đoàn không vào được quán: hoàn tiền kèm bồi thường ${formatMoney(270000)}`],
  ['event.stallNoMoney', { fee: 1200000 }, `Không đủ ${formatMoney(1200000)} để đặt quầy lễ hội`],
  ['event.stallNoDrink', {}, 'Chưa bật đồ uống nào để bán ở quầy lễ hội'],
  ['event.stallNoWorker', {}, 'Cần một nhân viên đứng quầy lễ hội'],
  ['event.stallAccepted', { person: 'Lan', role: 'Phục vụ' }, `${'Lan'} (${'Phục vụ'}) đứng quầy lễ hội cả ngày`],
  ['event.stallOut', { item: 'Latte' }, `Quầy lễ hội hết ${'Latte'}: quầy ngừng bán món này`],
  ['event.bulkLeftover', { ingredient: 'Sữa', qty: 1200, unit: 'ml' }, `Lô ${'Sữa'} còn dư ${1200} ${'ml'}, phải bỏ đi`],
  ['event.bulkNoItem', {}, 'Thực đơn chưa có món nào dùng nguyên liệu'],
  ['event.powerCutSoon', { at: 690, minutes: 30 }, `Sắp cúp điện lúc ${formatClock(690)}, máy pha dừng ${30} phút`],
  ['event.powerCut', { until: 720 }, `Cúp điện: máy pha dừng tới ${formatClock(720)}`],
  ['event.powerBack', {}, 'Có điện lại, máy pha chạy tiếp'],
];

/**
 * The language picker (#134) names Vietnamese in Vietnamese on the English
 * screen too, as language pickers do; nothing else in en may.
 */
const OWN_LANGUAGE_KEYS: ReadonlySet<string> = new Set(['screens.settings.language', 'screens.settings.languageVi']);

describe('#134 catalogue', () => {
  it('writes whole numbers as Intl does, without building a NumberFormat for the menu', () => {
    const intl = new Intl.NumberFormat('vi-VN', { useGrouping: false, maximumFractionDigits: 2 });
    const samples = [0, 7, -5, 1234567];
    const expected = samples.map((n) => intl.format(n));
    const made = vitest.spyOn(Intl, 'NumberFormat');
    expect(samples.map((n) => formatNumber('vi', n))).toEqual(expected);
    expect(made).not.toHaveBeenCalled();
    made.mockRestore();
    expect(formatNumber('vi', 0.3)).toBe('0,3');
  });

  afterEach(() => setLocale('vi'));

  it('writes every notify exactly as the sim did before the catalogue', () => {
    for (const [key, params, old] of OLD) expect(formatMessage('vi', key, params), key).toBe(old);
  });

  it('has an old-text sample for every sim key', () => {
    // The other areas keep their old texts in their own UI tests (#134).
    const covered = new Set(OLD.map(([key]) => key));
    expect((Object.keys(VI_AREAS.sim) as MessageKey[]).filter((k) => !covered.has(k))).toEqual([]);
  });

  it('gives en the same keys as vi, and the same placeholders per key', () => {
    expect(Object.keys(en).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) expect(placeholders(en[key]), key).toEqual(placeholders(vi[key]));
  });

  it('leaves no placeholder unfilled', () => {
    for (const [key, params] of OLD) {
      const text = formatMessage('en', key, params);
      expect(text, key).not.toMatch(/[{}]/);
      expect(formatMessage('vi', key, params), key).not.toMatch(/[{}]/);
    }
  });

  it('writes no Vietnamese in the English catalogue', () => {
    // "café" is an English word too (#257).
    for (const key of KEYS) if (!OWN_LANGUAGE_KEYS.has(key)) expect(en[key].replaceAll('café', ''), key).not.toMatch(VIETNAMESE);
  });

  it('names each language in itself on the language picker, the same in both catalogues', () => {
    expect(en['screens.settings.languageVi']).toBe('Tiếng Việt');
    expect(vi['screens.settings.languageVi']).toBe('Tiếng Việt');
    expect(en['screens.settings.languageEn']).toBe('English');
    expect(vi['screens.settings.languageEn']).toBe('English');
    // The group title carries both names, so either reader finds it.
    for (const l of ['vi', 'en'] as const) expect(CATALOGUES[l]!['screens.settings.language']).toMatch(/Ngôn ngữ.*Language|Language.*Ngôn ngữ/);
  });

  it('plurals, numbers and money follow the locale', () => {
    expect(formatMessage('en', 'policy.highPriceEnded', { days: 1 })).toBe('High price ended after 1 day; prices are back to normal');
    expect(formatMessage('en', 'policy.highPriceEnded', { days: 7 })).toBe('High price ended after 7 days; prices are back to normal');
    expect(formatMessage('en', 'week.reward', { cups: 3, amount: 1250000 })).toBe('Week reward, 3 cups: +1,250,000 ₫');
    expect(formatMessage('en', 'event.kolHappy', { stars: 0.3 })).toBe('The influencer is happy: day score +0.3 stars');
    expect(formatMessage('en', 'event.powerCut', { until: 720 })).toBe('Power cut: the machines stop until 12:00');
    expect(formatLocaleMoney('en', -25000)).toBe('−25,000 ₫');
    expect(formatLocaleMoney('vi', -25000)).toBe('−25.000đ');
  });

  it('keeps a "#" inside a filled name', () => {
    expect(formatMessage('en', 'tickets.short', { n: 1 })).toBe('1 Stamp short');
    expect(formatMessage('en', 'staff.hired', { person: 'Lan #2' })).toBe('Hired Lan #2');
  });

  it('t() reads the current locale', () => {
    expect(currentLocale()).toBe('vi');
    expect(t('day.ended', { day: 3 })).toBe('Kết thúc ngày 3');
    setLocale('en');
    expect(t('day.ended', { day: 3 })).toBe('Day 3 is over');
  });
});
