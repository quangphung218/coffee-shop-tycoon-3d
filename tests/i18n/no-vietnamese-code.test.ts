import { describe, expect, it } from 'vitest';
import { fixedVietnameseCalls, usedNames, usesName, vietnameseLiterals, type Hit } from './vietnamese-code';

/**
 * #134: no Vietnamese text in src/ outside the catalogue (src/i18n/**).
 * Comments may be Vietnamese; strings, templates, regular expressions, JSX
 * text and names may not. UI code (src/ui, src/render, src/main.ts) may not
 * fix a string to Vietnamese with formatMessage('vi', …) either, except in a
 * const that src/ never reads (the texts tests compare against).
 */

const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })).map(([path, src]) => [path.replace('../../', ''), src]),
);
const CODE = Object.fromEntries(Object.entries(SOURCES).filter(([file]) => !file.startsWith('src/i18n/')));
const UI_FILE = /^src\/(ui|render)\/|^src\/main\.ts$/;

/**
 * The Vietnamese literals allowed outside the catalogue, each with why: file
 * and the literal exactly as written. One that is gone fails too, so the list
 * cannot keep an entry nobody needs.
 */
const ALLOWED: readonly { file: string; text: string; why: string }[] = [
  { file: 'src/ui/core/format.ts', text: '}đ`', why: 'formatMoney: the Vietnamese money format ("25.000đ"); l10n.ts money() gives "25,000 ₫" in en' },
  { file: 'src/ui/core/format.ts', text: '} tỷ`', why: 'formatMoneyShort: the Vietnamese short form ("16,0 tỷ"); l10n.ts moneyShort() rewrites it in en' },
  { file: 'src/ui/core/l10n.ts', text: '/ tỷ$/', why: 'moneyShort: matches the Vietnamese unit to replace it with "B" in en' },
  { file: 'src/ui/core/loadProgress.ts', text: "'Aa Đang chuẩn bị quán'", why: 'FONT_SAMPLE: glyphs the font loader asks for (latin and vietnamese subsets); never shown' },
];

function allowed(hit: Hit): boolean {
  return ALLOWED.some((a) => a.file === hit.file && a.text === hit.text);
}

