import { describe, expect, it } from 'vitest';

/**
 * #165: getShopLayout keeps one layout per state until layoutChanged
 * (src/sim/upgrades.ts). A write in place to what the layout reads (an
 * upgrade level, a table added, moved, re-seated or reordered) that does not
 * call it leaves the old layout. This scan of src/ finds every such write and
 * allows it only in the functions below, which call layoutChanged.
 */

const SOURCES: [string, string][] = Object.entries(
  import.meta.glob<string>('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
).map(([path, src]) => [path.replace('../../', ''), src]);

/** Functions that may write the layout's inputs, each with the reason. */
const ALLOWED: Record<string, string> = {
  // Calls layoutChanged after the level and its tables.
  'src/sim/upgrades.ts#grantUpgradeLevel': 'calls layoutChanged',
  // Only called by grantUpgradeLevel, which calls layoutChanged after it.
  'src/sim/upgrades.ts#addTables': 'grantUpgradeLevel calls layoutChanged',
  'src/sim/upgrades.ts#relayoutTables': 'calls layoutChanged',
  'src/sim/upgrades.ts#removeDecor': 'calls layoutChanged',
  // Fills a local array before the state exists: a new state has no layout yet.
  'src/sim/state.ts#createNewGame': 'builds a new state',
};

/** Writes the layout reads: each pattern is one way to write it. */
function writes(src: string): { index: number; text: string }[] {
  const code = stripComments(src);
  const assign = String.raw`\s*(?:=(?![=>])|\+=|-=|\*=|\/=|\+\+|--)`;
  // Names that hold state.upgrades / state.tables or one table.
  const upgradesNames = new Set(['upgrades']);
  const tablesNames = new Set(['tables']);
  const tableNames = new Set<string>();
  for (const m of code.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*[\w.!?]*\.(upgrades|tables)\s*[;\n]/g)) {
    (m[2] === 'upgrades' ? upgradesNames : tablesNames).add(m[1]!);
  }
  const lists = [...tablesNames].join('|');
  for (const m of code.matchAll(new RegExp(String.raw`(?:const|let|var)\s+(\w+)\s*=\s*[\w.!?]*\b(?:${lists})\s*(?:\.(?:find|at|findLast)\(|\[)`, 'g'))) tableNames.add(m[1]!);
  for (const m of code.matchAll(new RegExp(String.raw`for\s*\(\s*(?:const|let)\s+(\w+)\s+of\s+[^)]*\b(?:${lists})\b`, 'g'))) tableNames.add(m[1]!);
  for (const m of code.matchAll(new RegExp(String.raw`\b(?:${lists})\s*\.\s*(?:forEach|map|filter|find|some|every)\(\s*\(?\s*(\w+)`, 'g'))) tableNames.add(m[1]!);
  const ups = [...upgradesNames].join('|');
  const tbl = [...tableNames].join('|') || '(?!)';
  const patterns = [
    // state.upgrades[id] = n, upgrades.x += 1, upgrades[id]++
    new RegExp(String.raw`\b(?:${ups})\s*(?:\[[^\]]*\]|\.\s*\w+)${assign}`, 'g'),
    // ++upgrades[id], --state.upgrades.x
    new RegExp(String.raw`(?:\+\+|--)\s*[\w.!]*\b(?:${ups})\s*(?:\[[^\]]*\]|\.\s*\w+)`, 'g'),
    new RegExp(String.raw`\bdelete\s+[\w.!]*\b(?:${ups})\s*(?:\[|\.)`, 'g'),
    new RegExp(String.raw`Object\.assign\(\s*[\w.!]*\b(?:${ups})\b`, 'g'),
    // tables.push(...), state.tables.sort(...)
    new RegExp(String.raw`\b(?:${lists})\s*\.\s*(?:push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)\s*\(`, 'g'),
    new RegExp(String.raw`\b(?:${lists})\s*\.\s*length${assign}`, 'g'),
    // tables[0].pos = …, tables[i]!.seats += 1
    new RegExp(String.raw`\b(?:${lists})\s*\[[^\]]*\]\s*!?\s*\.\s*(?:pos|seats|id)\b(?:\s*\.\s*[xz])?${assign}`, 'g'),
    // table.pos = …, t.pos.x = …, t.seats++, ++t.seats
    new RegExp(String.raw`\b(?:${tbl})\s*!?\s*\.\s*(?:pos|seats|id)\b(?:\s*\.\s*[xz])?${assign}`, 'g'),
    new RegExp(String.raw`(?:\+\+|--)\s*(?:${tbl})\s*\.\s*(?:seats|id)\b`, 'g'),
  ];
  const out: { index: number; text: string }[] = [];
  for (const re of patterns) for (const m of code.matchAll(re)) out.push({ index: m.index!, text: m[0] });
  return out;
}

