import type { Browser } from 'playwright';

/** A Playwright Browser with the WebGL renderer it reported at launch. */
export interface GpuBrowser extends Browser {
  gpu: string;
  softwareGl: boolean;
}

export interface LaunchOptions {
  headless?: boolean;
  args?: readonly string[];
  ignoreDefaultArgs?: readonly string[];
  requireGpu?: boolean;
  log?: (line: string) => void;
}

export const BROWSER_ARGS: readonly string[];
export const DEFAULT_LOCALE: string;
export function defaultLocale<B extends Pick<Browser, 'newContext' | 'newPage'>>(browser: B): B;
export function findChrome(): string | null;
export function gpuName(browser: Browser): Promise<string>;
export function isSoftwareGl(gpu: string): boolean;
export function launchBrowser(options?: LaunchOptions): Promise<GpuBrowser>;
export function noDraw(): void;
export function skipDrawing(browser: Pick<Browser, 'newContext'>): void;
