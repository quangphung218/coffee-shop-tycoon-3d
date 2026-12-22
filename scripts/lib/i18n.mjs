/**
 * The string catalogue (#134) for scripts that click or read the game's
 * labels: src/i18n/format.ts loaded through vite, so a script finds a button
 * by its text in the language the page runs in.
 */
export async function loadCatalogue(root) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    const format = await vite.ssrLoadModule('/src/i18n/format.ts');
    // English loads on demand (#191); without it formatMessage('en') answers in Vietnamese.
    await format.loadLocale('en');
    return format;
  } finally {
    await vite.close();
  }
}

/**
 * A RegExp source that matches catalogue string `key` in `locale`, each param
 * given in `params` as a RegExp source (`{ n: '\\d+' }`); the rest of the
 * text is matched literally.
 */
export function catalogueRegex(formatMessage, locale, key, params = {}) {
  const marks = new Map();
  const filled = {};
  let i = 0;
  for (const [name, source] of Object.entries(params)) {
    const mark = `\u0001${i++}\u0001`;
    marks.set(mark, source);
    filled[name] = mark;
  }
  let out = formatMessage(locale, key, filled).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [mark, source] of marks) out = out.split(mark).join(source);
  return out;
}

/**
 * True when `text` is catalogue string `key` in `locale` for some whole
 * numbers of the params named in `ranges` (`{ n: [0, 60] }`), the other
 * params given in `fixed`. Works for plural strings, which catalogueRegex
 * cannot turn into a RegExp.
 */
export function matchesCatalogue(formatMessage, locale, key, text, ranges, fixed = {}) {
  const names = Object.keys(ranges);
  const tryFrom = (i, params) => {
    if (i === names.length) return formatMessage(locale, key, params) === text;
    const [lo, hi] = ranges[names[i]];
    for (let v = lo; v <= hi; v++) if (tryFrom(i + 1, { ...params, [names[i]]: v })) return true;
    return false;
  };
  return tryFrom(0, { ...fixed });
}

/** The number in `text`'s first run of digits, or null. */
export function firstNumber(text) {
  const m = /\d+/.exec(text ?? '');
  return m ? Number(m[0]) : null;
}
