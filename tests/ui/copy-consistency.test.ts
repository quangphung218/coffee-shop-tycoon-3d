import { describe, expect, it } from 'vitest';

// One word per thing in the player-facing Vietnamese text (#94). Scans every
// string literal in src/ui and src/sim and the text of index.html (comments are left
// out: they are English notes for developers) and fails on the forms that
// were replaced:
//   - the next-day action is "Sang ngày mới" (like "Sang tuần 2"), never "Ngày tiếp theo";
//   - the start screen is "Màn hình chính": not "Main Menu", not "Menu chính"
//     (the dock's "Menu" is the drinks menu);
//   - new-style tone marks: "xoá", "khoá", "huỷ", "hoạ", "tuỳ", "hoà", "toà", "khoẻ";
//   - a save place is "Ô lưu N" / "ô lưu", never "Slot" or "slot";
//   - the upgrade share a week's profit pays is "trừ dần tiền nâng cấp", never
//     "khấu hao", "Nâng cấp … gánh" or "trừ tiền nâng cấp" (UX-511);
//   - a button back to the start screen is "Về màn hình chính", never "Về menu" (UX-511).
//   - the drink-making role is "Pha chế" (Nhân viên, Việc), never "barista" (UX-515).

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { withFileTypes: true }): Dirent[];
};

function tsFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = `${dir}/${d.name}`;
    if (d.isDirectory()) return tsFiles(path);
    return d.name.endsWith('.ts') ? [path] : [];
  });
}

interface Literal {
  line: number;
  text: string;
}

/**
 * The string literals of a TS source ('…', "…", `…` with each ${…} part
 * replaced by "${}"), skipping // and /* comments. Regex literals are rare in src and
 * hold no Vietnamese, so they are not told apart from division.
 */
function stringLiterals(src: string): Literal[] {
  const out: Literal[] = [];
  let line = 1;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      for (; i < stop; i++) if (src[i] === '\n') line++;
    } else if (c === "'" || c === '"' || c === '`') {
      const start = line;
      let text = '';
      i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') {
          text += src[i + 1] ?? '';
          i += 2;
          continue;
        }
        if (c === '`' && src[i] === '$' && src[i + 1] === '{') {
          // ${…} is code (slot.day, slotLabel(…)): keep a marker, not its words.
          let depth = 0;
          i++;
          do {
            if (src[i] === '{') depth++;
            else if (src[i] === '}') depth--;
            else if (src[i] === '\n') line++;
            i++;
          } while (i < src.length && depth > 0);
          text += '${}';
          continue;
        }
        if (src[i] === '\n') line++;
        text += src[i];
        i++;
      }
      i++;
      out.push({ line: start, text });
    } else {
      i++;
    }
  }
  return out;
}

/** The visible text of an HTML page: no comments, no tags, no <style>/<script> bodies. */
function htmlText(html: string): Literal[] {
  const lines = html.split('\n');
  const out: Literal[] = [];
  let skip = false;
  lines.forEach((raw, i) => {
    let s = raw.replace(/<!--.*?-->/g, '');
    if (/<(style|script)\b/.test(s)) skip = true;
    if (!skip) {
      // Attribute values players see or hear (meta description, og:*, labels) count as text too.
      const attrs = [...s.matchAll(/\b(?:content|aria-label|title|alt)="([^"]*)"/g)].map((m) => m[1]);
      out.push({ line: i + 1, text: [s.replace(/<[^>]*>/g, ' '), ...attrs].join(' ') });
    }
    if (/<\/(style|script)>/.test(s)) skip = false;
  });
  return out;
}

const NON_ASCII = /[^\x00-\x7f]/;

/** [rule, test] pairs; each test gets one literal's text. */
const RULES: [string, (text: string) => boolean][] = [
  ['"Ngày tiếp theo" → "Sang ngày mới"', (t) => /Ngày tiếp theo/i.test(t)],
  ['"Main Menu" → "Màn hình chính"', (t) => /Main Menu/i.test(t)],
  ['"Menu chính" → "Màn hình chính"', (t) => /Menu chính/i.test(t)],
  // Old style puts the mark on o/u of a final oa, oe, uy: xóa, khỏe, hủy.
  ['dấu kiểu cũ (xóa, khóa, hủy…) → kiểu mới (xoá, khoá, huỷ…)', (t) => /(?:[óòỏõọ][ae]|[úùủũụ]y)(?!\p{L})/iu.test(t)],
  ['"Slot" → "Ô lưu"', (t) => /\bSlot\b/.test(t)],
  // Lower-case "slot" is also a code word (data-slot, 'slot'); only text with Vietnamese letters counts.
  ['"slot" → "ô lưu"', (t) => NON_ASCII.test(t) && /\bslot\b/.test(t)],
  ['"khấu hao" → "trừ dần tiền nâng cấp"', (t) => /khấu\s+hao/iu.test(t)],
  // "gánh" alone is a word of the regulars' stories (gánh hàng rong); only next to "nâng cấp" is it the charge.
  ['"Nâng cấp … gánh" → "trừ dần tiền nâng cấp"', (t) => /nâng\s+cấp[^.!?]{0,40}gánh|gánh[^.!?]{0,20}nâng\s+cấp/iu.test(t)],
  ['"trừ tiền nâng cấp" → "trừ dần tiền nâng cấp"', (t) => /trừ\s+tiền\s+nâng\s+cấp/iu.test(t)],
  ['"Về menu" → "Về màn hình chính"', (t) => /Về\s+menu(?!\p{L})/iu.test(t)],
  // "barista" is also a code word (role id, hire_barista); only text with Vietnamese letters counts.
  ['"barista" → "Pha chế"', (t) => NON_ASCII.test(t) && /barista/i.test(t)],
];

