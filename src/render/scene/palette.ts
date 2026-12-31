/**
 * Colours of the shop scene (shop.ts, facade.ts, gifts.ts, ambient.ts). Every flat
 * colour a scene part uses comes from here, so the scene keeps one palette.
 */
export const PALETTE = {
  /** Lawn by day; lawnFactor() cools it in the evening. */
  ground: 0xb9de9a,
  floor: 0xe9cfa8,
  patio: 0xdcd3c4,
  wall: 0xf6e3c6,
  wood: 0xa0704c,
  woodDark: 0x5c3a26,
  woodLight: 0xc98b5a,
  cream: 0xfff9f0,
  mint: 0x2fb898,
  coral: 0xe07a5f,
  gold: 0xf2c14e,
  plant: 0x3fa66b,
  plantDark: 0x2f8a56,
  pot: 0xc8693f,
  cup: 0xf7f3ea,
  coffee: 0x6b4226,
  steel: 0x9aa3ab,
  steelDark: 0x4a4f55,
  bulb: 0xffe7a3,
  glass: 0xbfe0e8,
  stone: 0xcfc4b3,
  chalkboard: 0x2e3a35,
  /** Espresso machine of level 1: its body and its light parts (#266). */
  machineRed: 0xd9483c,
  machineCream: 0xf4efe6,
  // Objects guests gave the shop (gifts.ts): new and faded sign paint, cat glaze.
  blue: 0x3d80b0,
  blueFaded: 0x7f979c,
  glaze: 0x74a9c6,
} as const;

/** Channel `c` (0 red, 1 green, 2 blue) of the factor on the lawn colour for `evening` (0 by day .. 1 from 19:30, #264). */
export function lawnFactor(c: 0 | 1 | 2, evening: number): number {
  return 1 + (c === 0 ? -0.42 : c === 1 ? -0.2 : 0.35) * evening;
}

/** A palette colour as a CSS string, for canvas drawing (e.g. '#fff9f0'). */
export function cssColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
