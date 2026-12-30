import type { Locale } from '../../i18n/format';

/*
 * What players see in each version (#265). People write src/data/player-notes.json;
 * the build puts the last versions into sw.js, and the page of an older build
 * asks the waiting worker for them (appUpdate.ts notes()). The file itself is
 * never in the bundle.
 */

/** Lines the notice shows. */
export const NOTES_SHOWN = 3;

/** [major, minor, patch]; "next" (not released yet) is above every version; null for anything else. */
function parts(version: unknown): number[] | null {
  if (version === 'next') return [Number.MAX_SAFE_INTEGER];
  const m = typeof version === 'string' ? /^(\d+)\.(\d+)\.(\d+)$/.exec(version) : null;
  return m ? m.slice(1).map(Number) : null;
}

/** Above 0 when `a` is the newer one. */
function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The NOTES_SHOWN newest lines about versions after `from`, in `locale`.
 * `answer` comes from the worker of another build: whatever does not read as
 * notes is left out.
 */
export function newestLines(answer: unknown, from: string, locale: Locale): string[] {
  const mine = parts(from);
  if (!mine || !Array.isArray(answer)) return [];
  return (answer as (Record<string, unknown> | null)[])
    .map((note) => ({ at: parts(note?.version), lines: note?.[locale] }))
    .filter((n): n is { at: number[]; lines: unknown[] } => n.at !== null && compare(n.at, mine) > 0 && Array.isArray(n.lines))
    .sort((a, b) => compare(b.at, a.at))
    .flatMap((n) => n.lines.filter((line): line is string => typeof line === 'string' && line !== ''))
    .slice(0, NOTES_SHOWN);
}
