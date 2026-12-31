import { build } from 'esbuild';
import type { Plugin } from 'vite';

/**
 * Test files that start with `// @long-game` run as one bundled file. Vitest
 * loads each module by itself and turns every use of an import into a getter
 * call; over the thousands of game days these files play, that costs a quarter
 * of the time. The bundle holds the same source, so the games come out the
 * same to the last coin.
 *
 * vi.mock and import.meta do not work in such a file: it has one module.
 */

const LONG_GAME = /^\/\/ @long-game\n/;

export function longGames(): Plugin {
  return {
    name: 'cst-long-games',
    enforce: 'pre',
    async transform(code, id) {
      if (!id.endsWith('.test.ts') || !LONG_GAME.test(code)) return null;
      const { outputFiles, metafile } = await build({
        entryPoints: [id],
        bundle: true,
        write: false,
        metafile: true,
        format: 'esm',
        target: 'es2022',
        sourcemap: 'external',
        outfile: `${id}.bundle.js`,
        external: ['vitest'],
        logLevel: 'error',
      });
      // Never run: it tells Vitest which files the bundle came from, for watch mode and `npm run test:changed`.
      const sources = Object.keys(metafile.inputs).filter((file) => !id.endsWith(file));
      for (const file of sources) this.addWatchFile(file);
      const graph = `\nexport const __sources = () => [${sources.map((file) => `import(${JSON.stringify(`/${file}`)})`).join(', ')}];\n`;
      const text = (suffix: string) => outputFiles.find((file) => file.path.endsWith(suffix))!.text;
      return { code: text('.bundle.js') + graph, map: text('.map') };
    },
  };
}
