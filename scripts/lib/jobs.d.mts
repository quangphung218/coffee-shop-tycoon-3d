export interface JobRow {
  viewport: string;
  screen: string;
  pass: boolean;
  detail: string;
  fails: string[];
  notes?: string[];
}
export interface JobOut {
  log(line: string): void;
  error(line: string): void;
}
export interface JobRows {
  overflow: JobRow[];
  shift: JobRow[];
}
export interface Job<C = object> {
  name: string;
  run(ctx: C & JobRows & { out: JobOut }): Promise<void>;
}
export function jobLimit(value: string | undefined, fallback?: number): number;
export function partOf(name: string): string;
export function pickJobs<J extends { name: string }>(jobs: readonly J[], only: readonly string[] | undefined): J[];
export function runJobs<C = object>(jobs: readonly Job<C>[], options?: { limit?: number; ctx?: C; print?: JobOut }): Promise<JobRows>;
