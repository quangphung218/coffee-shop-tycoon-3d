// The project has no Node types, so node:fs and node:zlib come through a
// dynamically named import; paths are from the project root (vitest's cwd).
const [FS, ZLIB] = ['node:fs', 'node:zlib'];
const { readFileSync } = (await import(/* @vite-ignore */ FS!)) as { readFileSync(path: string): Uint8Array };
export const nodeZlib = (await import(/* @vite-ignore */ ZLIB!)) as { gzipSync(data: Uint8Array, options: { level: number }): Uint8Array };

/** The .glb of the repo, as fetch() gives it. */
export function modelsFile(): ArrayBuffer {
  return new Uint8Array(readFileSync('src/render/scene/models/shop-models.glb')).buffer;
}
