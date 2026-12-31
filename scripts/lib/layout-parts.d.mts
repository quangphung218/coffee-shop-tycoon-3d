export const UI_FILES: RegExp;
export const PARTS_OF: readonly (readonly [RegExp, readonly string[]])[];
export function partsFor(files: readonly string[]): string[] | undefined;
export function changedFiles(root: string, base?: string): string[];