describe('#134 no Vietnamese text outside the catalogue', () => {
  it('reads every source file under src/', () => {
    expect(Object.keys(CODE).length).toBeGreaterThan(150);
    expect(Object.keys(SOURCES).some((f) => f.startsWith('src/i18n/'))).toBe(true);
  });

  it('src/ has no Vietnamese literal outside src/i18n/ beyond the allowed list', () => {
    const hits = Object.entries(CODE).flatMap(([file, code]) => vietnameseLiterals(file, code)).filter((h) => !allowed(h));
    expect(hits.map((h) => `${h.file}:${h.line} ${h.text.slice(0, 80)}`)).toEqual([]);
  });

  it('every allowed entry still matches a literal (no stale entry)', () => {
    for (const a of ALLOWED) {
      const hits = vietnameseLiterals(a.file, CODE[a.file] ?? '');
      expect(hits.some((h) => h.text === a.text), `${a.file} ${a.text}`).toBe(true);
    }
  });

  it('UI code fixes no text to Vietnamese except in a const src/ never reads', () => {
    const problems: string[] = [];
    const names = Object.entries(CODE).map(([f, src]) => [f, usedNames(src)] as const);
    for (const [file, code] of Object.entries(CODE)) {
      if (!UI_FILE.test(file)) continue;
      for (const call of fixedVietnameseCalls(file, code)) {
        if (call.constName === null) {
          problems.push(`${file}:${call.line} formatMessage('vi', …) outside a top-level const`);
          continue;
        }
        const readers = names.filter(([, used]) => used.has(call.constName!)).map(([f]) => f);
        if (readers.length > 0) problems.push(`${file}:${call.line} ${call.constName} is read by ${readers.join(', ')}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('#134 the guard catches every way of writing Vietnamese text', () => {
  // Reviewer 20261209-165827 🟠2: five ways Vietnamese reached msg() params past the flow lint. Each holds a literal.
  const BAD: Record<string, string> = {
    'push into an empty array': "const parts: string[] = []; parts.push('Thiếu sữa'); export const reason = parts.join(', ');",
    'assign to a property': "const o = { reason: '' }; o.reason = 'Thiếu sữa'; export const x = { tool: o.reason };",
    'function passed by name': 'function why(i: string) { return `Thiếu ${i}`; } export const s = ["a"].map(why).join(", ");',
    'namespace import': "export const REASON = 'Hết hàng';",
    'callback to a local function': "function each(l: string[], f: (n: string) => void) { l.forEach(f); } each(['a'], (name) => console.log(`Đã mua ${name}`));",
    // Other ways prettier or a hand may write it.
    'plain string': "export const a = 'Cà phê';",
    'double quotes': 'export const a = "Cà phê";',
    'template without a placeholder': 'export const a = `Cà phê`;',
    'template head': 'export const a = (n: number) => `Mở ${n}`;',
    'template middle': 'export const a = (n: number, m: number) => `${n} lên cấp ${m}`;',
    'template tail': 'export const a = (n: number) => `${n} ly cà phê`;',
    'template across lines': 'export const a = (n: number) => `${n}\n  ly cà phê`;',
    'tagged template (String.raw)': 'export const a = String.raw`Cà phê`;',
    'unicode escape in a string': "export const a = '\\u0111\\u1ED3ng';",
    'escape in a template': 'export const a = `\\u0111`;',
    'regular expression': 'export const a = /Mở cửa/;',
    'object key': "export const a = { 'Cà phê': 1 };",
    'name with Vietnamese letters': 'export const giáBán = 1;',
    'as const': "export const a = ['Trà sữa'] as const;",
    'assigned through a variable': "const x = 'Nước cam'; export const a = x;",
    'JSX text': 'export const a = <p>Xin chào</p>;',
  };
  for (const [name, code] of Object.entries(BAD)) {
    it(`catches: ${name}`, () => {
      expect(vietnameseLiterals(name.startsWith('JSX') ? 'probe.tsx' : 'probe.ts', code)).not.toEqual([]);
    });
  }

  const GOOD: Record<string, string> = {
    'line comment': "// Cà phê sữa đá\nexport const a = 'coffee';",
    'block comment': "/* Thiếu sữa */ export const a = 1;",
    'JSDoc': "/** Món: cà phê. */\nexport function f(): string { return 'x'; }",
    'English text': "export const a = `${1} cups of coffee`;",
    'a key into the catalogue': "export const a = t('screens.menu.newGame');",
  };
  for (const [name, code] of Object.entries(GOOD)) {
    it(`lets pass: ${name}`, () => {
      expect(vietnameseLiterals('probe.ts', code)).toEqual([]);
    });
  }

  it('flags formatMessage(\'vi\', …) outside a const, and names the const of one inside', () => {
    expect(fixedVietnameseCalls('p.ts', "function f() { return formatMessage('vi', 'a.b'); }")).toEqual([{ line: 1, constName: null }]);
    expect(fixedVietnameseCalls('p.ts', "export const LABEL = formatMessage('vi', 'a.b');")).toEqual([{ line: 1, constName: 'LABEL' }]);
    expect(fixedVietnameseCalls('p.ts', "export const SAVED = { yes: formatMessage('vi', 'a.b') };")).toEqual([{ line: 1, constName: 'SAVED' }]);
    expect(fixedVietnameseCalls('p.ts', "let x = formatMessage('vi', 'a.b');")).toEqual([{ line: 1, constName: null }]);
    expect(fixedVietnameseCalls('p.ts', "export const TIPS = KEYS.map((k) => formatMessage('vi', k));")).toEqual([{ line: 1, constName: 'TIPS' }]);
    expect(fixedVietnameseCalls('p.ts', "export const f = () => formatMessage('vi', 'a');")).toEqual([{ line: 1, constName: null }]);
    expect(fixedVietnameseCalls('p.ts', "export const A = formatMessage(locale, 'a.b');")).toEqual([]);
  });

  // #134 review 🟠1: the same call written so a name check misses it.
  const FM_BYPASS: Record<string, string> = {
    'alias import': "import { formatMessage as fm } from '../../i18n/format';\nfunction f() { return fm('vi', 'a.b'); }",
    'locale through a const': "const VI = 'vi';\nfunction f() { return formatMessage(VI, 'a.b'); }",
    'locale through two consts': "const A = 'vi';\nconst B = A;\nfunction f() { return formatMessage(B, 'a.b'); }",
    "'vi' as Locale": "function f() { return formatMessage('vi' as Locale, 'a.b'); }",
    "('vi')": "function f() { return formatMessage(('vi'), 'a.b'); }",
    'double quotes': 'function f() { return formatMessage("vi", "a.b"); }',
    'template literal': 'function f() { return formatMessage(`vi`, "a.b"); }',
    'namespace import': "import * as F from '../../i18n/format';\nfunction f() { return F.formatMessage('vi', 'a.b'); }",
    'namespace with an alias': "import * as F from '../../i18n/format';\nimport { formatMessage as fm } from '../../i18n/format';\nfunction f() { return F.formatMessage('vi', 'a.b') + fm('vi', 'c'); }",
  };
  for (const [name, code] of Object.entries(FM_BYPASS)) {
    it(`flags formatMessage('vi', …) written as: ${name}`, () => {
      expect(fixedVietnameseCalls('p.ts', code).length).toBeGreaterThan(0);
    });
  }

  it('leaves a locale that is not fixed alone', () => {
    expect(fixedVietnameseCalls('p.ts', "import { formatMessage as fm } from 'x';\nfunction f(l: Locale) { return fm(l, 'a'); }")).toEqual([]);
    expect(fixedVietnameseCalls('p.ts', "let VI = 'vi';\nfunction f() { return formatMessage(VI, 'a'); }")).toEqual([]);
    expect(fixedVietnameseCalls('p.ts', "const EN = 'en';\nfunction f() { return formatMessage(EN, 'a'); }")).toEqual([]);
  });

  it('reads names a const holds', () => {
    expect(usesName("export const A = formatMessage('vi', 'a');\nh('b', { text: A });", 'A')).toBe(true);
    expect(usesName("export const A = formatMessage('vi', 'a');", 'A')).toBe(false);
    expect(usesName("export { A } from './x';", 'A')).toBe(false);
    expect(usesName("import { A } from './x';\nshow(A);", 'A')).toBe(true);
  });
});
