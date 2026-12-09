import { describe, expect, it } from 'vitest';
import { notifyFlowProblems } from './notify-flow';

/**
 * #134 guard: src/sim sends notify events as catalogue keys, so no new
 * Vietnamese notify text can appear in the sim outside src/i18n.
 * 1. Only src/sim/notify.ts builds a 'notify' event (types.ts declares it).
 * 2. No Vietnamese literal inside a msg(…) call (it would end up in params).
 * 3. No hand-built Message ({ key: 'a.b', … }) outside notify.ts: it goes through msg().
 * 4. No Vietnamese text reaches msg() params through a variable, a function,
 *    a parameter or an import (#152 review 🟠2; tests/i18n/notify-flow.ts).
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
};

/**
 * Declarations outside src/sim/data/ whose Vietnamese may reach msg() params
 * (rule 4), each with its reason. src/sim/data/ is allowed as a whole.
 */
const FLOW_ALLOWED: Record<string, string> = {
  'src/sim/staff.ts#ROLE_NAMES': 'role names are a data table kept next to the roles; they move into the catalogue with the other table names (#134)',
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

  it('src/sim sends no Vietnamese into msg() params through a variable, a function, a parameter or an import', () => {
    expect(notifyFlowProblems(SOURCES, new Set(Object.keys(FLOW_ALLOWED)))).toEqual([]);
  });

  it('still needs every rule-4 exception (the list stays current)', () => {
    for (const name of Object.keys(FLOW_ALLOWED)) {
      const rest = new Set(Object.keys(FLOW_ALLOWED).filter((n) => n !== name));
      expect(notifyFlowProblems(SOURCES, rest).map((p) => p.from), name).toContain(name.replace('#', ' '));
    }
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

  // Rule 4 mutations: each way Vietnamese text can travel into msg() params.
  const NEEDS = "notify(state, 'error', msg('menu.needsTool', { tool: reason }));";
  const FLOW_BAD: [string, Record<string, string>][] = [
    ['a template in a variable (review R3)', { 'src/sim/x.ts': `const reason = \`Thiếu \${x} ly sữa\`;\n${NEEDS}` }],
    ['a variable assigned later', { 'src/sim/x.ts': `let reason = '';\nif (low) reason = 'Thiếu sữa';\n${NEEDS}` }],
    ['two variables', { 'src/sim/x.ts': `const head = 'Thiếu';\nconst reason = head + ' ' + item;\n${NEEDS}` }],
    ['a ternary in a variable', { 'src/sim/x.ts': `const reason = low ? 'Thiếu sữa' : item;\n${NEEDS}` }],
    ['destructuring', { 'src/sim/x.ts': `const { reason } = { reason: 'Thiếu sữa' };\n${NEEDS}` }],
    ['a function call', { 'src/sim/x.ts': `function why(n: number): string {\n  return \`Thiếu \${n} ly\`;\n}\nnotify(state, 'error', msg('menu.needsTool', { tool: why(2) }));` }],
    ['an arrow function in a const', { 'src/sim/x.ts': `const why = (n: number) => \`Thiếu \${n}\`;\nconst reason = why(2);\n${NEEDS}` }],
    ['a parameter, from the caller', { 'src/sim/x.ts': `function warn(state: GameState, reason: string): void {\n  ${NEEDS}\n}\nexport function run(state: GameState): void {\n  warn(state, 'Thiếu sữa');\n}` }],
    ['a parameter through two functions', { 'src/sim/x.ts': `function warn(state: GameState, reason: string): void {\n  ${NEEDS}\n}\nfunction check(state: GameState, what: string): void {\n  warn(state, what);\n}\ncheck(state, \`Thiếu \${n}\`);` }],
    ['a callback over an array', { 'src/sim/x.ts': "['Sữa tươi', 'Trà'].forEach((name) => notify(state, 'error', msg('buy.noMoney', { name })));" }],
    ['a table outside src/sim/data', { 'src/sim/x.ts': `const REASONS: Record<string, string> = { milk: 'Thiếu sữa' };\nnotify(state, 'error', msg('menu.needsTool', { tool: REASONS[id]! }));` }],
    ['an import from another sim file', { 'src/sim/x.ts': `import { REASON as reason } from './y';\n${NEEDS}`, 'src/sim/y.ts': "export const REASON = 'Thiếu sữa';" }],
    ['an imported function', { 'src/sim/x.ts': "import { why } from './y';\nnotify(state, 'error', msg('menu.needsTool', { tool: why() }));", 'src/sim/y.ts': "export function why(): string {\n  return 'Thiếu sữa';\n}" }],
    ['a re-export list', { 'src/sim/x.ts': `import { reason } from './y';\n${NEEDS}`, 'src/sim/y.ts': "const local = 'Thiếu sữa';\nexport { local as reason };" }],
    ['a Message built ahead', { 'src/sim/x.ts': "const reason = 'Thiếu sữa';\nconst m = msg('menu.needsTool', { tool: reason });\nnotify(state, 'error', m);" }],
  ];
  for (const [name, files] of FLOW_BAD) {
    it(`catches (rule 4): ${name}`, () => {
      expect(notifyFlowProblems(files)).not.toEqual([]);
    });
  }

  const FLOW_GOOD: [string, Record<string, string>][] = [
    ['a data-table name', { 'src/sim/x.ts': "import { MENU } from './data/menu';\nnotify(state, 'error', msg('buy.noMoney', { name: MENU.milk.name }));", 'src/sim/data/menu.ts': "export const MENU = { milk: { name: 'Sữa tươi' } };" }],
    ['Vietnamese that does not reach msg()', { 'src/sim/x.ts': "const NOTE = 'Ghi chú';\nexport const note = () => NOTE;\nnotify(state, 'info', msg('day.ended', { day: 3 }));" }],
    ['a function with Vietnamese it does not return', { 'src/sim/x.ts': "function count(state: GameState): number {\n  log('Đếm khách');\n  return state.day;\n}\nnotify(state, 'info', msg('day.ended', { day: count(state) }));" }],
    ['the same name in a sibling function', { 'src/sim/x.ts': "export function f(state: GameState, item: string): void {\n  const reason = item;\n  notify(state, 'error', msg('menu.needsTool', { tool: reason }));\n}\nexport function g(): void {\n  const reason = 'Thiếu sữa';\n  log(reason);\n}" }],
    ['an allowed declaration', { 'src/sim/staff.ts': "export const ROLE_NAMES = { barista: 'Pha chế' };\nnotify(state, 'success', msg('event.stallAccepted', { name: w.name, role: ROLE_NAMES[w.role] }));" }],
  ];
  for (const [name, files] of FLOW_GOOD) {
    it(`allows (rule 4): ${name}`, () => {
      expect(notifyFlowProblems(files, new Set(Object.keys(FLOW_ALLOWED)))).toEqual([]);
    });
  }
});
