#!/usr/bin/env node
// Makes the small .glb the game loads from the raw one of build.py (#266):
// welds equal vertices, drops what the game does not read and quantises
// (KHR_mesh_quantization): positions int16 of a quarter of the metre, normals
// and colours 8 bit. No Draco and no meshopt: both need `wasm-unsafe-eval` in the CSP.
//
//   node scripts/models/pack.mjs <raw.glb> [<out.glb>]
//
// The result is a valid .glb, so any viewer opens it. src/render/scene/models.ts
// reads only what this script writes. Prints the size of each model; the limits
// are in tests/render/models.test.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const OUT = resolve(fileURLToPath(new URL('../../src/render/scene/models/shop-models.glb', import.meta.url)));
/** Positions are divided by this before int16; the node of each mesh scales them back. */
const SCALE = 4;
const GLB = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const [BYTE, UBYTE, SHORT, USHORT, UINT, FLOAT] = [5120, 5121, 5122, 5123, 5125, 5126];
const ARRAYS = { [BYTE]: Int8Array, [UBYTE]: Uint8Array, [SHORT]: Int16Array, [USHORT]: Uint16Array, [UINT]: Uint32Array, [FLOAT]: Float32Array };
const FULL = { [UBYTE]: 255, [USHORT]: 65_535 };
const WIDTH = { SCALAR: 1, VEC3: 3, VEC4: 4 };

/** { json, bin } of a .glb file. */
function readGlb(file) {
  if (file.readUInt32LE(0) !== GLB) throw new Error('not a .glb file');
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size).toString('utf8'));
  return { json, bin: file.subarray(28 + size) };
}

/** Values of accessor `i`, normalised integers as 0..1. */
function values({ json, bin }, i) {
  const a = json.accessors[i];
  const view = json.bufferViews[a.bufferView];
  const Type = ARRAYS[a.componentType];
  const width = WIDTH[a.type];
  const step = (view.byteStride ?? width * Type.BYTES_PER_ELEMENT) / Type.BYTES_PER_ELEMENT;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const bytes = bin.subarray(start, start + ((a.count - 1) * step + width) * Type.BYTES_PER_ELEMENT);
  // Copied: the file may not be aligned for Type.
  const all = new Type(new Uint8Array(bytes).buffer);
  const k = a.normalized ? 1 / FULL[a.componentType] : 1;
  return { width, count: a.count, at: (n, c) => all[n * step + c] * k };
}

const clamp = (x, max) => Math.max(-max, Math.min(max, Math.round(x)));

/** One mesh with equal vertices merged: { name, position, normal, color, index } as arrays of numbers. */
function weld(glb, mesh) {
  if (mesh.primitives.length !== 1) throw new Error(`${mesh.name}: expected one primitive, found ${mesh.primitives.length}`);
  const { attributes, indices } = mesh.primitives[0];
  if (attributes.COLOR_0 === undefined) throw new Error(`${mesh.name}: no vertex colour`);
  const [pos, nor, col, idx] = [attributes.POSITION, attributes.NORMAL, attributes.COLOR_0, indices].map((i) => values(glb, i));
  // A shadow has no colour and no shine: only its positions count.
  const flat = mesh.name.endsWith('_shadow');
  const seen = new Map();
  const corners = [];
  for (let i = 0; i < idx.count; i++) {
    const v = idx.at(i, 0);
    const p = [0, 1, 2].map((c) => clamp((pos.at(v, c) / SCALE) * 32_767, 32_767));
    const n = [0, 1, 2].map((c) => (flat ? 0 : clamp(nor.at(v, c) * 127, 127)));
    const rgb = [0, 1, 2].map((c) => (flat ? 0 : clamp(col.at(v, c) * 255, 255)));
    const key = [...p, ...n, ...rgb].join();
    if (!seen.has(key)) seen.set(key, [...p, ...n, ...rgb]);
    corners.push(key);
  }
  // Blender may hand out the same vertices and triangles in another order each run: always sorted here, so the same model is the same file.
  const byValue = (a, b) => a.reduce((d, x, i) => d || x - b[i], 0);
  const sorted = [...seen].sort(([, a], [, b]) => byValue(a, b));
  const place = new Map(sorted.map(([key], i) => [key, i]));
  const triangles = [];
  for (let i = 0; i < corners.length; i += 3) {
    const t = corners.slice(i, i + 3).map((key) => place.get(key));
    const first = t.indexOf(Math.min(...t));
    triangles.push([t[first], t[(first + 1) % 3], t[(first + 2) % 3]]);
  }
  triangles.sort(byValue);
  const part = (from) => sorted.flatMap(([, v]) => v.slice(from, from + 3));
  return { name: mesh.name, position: part(0), normal: part(3), color: part(6), index: triangles.flat() };
}

