/**
 * Where tables stand, in world units. A file without imports: state.ts and
 * upgrades.ts import each other, and a constant worked out from the one that
 * loads later is NaN (tests/sim/import-order.test.ts).
 */

export const SEATS_PER_TABLE = 2;
/** Centre-to-centre distance of two neighbouring tables in a block. Table spots sit on the nav grid. */
export const TABLE_PITCH = 2;
/** Table rows from the counter toward the door, with a cross aisle between two rows. */
export const TABLE_ROW_Z = 0.75;
export const TABLE_ROW_PITCH = 2;
