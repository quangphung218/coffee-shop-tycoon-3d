/**
 * Vietnamese proper names the game makes up (#134): staff, regulars, review
 * authors. They are data, the same in both locales: the sim draws from these
 * pools and stores the names in saves, and the English UI shows them through
 * personName (no tone marks) and regularName (no form of address). Keep the
 * arrays and their order: the sim's RNG draws index them, so a change moves
 * every later draw.
 */

/** Staff names: candidates (src/sim/state.ts) and review authors who are not regulars. */
export const STAFF_NAMES: readonly string[] = [
  'An',
  'Bình',
  'Chi',
  'Dũng',
  'Giang',
  'Hà',
  'Hải',
  'Hạnh',
  'Hoa',
  'Hùng',
  'Khang',
  'Lan',
  'Linh',
  'Long',
  'Mai',
  'Minh',
  'My',
  'Nam',
  'Ngọc',
  'Nhung',
  'Phong',
  'Phúc',
  'Quân',
  'Quỳnh',
  'Sơn',
  'Tâm',
  'Thảo',
  'Thu',
  'Trang',
  'Trung',
  'Tú',
  'Vy',
];

/** Form of address of a regular, by id. */
export type RegularForm = 'co' | 'chi' | 'anh' | 'chu' | 'em' | 'bac' | 'ba';

/** The Vietnamese word of each form, as it starts a regular's name ("Cô Lan"). */
export const FORM_WORDS: Readonly<Record<RegularForm, string>> = {
  co: 'Cô',
  chi: 'Chị',
  anh: 'Anh',
  chu: 'Chú',
  em: 'Em',
  bac: 'Bác',
  ba: 'Bà',
};

/** Form and given name of the 16 named regulars of seasons 1–2, by regular id. */
export const NAMED_REGULARS: Readonly<Record<string, { readonly form: RegularForm; readonly given: string }>> = {
  co_lan: { form: 'co', given: 'Lan' },
  anh_minh: { form: 'anh', given: 'Minh' },
  chu_tuan: { form: 'chu', given: 'Tuấn' },
  chi_hoa: { form: 'chi', given: 'Hoa' },
  em_vy: { form: 'em', given: 'Vy' },
  bac_hung: { form: 'bac', given: 'Hùng' },
  chi_thao: { form: 'chi', given: 'Thảo' },
  anh_khoa: { form: 'anh', given: 'Khoa' },
  co_mai: { form: 'co', given: 'Mai' },
  anh_duc: { form: 'anh', given: 'Đức' },
  chi_ngoc: { form: 'chi', given: 'Ngọc' },
  chu_bay: { form: 'chu', given: 'Bảy' },
  em_nam: { form: 'em', given: 'Nam' },
  ba_tu: { form: 'ba', given: 'Tư' },
  anh_phong: { form: 'anh', given: 'Phong' },
  chi_linh: { form: 'chi', given: 'Linh' },
};

/** Form and given name of the guests with a name (#246), by NamedGuestId; no name here is a regular's or in the staff pool. */
export const NAMED_GUEST_NAMES = {
  suong: { form: 'chi', given: 'Sương' },
  thinh: { form: 'bac', given: 'Thịnh' },
  khue: { form: 'em', given: 'Khuê' },
  luan: { form: 'anh', given: 'Luân' },
  nguyet: { form: 'co', given: 'Nguyệt' },
  triet: { form: 'anh', given: 'Triết' },
} as const satisfies Record<string, { readonly form: RegularForm; readonly given: string }>;

/** Given names of generated regulars (E-32). Given names of seasons 1–2 (Lan, Minh, ... Linh) are left out; the two pools share none. */
export const FEMALE_NAMES = [
  'Hằng', 'Trang', 'Nhung', 'Yến', 'Hạnh', 'Thu', 'Hương', 'Quyên', 'Diệp', 'Ngân',
  'Hiền', 'Loan', 'Oanh', 'Phượng', 'Châu', 'Uyên', 'Thư', 'Trinh', 'Giang', 'Dung',
  'Nga', 'My', 'Thuỷ', 'Xuân', 'Duyên', 'Tâm', 'Hà', 'Ánh', 'Huyền', 'Nhi',
] as const;
export const MALE_NAMES = [
  'Quân', 'Tùng', 'Hải', 'Long', 'Sơn', 'Thắng', 'Dũng', 'Hiếu', 'Bình', 'Trung',
  'Toàn', 'Lộc', 'Vinh', 'Kiên', 'Thành', 'Hoàng', 'Nghĩa', 'Tín', 'Hậu', 'Quang',
  'Tài', 'Huy', 'Lâm', 'Đạt', 'Tiến', 'Khải', 'Phúc', 'Bảo', 'Cường', 'Việt',
] as const;
/** Middle names for later rounds of the pools ("Chị Thanh Hằng"), then family names. */
export const FEMALE_MIDDLE = ['Thanh', 'Bích', 'Kim', 'Diệu', 'Mỹ', 'Phương', 'Hồng', 'Quỳnh', 'Tuyết', 'Khánh'] as const;
export const MALE_MIDDLE = ['Quốc', 'Hữu', 'Gia', 'Đình', 'Xuân', 'Mạnh', 'Công', 'Trọng', 'Minh', 'Thế'] as const;
export const FAMILY = ['Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương'] as const;
