/** Opening hours of a day, in game minutes: a leaf module, so Settings can name the next mark without the sim (UX-606). */

/** Peak windows [start, end) in game minutes: 11:00–13:00 and 17:00–19:00. */
export const PEAK_WINDOWS: readonly (readonly [number, number])[] = [
  [11 * 60, 13 * 60],
  [17 * 60, 19 * 60],
];
/** 20:00: no new customers from here on. */
export const CLOSING_MINUTE = 20 * 60;
