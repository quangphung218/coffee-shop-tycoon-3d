// Guard (#79): motion that runs on its own (no player input) must go through
// reducedMotion(). The menu camera spin ignored "Giảm chuyển động" until
// spinMenuCamera checked it; this scan stops a new caller of rotateCamera, or a
// new dt-driven step in the frame loop of main.ts, from skipping that check.
// TypeScript 7 (the tsc in package.json) has no JS compiler API; the AST scan parses with the 5.x API under an npm alias.
import ts from 'typescript-5';
import { describe, expect, it } from 'vitest';

// node:fs through a dynamically named import: the project has no Node types (as copy-consistency.test.ts).
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
};

/** Paths are relative to the repo root, where vitest runs. */
const SRC = 'src';

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return sourceFiles(p);
    return /\.ts$/.test(e.name) && !e.name.endsWith('.d.ts') ? [p] : [];
  });
}

function parse(file: string, text = fs.readFileSync(file, 'utf8')): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  node.forEachChild((c) => walk(c, visit));
}

/** Name of the nearest named function, method or variable-held arrow around `node`. */
function enclosingName(node: ts.Node): string {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodSignature(n) || ts.isMethodDeclaration(n)) && n.name) return n.name.getText();
    if (ts.isPropertyAssignment(n) || ts.isPropertySignature(n)) return n.name.getText();
    if (ts.isVariableDeclaration(n)) return n.name.getText();
  }
  return '<top>';
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * Every place the name rotateCamera shows up as code (identifier or string, so
 * aliases, `world['rotateCamera']` and destructuring count; comments do not),
 * as `file > enclosing name`.
 */
function rotateCameraUses(files: { file: string; sf: ts.SourceFile }[]): string[] {
  const out: string[] = [];
  for (const { file, sf } of files) {
    walk(sf, (n) => {
      const named = (ts.isIdentifier(n) || ts.isStringLiteralLike(n)) && n.text === 'rotateCamera';
      if (named) out.push(`${file} > ${enclosingName(n)}`);
    });
  }
  return out.sort();
}

/** Calls `camera.rotate(…)` outside camera.ts (where player input drives it), as `file > enclosing name`. */
function cameraRotateCalls(files: { file: string; sf: ts.SourceFile }[]): string[] {
  const out: string[] = [];
  for (const { file, sf } of files) {
    if (file === 'src/render/scene/camera.ts') continue;
    walk(sf, (n) => {
      if (!ts.isCallExpression(n)) return;
      const callee = n.expression;
      const access = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression) ? callee.argumentExpression.text : null;
      if (access === 'rotate' && /\bcamera\b/i.test(callee.getChildAt(0).getText())) out.push(`${file} > ${enclosingName(n)}`);
    });
  }
  return out.sort();
}

/** Each statement in main.ts that reads the frame time `dt`, whitespace squashed. */
function dtStatements(sf: ts.SourceFile): string[] {
  const out = new Set<string>();
  walk(sf, (n) => {
    if (!ts.isIdentifier(n) || n.text !== 'dt') return;
    // The declaration itself: `const dt = …`.
    if (ts.isVariableDeclaration(n.parent) && n.parent.name === n) return;
    let s: ts.Node = n;
    // The smallest enclosing expression statement, arrow body or declaration.
    while (s.parent && !ts.isExpressionStatement(s) && !ts.isVariableStatement(s) && !(ts.isArrowFunction(s.parent) && s.parent.body === s) && !ts.isReturnStatement(s)) s = s.parent;
    out.add(squash(s.getText()));
  });
  return [...out].sort();
}

function srcFiles(): { file: string; sf: ts.SourceFile }[] {
  return sourceFiles(SRC).map((p) => ({ file: p, sf: parse(p) }));
}

/** Where rotateCamera may appear, with why each is safe. */
const ROTATE_CAMERA_ALLOWED = [
  // The World interface method.
  'src/render/scene/index.ts > rotateCamera',
  // Its implementation: forwards to camera.rotate.
  'src/render/scene/index.ts > rotateCamera',
  // spinMenuCamera's parameter type, and its one call, after `if (world.reducedMotion()) return`.
  'src/ui/core/startup.ts > rotateCamera',
  'src/ui/core/startup.ts > spinMenuCamera',
].sort();

