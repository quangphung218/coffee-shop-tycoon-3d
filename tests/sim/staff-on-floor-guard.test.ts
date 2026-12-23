import { describe, expect, it } from 'vitest';

/**
 * #153 review 🔴1: the festival stall worker (#133) is out of the shop all day.
 * Code that asks "does the shop have someone in role X" reads staffOnFloor,
 * not state.staff.
 *
 * The guard works on the token, not on the call chain (#153 review 2 🟠1): every
 * code line in src/sim that reads the staff list (`state.staff`, `x?.staff`,
 * a chain broken before `.staff`, `['staff']`, `{ staff } =`) must be one of
 * the ALLOWED lines below, each with its reason. A spread, a for…of, `.length`
 * or a new copy of an allowed line is an offender until someone adds it here
 * with a reason. Read staffOnFloor instead when the line asks about roles.
 */

/** Every src/sim source, keyed by repo-relative path. */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../src/sim/**/*.ts', { query: '?raw', import: 'default', eager: true })).map(([path, src]) => [
    path.replace(/^(\.\.\/)+/, ''),
    src,
  ]),
);

/** [file, code line as written (trimmed), why it reads the whole team]. A line that occurs twice is listed twice. */
const ALLOWED: readonly (readonly [string, string, string])[] = [
  ['src/sim/dayEvents.ts', 'return state.staff.at(-1) ?? null;', 'stallWorker picks who goes to the stall from the whole team'],
  ['src/sim/dayEvents.ts', 'return state.staff.filter((m) => !isAtStall(state, m));', 'staffOnFloor itself'],
  ['src/sim/dayEvents.ts', 'if (!state.staff.some((m) => m.id === r.stallStaffId)) return null;', 'by id (stallCupsLeft): is the stall worker still hired'],
  ['src/sim/dayEvents.ts', 'if (!state.staff.some((m) => m.id === r.stallStaffId)) return;', 'by id: is the stall worker still hired'],
  ['src/sim/economy.ts', 'return Math.round(state.staff.reduce((s, member) => s + member.wagePerDay, 0) * wageMult(state));', 'the stall worker is paid too'],
  ['src/sim/orders.ts', 'return state.staff.some((s) => s.id !== worker && s.task?.kind === kind && s.task.targetId === targetId);', 'by task: the stall worker has none (findJob)'],
  ['src/sim/week.ts', 'trainingLevels: state.staff.reduce((s, m) => s + Math.max(0, (m.level ?? 1) - 1), 0),', 'levels, not roles'],
  ['src/sim/retention.ts', 'return state.staff.filter((s) => (s.level ?? 1) >= STAFF_MASTER_LEVEL).length;', 'levels, not roles'],
  ['src/sim/staffGrowth.ts', 'const member = state.staff.find((s) => s.id === staffId);', 'by id'],
  ['src/sim/staffGrowth.ts', 'const member = state.staff.find((s) => s.id === staffId)!;', 'by id'],
  ['src/sim/staff.ts', 'if (state.staff.length >= cap) {', 'the hire cap counts the whole team'],
  ['src/sim/staff.ts', 'state.staff.push(member);', 'hiring'],
  ['src/sim/staff.ts', 'const member = state.staff.find((s) => s.id === staffId);', 'by id (fire)'],
  ['src/sim/staff.ts', 'state.staff = state.staff.filter((s) => s.id !== staffId);', 'by id (fire)'],
  ['src/sim/staff.ts', 'const member = state.staff.find((s) => s.id === staffId);', 'by id (set role)'],
  ['src/sim/staff.ts', 'for (const member of [...state.staff].sort((a, b) => a.id - b.id)) {', 'standing spots for everyone drawn in the shop'],
  ['src/sim/staff.ts', 'for (const member of state.staff) member.pos = spots.get(member.id) ?? member.pos;', 'positions'],
  ['src/sim/staff.ts', 'for (const member of state.staff) {', 'updateStaff: the stall worker gets no job (findJob)'],
  ['src/sim/staff.ts', 'for (const member of state.staff) {', 'clearStaffTasks: clears everyone'],
  ['src/sim/report.ts', 'return state.staff.filter((s) => s.role === role).length;', 'countRole: suggestions are for tomorrow, the stall worker is back then'],
  ['src/sim/report.ts', 'return state.staff.length < maxStaff(state);', 'hasRoom: the team size, the stall worker counts'],
  ['src/sim/report.ts', 'const size = state.staff.length + 1;', 'plansSecondBarista: the team tomorrow, the stall worker is back then'],
  ['src/sim/report.ts', 'if (!report || report.staffCount === undefined || state.staff.length > report.staffCount) return null;', 'tipHireRole: the team size, the stall worker counts'],
  ['src/sim/report.ts', 'staffCount: state.staff.length,', 'buildDailyReport: the team size, the stall worker counts'],
  ['src/sim/insights.ts', 'const roles = state.staff.map((s) => s.role);', 'baristaBottleneck: the team to hire for; the next line reads staffOnFloor for who worked today'],
  ['src/sim/insights.ts', "const hasBarista = state.staff.some((s) => s.role === 'barista');", 'the advice names a role to hire: the stall worker is still on the team'],
  ['src/sim/customers.ts', 'const firstDay = state.day === 1 && state.staff.length === 0 ? FIRST_DAY_SOLO_ARRIVALS : 1;', 'day 1 with no one hired; day 1 has no stall'],
  ['src/sim/skip.ts', "if (state.day === 1 && state.staff.length === 0) return msg('skip.dayOneSelfServe');", 'day 1 with no one hired, as customers.ts; not a role'],
  ['src/sim/index.ts', 'for (const actor of [...state.customers, ...state.staff]) {', 'positions'],
];