/** Blanks out comments (keeping offsets), so a comment that quotes a write is not one. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));
}

/** Name of the last top-level `function` before `index`. */
function enclosing(src: string, index: number): string {
  let name = '(module)';
  for (const m of src.slice(0, index).matchAll(/^(?:export\s+)?function\s+(\w+)/gm)) name = m[1]!;
  return name;
}

function findWrites(path: string, src: string): string[] {
  return writes(src).map((w) => `${path}#${enclosing(src, w.index)}: ${w.text.trim()}`);
}

describe('#165 every write to the layout inputs calls layoutChanged', () => {
  it('finds writes only in the allowed functions', () => {
    const found = SOURCES.flatMap(([path, src]) => findWrites(path, src));
    const outside = found.filter((w) => !(w.split(': ')[0]! in ALLOWED));
    expect(outside).toEqual([]);
    // Each allowed function still writes: a stale entry hides a moved write.
    const where = new Set(found.map((w) => w.split(': ')[0]!));
    expect(Object.keys(ALLOWED).filter((k) => !where.has(k))).toEqual([]);
  });

  it('the allowed upgrades.ts writers call layoutChanged (addTables through grantUpgradeLevel)', () => {
    const src = SOURCES.find(([p]) => p === 'src/sim/upgrades.ts')![1];
    const body = (name: string): string => src.match(new RegExp(String.raw`^(?:export\s+)?function\s+${name}\b[\s\S]*?^\}`, 'm'))![0];
    for (const name of ['grantUpgradeLevel', 'relayoutTables', 'removeDecor']) expect(body(name), name).toMatch(/\blayoutChanged\(state\)/);
    expect(body('grantUpgradeLevel')).toMatch(/addTables\([\s\S]*layoutChanged\(state\)/);
    expect(src.match(/\baddTables\(/g)).toHaveLength(2); // the declaration and the one call in grantUpgradeLevel
  });

  it('catches every way to write that the scan knows (mutation table)', () => {
    const cases: [string, string][] = [
      ['state.upgrades[id] = 2;', 'index'],
      ['state.upgrades.big_counter = 1;', 'dot'],
      ['state.upgrades\n  .big_counter += 1;', 'line break'],
      ['state.upgrades[id]++;', 'postfix'],
      ['++state.upgrades[id];', 'prefix'],
      ['delete state.upgrades[id];', 'delete'],
      ['Object.assign(state.upgrades, more);', 'assign'],
      ['const ups = state.upgrades;\nups[id] = 1;', 'alias'],
      ['state.tables.push(t);', 'push'],
      ['state.tables.splice(0, 1);', 'splice'],
      ['state.tables.sort((a, b) => a.id - b.id);', 'sort'],
      ['state.tables.length = 0;', 'length'],
      ['const ts = state.tables;\nts.pop();', 'tables alias'],
      ['state.tables[0]!.pos = p;', 'index pos'],
      ['state.tables[i].seats += 1;', 'index seats'],
      ['for (const t of state.tables) t.pos = p;', 'loop pos'],
      ['for (const table of [...state.tables]) table.pos.x = 1;', 'loop pos.x'],
      ['const table = state.tables.find((x) => x.id === id);\ntable!.seats = 2;', 'find seats'],
      ['state.tables.forEach((t) => {\n  t.seats++;\n});', 'forEach'],
      ['const t = state.tables[0];\n++t.seats;', 'prefix seats'],
    ];
    for (const [code, label] of cases) {
      expect(findWrites('src/sim/x.ts', `export function sneaky(state, id, t, p, more) {\n  ${code}\n}\n`), label).not.toEqual([]);
    }
    // Reads and writes to other things stay quiet.
    const quiet = [
      'const n = state.upgrades[id] ?? 0;',
      'if (state.upgrades.big_counter === 1) go();',
      'const free = state.tables.find((t) => t.seats > t.occupants.length);',
      'for (const t of state.tables) t.cash = 0;',
      'for (const t of state.tables) t.occupants.push(c);',
      'customer.pos = next;',
      '// state.upgrades[id] = 2;',
    ];
    for (const code of quiet) expect(findWrites('src/sim/x.ts', `export function fine(state, id, c, next) {\n  ${code}\n}\n`), code).toEqual([]);
  });
});