function violations(file: string, literals: Literal[]): string[] {
  return literals.flatMap(({ line, text }) => {
    return RULES.filter(([, bad]) => bad(text)).map(([rule]) => `${file}:${line}: ${rule}: ${text.trim().slice(0, 120)}`);
  });
}

describe('player-facing copy uses one word per thing (#94)', () => {
  it('no string in src (but the dev icon studio) or index.html uses a replaced form', () => {
    // All of src except src/icon-studio, a dev-only tool that players never see.
    const files = tsFiles('src').filter((f) => !f.startsWith('src/icon-studio/'));
    // Guards against a filter change that silently scans nothing.
    expect(files.length).toBeGreaterThan(100);
    const found = [
      ...files.flatMap((f) => violations(f, stringLiterals(fs.readFileSync(f, 'utf8')))),
      ...violations('index.html', htmlText(fs.readFileSync('index.html', 'utf8'))),
    ];
    expect(found).toEqual([]);
  });

  // The scanner must catch every way the old forms can be written, and skip comments.
  it.each([
    ["h('span', { text: 'Ngày tiếp theo' })", 0],
    ['footLabel(b, "i-next-day", "Ngày tiếp theo");', 0],
    ['const t = `Về Main Menu`;', 1],
    ["attrs: { 'aria-label': 'Menu chính' }", 2],
    ["'Xóa vĩnh viễn'", 3],
    ['`Xóa ${label}? Không hoàn tác được.`', 3],
    ["'Mở khóa ở Cấp 2'", 3],
    ["text: 'Hủy'", 3],
    ["'Chất lượng đồ họa'", 3],
    ["'Hòa vốn'", 3],
    ["'giờ đã chạy nhảy khỏe mạnh'", 3],
    ['`Slot ${slot}`', 4],
    ["'Xoá một slot trong Tải game'", 5],
    ["'Lưu vào\\\n slot 1'", 5],
    ['`Đã lưu vào slot ${n}`', 5],
    ["`Lãi các ngày ${a} − khấu hao nâng cấp ${b}`", 6],
    ["'Khấu hao'", 6],
    ["'khấu\\\n hao'", 6],
    ['`Nâng cấp tuần này gánh: ${x}`', 7],
    ["'Quán gánh tiền nâng cấp'", 7],
    ["'Lãi các ngày trừ tiền nâng cấp chia đều'", 8],
    ["h('button', {}, icon('i-home'), 'Về menu')", 9],
    ['"Về Menu"', 9],
    ["'Khách chờ lâu: tuyển barista để pha nhanh hơn.'", 10],
    ['`${n} khách bỏ về vì chờ lâu: tuyển Barista`', 10],
  ])('flags %s', (src, rule) => {
    const hits = stringLiterals(src).flatMap(({ text }) => RULES.filter(([, bad]) => bad(text)).map(([name]) => name));
    expect(hits).toContain(RULES[rule as number]![0]);
  });

  it.each([
    "// Main Menu → Ngày tiếp theo, xóa Slot 1",
    '/* Hủy khóa Menu chính */',
    "'slot slot-broken'",
    "{ 'data-slot': slot }",
    "'Xoá ô lưu 1'",
    "'Mở khoá đồng phục'",
    "'Sang ngày mới'",
    "'Về màn hình chính'",
    "'Trừ dần tiền nâng cấp tuần này'",
    "'kể về những gánh hàng rong buổi sớm'",
    "'Hoàn tác'",
    "'Nhà toà soạn'",
    "'Quý khách'",
    "'Huyền'",
    '`${slotLabel(x.slot)} · Ngày ${x.day}`',
    '`Ngày ${s.slot ? `${a}` : \'\'}`',
    "{ kind: 'hire_barista' }",
    "'Tuyển Pha chế'",
  ])('lets %s through', (src) => {
    const hits = stringLiterals(src).flatMap(({ text }) => RULES.filter(([, bad]) => bad(text)).map(([name]) => name));
    expect(hits).toEqual([]);
  });
});
