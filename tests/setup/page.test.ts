// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { setLocale } from '../../src/ui/core/i18n';

/** page.ts runs before each file that shares modules: what the file before left on the page is gone. */
it('empties the page, the storage and the language', async () => {
  document.body.innerHTML = '<div id="ui">Báo cáo</div>';
  document.body.className = 'is-night';
  document.documentElement.dataset.textSize = 'large';
  document.title = 'Quán cũ';
  document.head.append(document.createElement('style'));
  localStorage.setItem('cst3d:save', '1');
  sessionStorage.setItem('mark', '1');
  setLocale('en');

  // './page' may be loaded already in this worker: this runs it again, with the same i18n module.
  await import('./page');

  expect(document.body.childNodes).toHaveLength(0);
  expect([...document.body.attributes, ...document.documentElement.attributes]).toEqual([]);
  expect(document.title).toBe('');
  expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
  expect(document.head.querySelector('style')).not.toBeNull();
  expect((await import('../../src/ui/core/i18n')).currentLocale()).toBe('vi');
});