/** Source without comments; strings keep their place, newlines stay (line numbers hold). */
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
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, '');
      i = stop;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const STAFF_TOKEN = /\.\s*staff\b|\[\s*(['"`])staff\1\s*\]/;
/** `{ staff } = state`, `{ day, staff: team } = state`, over lines too. */
const STAFF_DESTRUCTURE = /\{[^{}]*\bstaff\b[^{}]*\}\s*=[^=>]/g;

/** Code lines of `src` that read the staff list: [line number, trimmed text]. */
function staffReads(src: string): [number, string][] {
  const code = stripComments(src);
  const lines = code.split('\n');
  const hits = new Set<number>();
  lines.forEach((line, i) => {
    if (STAFF_TOKEN.test(line)) hits.add(i);
  });
  for (const m of code.matchAll(STAFF_DESTRUCTURE)) {
    const at = m.index + m[0].search(/\bstaff\b/);
    hits.add(code.slice(0, at).split('\n').length - 1);
  }
  return [...hits].sort((a, b) => a - b).map((i) => [i + 1, lines[i]!.trim()]);
}

/** Offenders (file:line: text) and allowed entries no line used, for these sources. */
function check(sources: Record<string, string>): { offenders: string[]; unused: string[] } {
  const left = ALLOWED.map((a) => [...a] as [string, string, string]);
  const offenders: string[] = [];
  for (const [file, src] of Object.entries(sources)) {
    for (const [line, text] of staffReads(src)) {
      const k = left.findIndex(([f, t]) => f === file && t === text);
      if (k >= 0) left.splice(k, 1);
      else offenders.push(`${file}:${line}: ${text}`);
    }
  }
  return { offenders, unused: left.map(([f, t]) => `${f}: ${t}`) };
}

describe('staffOnFloor guard', () => {
  it('reads the staff list in src/sim only on the allowed lines; roles in the shop go through staffOnFloor', () => {
    expect(check(SOURCES).offenders).toEqual([]);
  });

  it('uses every allowed line (the list stays current)', () => {
    expect(Object.keys(SOURCES)).toContain('src/sim/dayEvents.ts');
    expect(check(SOURCES).unused).toEqual([]);
  });

  /** SOURCES with `file` changed by `edit`; the edit must change something. */
  function mutate(file: string, edit: (src: string) => string): Record<string, string> {
    const src = SOURCES[file]!;
    const next = edit(src);
    expect(next, `${file}: the mutation found its place`).not.toBe(src);
    return { ...SOURCES, [file]: next };
  }

  const AUTO_ASSIGN = /export function autoAssignRoles\(state: GameState\): void \{\n/;
  // Each way of writing a role read that a formatter or a person could produce.
  const BAD: [string, string, (src: string) => string][] = [
    ['spread and length (the original 🔴1)', 'src/sim/staff.ts', (s) => s.replace(AUTO_ASSIGN, (m) => `${m}  const team = [...state.staff].sort((a, b) => a.id - b.id);\n  if (state.staff.length === 0) return;\n`)],
    ['spread into a variable', 'src/sim/marketing.ts', (s) => `${s}\nexport function marketers(state: GameState) {\n  const all = [...state.staff];\n  return all.filter((m) => m.role === 'marketing');\n}\n`],
    ['for…of over the list', 'src/sim/dayEvents.ts', (s) => `${s}\nexport function noServer(state: GameState) {\n  for (const s of state.staff) if (s.role === 'server') return false;\n  return true;\n}\n`],
    ['a copy of an allowed for…of line', 'src/sim/staff.ts', (s) => `${s}\nexport function servers(state: GameState) {\n  for (const member of state.staff) {\n    if (member.role === 'server') return true;\n  }\n  return false;\n}\n`],
    ['chain broken before .staff', 'src/sim/dayEvents.ts', (s) => `${s}\nexport const anyCleaner = (state: GameState) =>\n  state\n    .staff.some((m) => m.role === 'cleaner');\n`],
    ['optional chain', 'src/sim/dayEvents.ts', (s) => `${s}\nexport const anyCleaner = (state?: GameState) => state?.staff.some((m) => m.role === 'cleaner');\n`],
    ['bracket access', 'src/sim/dayEvents.ts', (s) => `${s}\nexport const anyCleaner = (state: GameState) => state['staff'].some((m) => m.role === 'cleaner');\n`],
    ['destructuring', 'src/sim/dayEvents.ts', (s) => `${s}\nexport function anyCleaner(state: GameState) {\n  const { staff } = state;\n  return staff.some((m) => m.role === 'cleaner');\n}\n`],
    ['destructuring over lines, renamed', 'src/sim/dayEvents.ts', (s) => `${s}\nexport function anyCleaner(state: GameState) {\n  const {\n    day,\n    staff: team,\n  } = state;\n  return day > 0 && team.some((m) => m.role === 'cleaner');\n}\n`],
    ['an allowed line in another file', 'src/sim/skip.ts', (s) => `${s}\nexport function hasRole(state: GameState, role: string): boolean {\n  return state.staff.some((s) => s.role === role);\n}\n`],
  ];
  for (const [name, file, edit] of BAD) {
    it(`catches: ${name}`, () => {
      expect(check(mutate(file, edit)).offenders).not.toEqual([]);
    });
  }

  it('reports an allowed line that the code no longer has', () => {
    const sources = mutate('src/sim/economy.ts', (s) => s.replace('state.staff.reduce((s, member) => s + member.wagePerDay, 0)', 'staffWages(state)'));
    expect(check(sources).unused).toEqual(['src/sim/economy.ts: return Math.round(state.staff.reduce((s, member) => s + member.wagePerDay, 0) * wageMult(state));']);
  });

  it('does not count a comment or a name that only starts with staff', () => {
    const sources = mutate('src/sim/dayEvents.ts', (s) => `${s}\n// state.staff.some((m) => m.role === 'x')\n/* [...state.staff] */\nexport const n = (state: GameState) => staffOnFloor(state).length + state.today.staffNote;\n`);
    expect(check(sources).offenders).toEqual([]);
  });
});
