export const UI_FILES: RegExp;
export const PARTS_OF: readonly (readonly [RegExp, readonly string[]])[];
export function partsFor(files: readonly string[]): string[] | undefined;
export function changedFiles(root: string, base?: string): string[];
/** The language to measure the changed files in; both: the other language needs its own run. */
export function localeFor(files: readonly string[]): { locale: 'vi' | 'en'; both: boolean };