/** Calls of camera.rotate outside camera.ts, with why each is safe. */
const CAMERA_ROTATE_ALLOWED = [
  // world.rotateCamera itself; its only caller is checked above.
  'src/render/scene/index.ts > rotateCamera',
];

/** Statements in main.ts that use `dt`, with why each is safe. */
const MAIN_DT_ALLOWED = [
  // Game clock: the shop runs at the player's speed; actors under it scale their bounce by reducedMotion.
  // A skip (#132) steps on a time budget instead and leaves the world unrendered under its overlay.
  '(skipping ? g.skipFrame() : s.step(state, dt * GAME_MINUTES_PER_SECOND * state.speed))',
  // Menu scene clock: same sim as the game.
  'sim.step(menuScene, dt * GAME_MINUTES_PER_SECOND);',
  // The menu camera spin: spinMenuCamera checks reducedMotion().
  'spinMenuCamera(world, dt);',
].map(squash);

describe('auto-running motion goes through reducedMotion (#79)', () => {
  it('rotateCamera is only reached through spinMenuCamera', () => {
    expect(rotateCameraUses(srcFiles())).toEqual(ROTATE_CAMERA_ALLOWED);
  });

  it('camera.rotate is only called by world.rotateCamera outside the camera controller', () => {
    expect(cameraRotateCalls(srcFiles())).toEqual(CAMERA_ROTATE_ALLOWED);
  });

  it('spinMenuCamera returns before rotating when reducedMotion() is true', () => {
    const sf = parse(`${SRC}/ui/core/startup.ts`);
    let body: ts.Block | undefined;
    walk(sf, (n) => {
      if (ts.isFunctionDeclaration(n) && n.name?.text === 'spinMenuCamera') body = n.body;
    });
    const first = body?.statements[0];
    expect(first && ts.isIfStatement(first) && /\breducedMotion\(\)/.test(first.expression.getText()) && ts.isReturnStatement(first.thenStatement)).toBe(true);
  });

  it('the frame loop in main.ts uses dt only in the listed statements', () => {
    expect(dtStatements(parse(`${SRC}/main.ts`))).toEqual([...MAIN_DT_ALLOWED].sort());
  });

  describe('the scan catches every way of writing a new caller', () => {
    const scan = (text: string): string[] => rotateCameraUses([{ file: 'src/x.ts', sf: parse('x.ts', text) }]);
    it.each([
      ['a direct call', 'function f(w) { w.rotateCamera(0.1); }'],
      ['an optional call over two lines', 'function f(w) {\n  w\n    ?.rotateCamera(\n      0.1,\n    );\n}'],
      ['a string key', "function f(w) { w['rotateCamera'](0.1); }"],
      ['a destructured alias', 'function f(w) { const { rotateCamera: spin } = w; spin(0.1); }'],
      ['a bound reference', 'const spin = world.rotateCamera.bind(world);'],
    ])('%s', (_, text) => {
      expect(scan(text).length).toBeGreaterThan(0);
    });
    it('ignores comments', () => {
      expect(scan('// world.rotateCamera(dt)\n/* rotateCamera */ const a = 1;')).toEqual([]);
    });
    it('catches camera.rotate written as a string key or over lines', () => {
      const calls = (text: string): string[] => cameraRotateCalls([{ file: 'src/x.ts', sf: parse('x.ts', text) }]);
      expect(calls("function f() { camera['rotate'](1); }")).toHaveLength(1);
      expect(calls('function f() { this.camera\n  .rotate(1); }')).toHaveLength(1);
    });
    it('catches a new dt statement in main.ts, an alias included', () => {
      const stmts = (text: string): string[] => dtStatements(parse('main.ts', text));
      expect(stmts('const dt = 1; const t = dt; world?.spin(t);')).toEqual(['const t = dt;']);
      expect(stmts('const dt = 1; world?.update(\n  dt,\n);')).toEqual(['world?.update( dt, );']);
    });
  });
});
