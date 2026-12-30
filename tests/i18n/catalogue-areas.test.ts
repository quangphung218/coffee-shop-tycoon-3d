import { describe, expect, it } from 'vitest';
import { VI_AREAS } from '../../src/i18n/vi/areas';

// #134: each area owns its keys; a key in two area files would let one
// silently replace the other when the catalogue is spread together.
describe('catalogue areas', () => {
  it('no key is in two areas', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [area, table] of Object.entries(VI_AREAS)) {
      for (const key of Object.keys(table)) {
        const other = seen.get(key);
        if (other) dupes.push(`${key} (${other}, ${area})`);
        seen.set(key, area);
      }
    }
    expect(dupes).toEqual([]);
  });
});
