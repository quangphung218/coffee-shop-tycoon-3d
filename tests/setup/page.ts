import { setLocale } from '../../src/ui/core/i18n';

/**
 * Setup file of the tests that share modules (projects.ts), run before each
 * file. They also share the page of jsdom: this empties it, so a file never
 * reads the screen, the storage or the language of the one before. <head>
 * stays, because a module adds its styles there once, when it loads.
 */
setLocale('vi');
if (typeof document !== 'undefined') {
  document.body.replaceChildren();
  for (const el of [document.documentElement, document.body]) for (const { name } of [...el.attributes]) el.removeAttribute(name);
  document.title = '';
  localStorage.clear();
  sessionStorage.clear();
}
