export function nameInTests(file: string): string;
export function nearTests(changed: readonly string[], tests: ReadonlyMap<string, string>): { run: string[]; skipped: string[] };
