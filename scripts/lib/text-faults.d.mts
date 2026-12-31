/** Runs in the page (#243): text cut in a word, text past the box drawn around it, text on other text or an icon. */
export function textFaults(args: { root: string; eps: number }): { out: string[]; count: number };
/** LAYOUT_LETTER_SPACING: adds `spacing` to all text of every context `browser` opens. */
export function spaceLetters(browser: { newContext(options?: unknown): Promise<unknown> }, spacing: string): void;
export function linuxWidths(): void;
