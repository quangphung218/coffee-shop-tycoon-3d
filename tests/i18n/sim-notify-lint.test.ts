import { describe, expect, it } from 'vitest';

/**
 * #134 guard: src/sim sends notify events as catalogue keys, so no new
 * Vietnamese notify text can appear in the sim outside src/i18n.
 * 1. Only src/sim/notify.ts builds a 'notify' event (types.ts declares it).
 * 2. No Vietnamese literal inside a msg(…) call (it would end up in params).
 * 3. No hand-built Message ({ key: 'a.b', … }) outside notify.ts: it goes through msg().
 * notify() itself takes a Message, so a plain string is a type error.
 */

/** Every src/sim source, keyed by repo-relative path. */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../src/sim/**/*.ts', { query: '?raw', import: 'default', eager: true })).map(([path, src]) => [
    path.replace(/^(\.\.\/)+/, ''),
    src,
  ]),
);
const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** Files allowed to name the 'notify' event, each with its reason. */
const NOTIFY_LITERAL_ALLOWED: Record<string, string> = {
  'src/sim/notify.ts': 'the one helper that pushes notify events',
  'src/sim/types.ts': 'declares the GameEvent union',
  'src/sim/dayEvents.ts': 'moves to keys in its own commit, after the other #134 builder lands',
};

/** Source without comments; strings keep their place so "//" in a string stays. */
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < src.length) {
    const c = src[i]!;
    if (quote) {
      out += c;
      if (c === '\\') out += src[++i] ?? '';
      else if (c === quote) quote = null;
      i++;
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
      out += c;
      i++;
    } else if (src.startsWith('//', i)) {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Text of every msg(…) call's arguments, parentheses balanced. */
function msgCalls(src: string): string[] {
  const calls: string[] = [];
  const re = /\bmsg\s*\(/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') depth--;
      i++;
    }
    calls.push(src.slice(start, i - 1));
  }
  return calls;
}

/** The rule broken by this source of `file` (repo-relative), or [] when none. */
function lintSimSource(file: string, raw: string): string[] {
  const src = stripComments(raw);
  const problems: string[] = [];
  if (!(file in NOTIFY_LITERAL_ALLOWED) && /(['"`])notify\1/.test(src)) problems.push(`${file}: builds a 'notify' event; use notify() from src/sim/notify.ts`);
  for (const args of msgCalls(src)) {
    if (VIETNAMESE.test(args)) problems.push(`${file}: Vietnamese text in msg(${args.trim()}); add it to src/i18n/vi.ts`);
  }
  if (file !== 'src/sim/notify.ts' && /\bkey\s*:\s*(['"`])[a-z]+\.[A-Za-z]+\1/.test(src)) problems.push(`${file}: hand-built Message; use msg()`);
  return problems;
}

describe('#134 src/sim notify lint', () => {
  it('src/sim sends every notify as a catalogue key', () => {
    const problems = Object.entries(SOURCES).flatMap(([file, src]) => lintSimSource(file, src));
    expect(problems).toEqual([]);
  });

  it('scans the files it should', () => {
    const files = Object.keys(SOURCES);
    expect(files.length).toBeGreaterThan(30);
    expect(files).toContain('src/sim/dayEvents.ts');
    expect(files).toContain('src/sim/data/week.ts');
    expect(files).toContain('src/sim/notify.ts');
    expect(SOURCES['src/sim/clock.ts']).toContain("msg('shop.opened')");
  });

  // Mutations: each writing a formatter could produce must be caught.
  const BAD: [string, string][] = [
    ['push one line', "state.events.push({ type: 'notify', level: 'error', text: 'Hết' });"],
    ['push over lines, double quotes', 'state.events.push({\n  type:\n    "notify",\n  level: "info",\n  text,\n});'],
    ['template literal', 'state.events.push({ type: `notify`, level, text });'],
    ['through a variable', "const kind = 'notify' as const;\nstate.events.push({ type: kind, level, text });"],
    ['Vietnamese param', "notify(state, 'error', msg('buy.noMoney', { name: 'Sữa' }));"],
    ['Vietnamese param over lines', "notify(\n  state,\n  'error',\n  msg(\n    'buy.noMoney',\n    { name: `Cà ${x}` },\n  ),\n);"],
    ['Vietnamese param in a nested call', "msg('staff.hired', { name: pick(a, 'Lan Anh đẹp') })"],
    ['hand-built Message', "notify(state, 'error', { key: 'buy.noMoney', params: { name: def.name } });"],
    ['hand-built Message, double quotes', 'const m: Message = { key: "debt.negative" };'],
  ];
  for (const [name, src] of BAD) {
    it(`catches: ${name}`, () => {
      expect(lintSimSource('src/sim/x.ts', src)).not.toEqual([]);
    });
  }

  const GOOD: [string, string][] = [
    ['key and data-table name', "notify(state, 'error', msg('buy.noMoney', { name: def.name }));"],
    ['comment naming notify', "// the 'notify' event, 'Quán đã mở cửa!'\n/* msg('x', { a: 'Sữa' }) */\nnotify(state, 'info', msg('shop.opened'));"],
    ['URL in a string', "const u = 'https://x//y'; notify(state, 'info', msg('shop.opened'));"],
    ['Vietnamese outside notify (a data table)', "const NAME = 'Cà phê sữa';"],
  ];
  for (const [name, src] of GOOD) {
    it(`allows: ${name}`, () => {
      expect(lintSimSource('src/sim/x.ts', src)).toEqual([]);
    });
  }
});
