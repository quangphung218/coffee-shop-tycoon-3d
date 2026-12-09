import { describe, expect, it } from 'vitest';
import { VI_PANEL_GROUPS } from '../../src/i18n/vi/panels';

// #134: the panels area is split into groups (src/i18n/vi/panels/*.ts) that
// are spread together; a key in two groups would let one silently replace
// the other. catalogue-areas.test.ts checks this across areas only.
describe('panels catalogue groups', () => {
  it('no key is in two groups', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [group, table] of Object.entries(VI_PANEL_GROUPS)) {
      for (const key of Object.keys(table)) {
        const other = seen.get(key);
        if (other) dupes.push(`${key} (${other}, ${group})`);
        seen.set(key, group);
      }
    }
    expect(dupes).toEqual([]);
  });

  it('every panels key has the area prefix', () => {
    const keys = Object.values(VI_PANEL_GROUPS).flatMap((g) => Object.keys(g));
    expect(keys.filter((k) => !k.startsWith('panels.'))).toEqual([]);
  });
});