/** The .glb of `meshes`: one buffer view for each kind of value, all meshes in a row in it. */
function writeGlb(meshes) {
  const views = [];
  const accessors = [];
  /** Adds the values of one kind of all meshes; the accessor of each mesh. */
  const add = (kind, Type, componentType, width, stride, target) => {
    const byteOffset = views.reduce((sum, v) => sum + v.bytes.length, 0);
    const size = Type.BYTES_PER_ELEMENT;
    const total = meshes.reduce((sum, m) => sum + (m[kind].length / width) * stride, 0);
    const bytes = new Uint8Array(Math.ceil(total / 4) * 4);
    const data = new Type(bytes.buffer);
    let at = 0;
    const ids = meshes.map((m) => {
      const count = m[kind].length / width;
      for (let i = 0; i < count; i++) for (let c = 0; c < width; c++) data[(at + i * stride) / size + c] = m[kind][i * width + c];
      const a = { bufferView: views.length, byteOffset: at, componentType, count, type: width === 1 ? 'SCALAR' : 'VEC3' };
      if (kind !== 'index') a.normalized = true;
      if (kind === 'position') {
        for (const [name, pick] of [['min', Math.min], ['max', Math.max]]) a[name] = [0, 1, 2].map((c) => m.position.filter((_, i) => i % 3 === c).reduce((x, y) => pick(x, y)));
      }
      at += count * stride;
      return accessors.push(a) - 1;
    });
    views.push({ bytes, json: { buffer: 0, byteOffset, byteLength: bytes.length, ...(kind === 'index' ? {} : { byteStride: stride }), target } });
    return ids;
  };
  const position = add('position', Int16Array, SHORT, 3, 8, 34_962);
  const normal = add('normal', Int8Array, BYTE, 3, 4, 34_962);
  const color = add('color', Uint8Array, UBYTE, 3, 4, 34_962);
  const index = add('index', Uint16Array, USHORT, 1, 2, 34_963);
  const bin = Buffer.concat(views.map((v) => v.bytes));
  const json = {
    asset: { version: '2.0', generator: 'scripts/models' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: meshes.map((_, i) => i) }],
    nodes: meshes.map((m, i) => ({ name: m.name, mesh: i, scale: [SCALE, SCALE, SCALE] })),
    meshes: meshes.map((m, i) => ({ name: m.name, primitives: [{ attributes: { POSITION: position[i], NORMAL: normal[i], COLOR_0: color[i] }, indices: index[i] }] })),
    accessors,
    bufferViews: views.map((v) => v.json),
    buffers: [{ byteLength: bin.length }],
  };
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const head = Buffer.alloc(20);
  const size = 28 + Buffer.byteLength(text) + bin.length;
  [GLB, 2, size, Buffer.byteLength(text), JSON_CHUNK].forEach((x, i) => head.writeUInt32LE(x, i * 4));
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(bin.length, 0);
  mid.writeUInt32LE(BIN_CHUNK, 4);
  return Buffer.concat([head, Buffer.from(text), mid, bin]);
}

const [raw, out = OUT] = process.argv.slice(2);
if (!raw) throw new Error('usage: node scripts/models/pack.mjs <raw.glb> [<out.glb>]');
const glb = readGlb(readFileSync(raw));
// In the order of the names, so the file does not depend on Blender's order.
const meshes = [...glb.json.meshes].sort((a, b) => (a.name < b.name ? -1 : 1)).map((m) => weld(glb, m));
const file = writeGlb(meshes);
writeFileSync(out, file);
console.log('| Model | Triangles | Vertices |\n| --- | --- | --- |');
for (const m of meshes) console.log(`| ${m.name} | ${m.index.length / 3} | ${m.position.length / 3} |`);
console.log(`${out}: ${file.length} bytes, ${gzipSync(file, { level: 9 }).length} gzip`);
