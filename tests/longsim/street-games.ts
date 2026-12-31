import type { Difficulty } from '../../src/sim/types';
import { playStreet, playWays, type StreetBot, type StreetRun } from './street';

/**
 * The games of the street-story measurement, kept on disk. A run over 60 seeds
 * takes over an hour: stopped half way it goes on where it was, and the files
 * that play the same bot play it once. The folder is named after the code the
 * games depend on, so a changed number never reads the games of the old one.
 */

/** Rule off, rule on, or on with every week played again with each way (playWays). */
export type GameMode = 'off' | 'on' | 'ways';

// The project has no Node types; a dynamic name keeps tsc out of it.
const [FS_MODULE, CRYPTO_MODULE] = ['node:fs', 'node:crypto'];
const fs = (await import(/* @vite-ignore */ FS_MODULE!)) as {
  existsSync(path: string): boolean;
  mkdirSync(path: string, options: { recursive: true }): void;
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true }): string[];
  renameSync(from: string, to: string): void;
  writeFileSync(path: string, text: string): void;
};
const { createHash } = (await import(/* @vite-ignore */ CRYPTO_MODULE!)) as {
  createHash(kind: 'sha256'): { update(text: string): void; digest(encoding: 'hex'): string };
};
declare const process: { pid: number; env: Record<string, string | undefined> };

function codeHash(): string {
  const hash = createHash('sha256');
  const sim = fs.readdirSync('src/sim', { recursive: true }).filter((f) => f.endsWith('.ts')).sort();
  for (const file of [...sim.map((f) => `src/sim/${f}`), 'tests/longsim/street.ts', 'tests/integration/helpers.ts']) hash.update(`${file}\n${fs.readFileSync(file, 'utf8')}`);
  return hash.digest('hex').slice(0, 12);
}

/** Outside the worktree: the games of the round before went with its worktree, and an hour of play with them. */
const FOLDER = `${process.env.STREET_GAMES ?? `${process.env.HOME}/.cache/coffee-street-games`}/${codeHash()}`;

/** This game, from disk when it was played with the same code. */
export function playedGame(name: string, bot: StreetBot, difficulty: Difficulty, seed: number, mode: GameMode): StreetRun {
  const fileOf = (m: GameMode) => `${FOLDER}/${name}-${difficulty}-${seed}-${m}.json`;
  // A game played with each way holds the plain one.
  for (const m of mode === 'on' ? (['on', 'ways'] as const) : [mode]) {
    if (fs.existsSync(fileOf(m))) return JSON.parse(fs.readFileSync(fileOf(m), 'utf8')) as StreetRun;
  }
  const run = mode === 'ways' ? playWays(difficulty, seed, bot) : playStreet(difficulty, seed, bot, mode === 'on');
  fs.mkdirSync(FOLDER, { recursive: true });
  // Written aside and renamed: a run stopped here leaves no half file.
  const part = `${fileOf(mode)}.${process.pid}`;
  fs.writeFileSync(part, JSON.stringify(run));
  fs.renameSync(part, fileOf(mode));
  return run;
}
