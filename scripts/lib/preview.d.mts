/** True when `html` (the page the port answered) is `distDir`/index.html. */
export function isOwnBuild(html: string, distDir: string): boolean;
/** The error for a port that serves another build; `env` names the variable that picks the port. */
export function foreignBuildError(port: number, env: string): Error;
export function withPreview<B extends { close(): Promise<void> }, R>(serve: () => Promise<{ kill(): unknown } | null>, open: () => Promise<B>, use: (browser: B) => Promise<R>): Promise<R>;
