// Which parts of check-layout.mjs measure what a changed file draws: `npm run
// layout -- --changed` runs only those, about a minute instead of the whole
// suite. CI always runs every part, so a missing name here costs time, not a bug.
import { execFileSync } from 'node:child_process';

/** The files whose change makes CI run the suite (.github/workflows/check.yml greps for the same). */
export const UI_FILES = /^(src\/ui\/|src\/i18n\/|index\.html$|scripts\/check-layout\.mjs$|scripts\/lib\/)/;

/** Everything that opens a panel of the dock. */
const PANEL_PARTS = ['day', 'prep', 'p25', 'p27', 'styles', 'challenge', 'event:decision', 'street', 'small:panels', 'hire', 'rail', 'guests:gift'];
/** The HUD, the dock, and the parts that measure a toast against them. */
const HUD_PARTS = ['hud', 'event', 'day', 'rail', 'small', 'landscape:hud', 'landscape:dock', 'hire', 'guests:gift'];
const REPORT_PARTS = ['report', 'consent', 'p25', 'landscape:report', 'day', 'guests:report', 'street'];
const MENU_PARTS = ['menu', 'update', 'small:touch'];
const SETTINGS_PARTS = ['menu', 'update', 'consent:dock', 'small:touch', 'lost'];
const TASKS_PARTS = ['prep', 'p27', 'challenge', 'event:decision', 'day', 'street', 'guests:gift', 'small:panels', 'hire'];
const WEEK_END_PARTS = ['landscape:report', 'street'];

/**
 * File pattern → LAYOUT_ONLY names; the first that matches counts. A UI file
 * none matches (tokens.css, ui.css, core/, index.html, the script itself) may
 * change any screen: every part. What another screen draws with has the parts of
 * that screen too: tests/scripts/layout-parts.test.ts compares with the imports.
 */
export const PARTS_OF = [
  [/^src\/ui\/report\/savedText\.ts$|^src\/ui\/core\/guestNames\.ts$/, [...TASKS_PARTS, ...REPORT_PARTS, 'guests']],
  [/^src\/ui\/weekGoal\.ts$/, [...TASKS_PARTS, ...REPORT_PARTS]],
  [/^src\/ui\/report\/|^src\/i18n\/(vi|en)\/report\.ts$/, REPORT_PARTS],
  [/^src\/ui\/hud\/guestTags\.ts$/, ['guests']],
  [/^src\/ui\/hud\/(hireTip|serveHints|serveNext|carryHint)\.ts$/, ['hire', 'rail']],
  [/^src\/ui\/hud\/|^src\/i18n\/(vi|en)\/hud\.ts$/, HUD_PARTS],
  [/^src\/ui\/panels\/tasks\.ts$|^src\/i18n\/(vi|en)\/panels\/tasks\.ts$/, TASKS_PARTS],
  [/^src\/ui\/panels\/inventory\.ts$/, ['prep', 'day', 'hire', 'street', 'small:panels', 'rail']],
  [/^src\/ui\/panels\/menu\.ts$/, ['p25', 'day', 'event:decision', 'street', 'small:panels', 'reset']],
  [/^src\/ui\/panels\/staff\.ts$/, ['p27', 'day', 'hire', 'street', 'reset']],
  [/^src\/ui\/panels\/upgrades\.ts$/, ['p27', 'day', 'small:panels']],
  [/^src\/ui\/panels\/styles\.ts$/, ['styles', 'day', 'rail']],
  [/^src\/ui\/seasonHints\.ts$/, ['styles', 'day', 'rail', ...WEEK_END_PARTS]],
  [/^src\/ui\/panels\/marketing\.ts$/, ['day', 'rail']],
  [/^src\/ui\/panels\/street\.ts$|^src\/i18n\/(vi|en)\/street\.ts$|^src\/i18n\/viStreet\.ts$/, ['street']],
  [/^src\/ui\/core\/streetText\.ts$/, ['street', ...WEEK_END_PARTS]],
  [/^src\/ui\/panels\/widgets\.ts$/, [...PANEL_PARTS, ...REPORT_PARTS, 'reset']],
  [/^src\/ui\/panels\/|^src\/i18n\/(vi|en)\/panels(\/shop)?\.ts$/, PANEL_PARTS],
  [/^src\/ui\/screens\/(loadGame|newGame)\.ts$|^src\/i18n\/(vi|en)\/loadGame\.ts$|^src\/ui\/core\/qr\.ts$/, ['menu']],
  [/^src\/ui\/screens\/(mainMenu|menuShell)\.ts$|^src\/ui\/core\/bulbs\.ts$/, MENU_PARTS],
  [/^src\/ui\/screens\/(settings|pause)\.ts$|^src\/ui\/core\/(overwrite|deliveryLine)\.ts$/, SETTINGS_PARTS],
  [/^src\/ui\/screens\/weekEnd\.ts$/, WEEK_END_PARTS],
  [/^src\/ui\/screens\/sceneLost\.ts$/, ['lost']],
  [/^src\/ui\/screens\/delivery\.ts$|^src\/ui\/core\/(appUpdate|playerNotes)\.ts$/, ['update']],
  [/^src\/ui\/highExpiry\.ts$/, ['reset', ...TASKS_PARTS, ...WEEK_END_PARTS]],
];

/** LAYOUT_ONLY names for the changed `files`: [] when none is a UI file, undefined (every part) when one may change any screen. */
export function partsFor(files) {
  const ui = files.filter((f) => UI_FILES.test(f));
  const lists = ui.map((f) => PARTS_OF.find(([pattern]) => pattern.test(f))?.[1]);
  if (lists.includes(undefined)) return undefined;
  return [...new Set(lists.flat())];
}

/**
 * The language to measure the changed `files` in: English when only English
 * texts changed, else Vietnamese. `both`: texts of both changed, so the other
 * language needs a run of its own.
 */
export function localeFor(files) {
  const [vi, en] = ['vi', 'en'].map((l) => files.some((f) => new RegExp(`^src/i18n/${l}(\\.ts$|/|[A-Z])`).test(f)));
  return { locale: en && !vi ? 'en' : 'vi', both: vi && en };
}

/** The files that differ from the merge base with `base`, committed or not, new ones included. */
export function changedFiles(root, base = 'origin/main') {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const [from] = git('merge-base', base, 'HEAD');
  return [...new Set([...git('diff', '--name-only', from), ...git('ls-files', '--others', '--exclude-standard')])];
}
