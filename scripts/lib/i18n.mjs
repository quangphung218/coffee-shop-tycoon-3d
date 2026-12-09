/**
 * The string catalogue (#134) for scripts that click or read the game's
 * labels: src/i18n/format.ts loaded through vite, so a script finds a button
 * by its text in the language the page runs in.
 */
export async function loadCatalogue(root) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    return await vite.ssrLoadModule('/src/i18n/format.ts');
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
