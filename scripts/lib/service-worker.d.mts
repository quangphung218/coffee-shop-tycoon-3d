/** [path from the scope ('' is the page), 'sha256-…']. */
export type PrecacheFile = [string, string];

/** What players see in one version; 'next' until the release. */
export interface VersionNotes {
  version: string;
  vi: string[];
  en: string[];
}

export const NOTES_VERSIONS: number;
export const NOT_PRECACHED: readonly string[];
export function listFiles(dir: string): string[];
export function precacheList(dir: string): PrecacheFile[];
export function workerSource(template: string, files: readonly PrecacheFile[], notes?: readonly VersionNotes[]): string;
export function writeServiceWorker(dir: string, on: boolean): void;
export function readPrecache(source: string): PrecacheFile[] | null;
