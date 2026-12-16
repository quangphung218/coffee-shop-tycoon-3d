import { transformSync } from 'esbuild';
import { parseAst } from 'rollup/parseAst';

/**
 * #152 review 🟠2: Vietnamese text must not reach the params of msg() in
 * src/sim through a variable, a function, a parameter or an import. The lint
 * in sim-notify-lint.test.ts reads msg(…) calls only; this follows each value
 * a msg() param is built from back to where it was written.
 *
 * The project's TypeScript (7, native) has no JS API, so: esbuild strips the
 * types, rollup's parser gives an ESTree, and a small scope walk resolves
 * names. Both are dev dependencies of their own (#174): Vite 8 builds with
 * Rolldown and no longer brings them. What it follows from a msg() param:
 * - a variable: its initializer and every later assignment to it;
 * - a call: the returns of the called function (and its arguments);
 * - a parameter: the matching argument at every call of the function, or the
 *   array a callback runs over (`names.forEach((n) => …)`);
 * - an import from src/sim: the exported declaration.
 * esbuild renames a name that shadows another (`reason` → `reason2`), so the
 * scopes here only have to keep apart the same name in sibling functions.
 * Declarations under src/sim/data/ are the data tables: their names are still
 * Vietnamese until a later step of #134 moves them into the catalogue.
 */

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** An ESTree node. */
interface N {
  type: string;
  [k: string]: unknown;
}

const isNode = (v: unknown): v is N => typeof v === 'object' && v !== null && typeof (v as N).type === 'string';
const kids = (node: N): N[] =>
  Object.entries(node).flatMap(([k, v]) => (k === 'parent' ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));
const isFn = (node: N): boolean => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';

interface Decl {
  file: string;
  name: string;
  kind: 'var' | 'func' | 'param' | 'import';
  /** var: the initializer; func: the function; param: the function it belongs to. */
  node: N | null;
  index?: number;
  from?: string;
  imported?: string;
}

class Scope {
  readonly names = new Map<string, Decl>();
  constructor(readonly parent: Scope | null) {}
  lookup(name: string): Decl | undefined {
    return this.names.get(name) ?? this.parent?.lookup(name);
  }
}

interface FileIndex {
  file: string;
  top: Scope;
  /** Exported name → local name. */
  exports: Map<string, string>;
}

interface Program {
  files: Map<string, FileIndex>;
  /** Scope of every identifier read. */
  scopeOf: Map<N, Scope>;
  fileOf: Map<N, string>;
  parentOf: Map<N, N>;
  calls: N[];
  assigns: N[];
  msgCalls: N[];
}

/** Names bound by a pattern (`a`, `{ a, b: c }`, `[a, ...b]`, `a = 1`). */
function bound(p: N | null | undefined): string[] {
  if (!p) return [];
  switch (p.type) {
    case 'Identifier':
      return [p.name as string];
    case 'ObjectPattern':
      return (p.properties as N[]).flatMap((q) => bound(q.type === 'RestElement' ? (q.argument as N) : (q.value as N)));
    case 'ArrayPattern':
      return (p.elements as (N | null)[]).flatMap((e) => bound(e));
    case 'RestElement':
      return bound(p.argument as N);
    case 'AssignmentPattern':
      return bound(p.left as N);
    default:
      return [];
  }
}

/** Declarations a statement list makes in its own scope (hoisted, so order does not matter). */
function declare(scope: Scope, file: string, body: N[]): void {
  for (const raw of body) {
    const st = raw.type === 'ExportNamedDeclaration' || raw.type === 'ExportDefaultDeclaration' ? ((raw.declaration as N | null) ?? raw) : raw;
    if (st.type === 'VariableDeclaration') {
      for (const d of st.declarations as N[]) for (const name of bound(d.id as N)) scope.names.set(name, { file, name, kind: 'var', node: (d.init as N | null) ?? null });
    } else if (st.type === 'FunctionDeclaration' && st.id) {
      const name = (st.id as N).name as string;
      scope.names.set(name, { file, name, kind: 'func', node: st });
    } else if (st.type === 'ImportDeclaration') {
      for (const s of st.specifiers as N[]) {
        const name = (s.local as N).name as string;
        const imported = s.type === 'ImportSpecifier' ? (((s.imported as N).name ?? (s.imported as N).value) as string) : 'default';
        scope.names.set(name, { file, name, kind: 'import', node: null, from: (st.source as N).value as string, imported });
      }
    }
  }
}

function indexFile(prog: Program, file: string, src: string): void {
  const js = transformSync(src, { loader: 'ts', format: 'esm', target: 'esnext' }).code;
  const ast = parseAst(js) as unknown as N;
  const top = new Scope(null);
  const exports = new Map<string, string>();
  for (const st of ast.body as N[]) {
    if (st.type !== 'ExportNamedDeclaration') continue;
    const d = st.declaration as N | null;
    if (d?.type === 'VariableDeclaration') for (const v of d.declarations as N[]) for (const name of bound(v.id as N)) exports.set(name, name);
    else if (d && d.id) exports.set((d.id as N).name as string, (d.id as N).name as string);
    if (!st.source) for (const s of st.specifiers as N[]) exports.set(((s.exported as N).name ?? (s.exported as N).value) as string, (s.local as N).name as string);
  }
  prog.files.set(file, { file, top, exports });

  const walk = (node: N, scope: Scope, parent: N | null): void => {
    if (parent) prog.parentOf.set(node, parent);
    prog.fileOf.set(node, file);
    let inner = scope;
    if (isFn(node)) {
      inner = new Scope(scope);
      if (node.type === 'FunctionExpression' && node.id) inner.names.set((node.id as N).name as string, { file, name: (node.id as N).name as string, kind: 'func', node });
      (node.params as N[]).forEach((p, index) => {
        for (const name of bound(p)) inner.names.set(name, { file, name, kind: 'param', node, index });
      });
      const body = node.body as N;
      if (body.type === 'BlockStatement') declare(inner, file, body.body as N[]);
      walkKids(node, inner, ['id', 'params']);
      for (const p of node.params as N[]) walkPatternDefaults(p, inner, node);
      return;
    }
    if (node.type === 'BlockStatement' || node.type === 'Program' || node.type === 'StaticBlock') {
      if (node.type !== 'Program') {
        inner = new Scope(scope);
        declare(inner, file, node.body as N[]);
      }
      // A function body's block shares the function's scope (declared above).
      if (parent && isFn(parent)) inner = scope;
    } else if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      inner = new Scope(scope);
      const init = (node.init ?? node.left) as N | null;
      if (init?.type === 'VariableDeclaration') {
        for (const d of init.declarations as N[]) {
          const value = node.type === 'ForStatement' ? ((d.init as N | null) ?? null) : (node.right as N);
          for (const name of bound(d.id as N)) inner.names.set(name, { file, name, kind: 'var', node: value });
        }
      }
    } else if (node.type === 'CatchClause' && node.param) {
      inner = new Scope(scope);
      for (const name of bound(node.param as N)) inner.names.set(name, { file, name, kind: 'var', node: null });
    }
    if (node.type === 'Identifier') prog.scopeOf.set(node, scope);
    if (node.type === 'CallExpression') {
      prog.calls.push(node);
      const callee = node.callee as N;
      if (callee.type === 'Identifier' && callee.name === 'msg') prog.msgCalls.push(node);
    }
    if (node.type === 'AssignmentExpression' && (node.left as N).type === 'Identifier') prog.assigns.push(node);
    if (node.type === 'VariableDeclarator') {
      walkPatternDefaults(node.id as N, inner, node);
      if (node.init) walk(node.init as N, inner, node);
      return;
    }
    if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration') return;
    walkKids(node, inner, []);
  };
  /** Children that read names: skips property names and labels. */
  const walkKids = (node: N, scope: Scope, skip: string[]): void => {
    for (const [k, v] of Object.entries(node)) {
      if (skip.includes(k)) continue;
      if (node.type === 'MemberExpression' && k === 'property' && !node.computed) continue;
      if ((node.type === 'Property' || node.type === 'MethodDefinition' || node.type === 'PropertyDefinition') && k === 'key' && !node.computed) continue;
      if ((node.type === 'LabeledStatement' || node.type === 'BreakStatement' || node.type === 'ContinueStatement') && k === 'label') continue;
      if (node.type === 'ExportSpecifier' || node.type === 'ImportSpecifier') continue;
      if (Array.isArray(v)) for (const c of v) isNode(c) && walk(c, scope, node);
      else if (isNode(v)) walk(v, scope, node);
    }
  };
  /** Default values inside a pattern read names; the bound names do not. */
  const walkPatternDefaults = (p: N, scope: Scope, parent: N): void => {
    if (p.type === 'AssignmentPattern') {
      walk(p.right as N, scope, parent);
      walkPatternDefaults(p.left as N, scope, parent);
    } else if (p.type === 'ObjectPattern') {
      for (const q of p.properties as N[]) {
        if (q.computed) walk(q.key as N, scope, parent);
        walkPatternDefaults(q.type === 'RestElement' ? (q.argument as N) : (q.value as N), scope, parent);
      }
    } else if (p.type === 'ArrayPattern') for (const e of p.elements as (N | null)[]) e && walkPatternDefaults(e, scope, parent);
  };
  walk(ast, top, null);
  declare(top, file, ast.body as N[]);
}

/** `./x` from src/sim/a/b.ts → src/sim/a/x.ts (or …/x/index.ts). */
function resolvePath(prog: Program, from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const parts = from.split('/').slice(0, -1);
  for (const p of spec.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  const base = parts.join('/').replace(/\.(ts|js)$/, '');
  for (const f of [`${base}.ts`, `${base}/index.ts`]) if (prog.files.has(f)) return f;
  return null;
}

/** The declaration an import names, through re-export lists, or null outside the program. */
function follow(prog: Program, d: Decl | undefined): Decl | undefined {
  for (let i = 0; d?.kind === 'import' && i < 10; i++) {
    const target = resolvePath(prog, d.file, d.from!);
    if (!target) return undefined;
    const idx = prog.files.get(target)!;
    d = idx.top.names.get(idx.exports.get(d.imported!) ?? d.imported!);
  }
  return d;
}

function resolve(prog: Program, id: N): Decl | undefined {
  return follow(prog, prog.scopeOf.get(id)?.lookup(id.name as string));
}

/** The function a declaration names: a function declaration, or a variable holding a function. */
function fnOf(d: Decl | undefined): N | null {
  if (!d?.node) return null;
  if (d.kind === 'func') return d.node;
  if (d.kind === 'var' && isFn(d.node)) return d.node;
  return null;
}

/** Return values of a function, not of the functions inside it. */
function returns(fn: N): N[] {
  const body = fn.body as N;
  if (body.type !== 'BlockStatement') return [body];
  const out: N[] = [];
  const visit = (n: N): void => {
    if (n !== fn && isFn(n)) return;
    if (n.type === 'ReturnStatement' && n.argument) out.push(n.argument as N);
    for (const c of kids(n)) visit(c);
  };
  visit(body);
  return out;
}

export interface FlowProblem {
  /** src/sim file and catalogue key of the msg() call. */
  at: string;
  /** Where the Vietnamese text is written: file and the name it went through. */
  from: string;
  text: string;
}

/**
 * Vietnamese text that reaches msg() params in `files` (repo-relative path →
 * TypeScript source). `allowed` names declarations (`file#name`) that may
 * hold Vietnamese, each with its reason in the caller.
 */
export function notifyFlowProblems(files: Record<string, string>, allowed: ReadonlySet<string> = new Set()): FlowProblem[] {
  const prog: Program = { files: new Map(), scopeOf: new Map(), fileOf: new Map(), parentOf: new Map(), calls: [], assigns: [], msgCalls: [] };
  for (const [file, src] of Object.entries(files)) indexFile(prog, file, src);
  const problems: FlowProblem[] = [];

  for (const call of prog.msgCalls) {
    const args = call.arguments as N[];
    const key = args[0]?.type === 'Literal' ? String(args[0].value) : '?';
    const at = `${prog.fileOf.get(call)} msg('${key}')`;
    const seen = new Set<unknown>();
    const found = new Set<string>();
    const report = (from: string, text: string) => {
      const k = `${from}|${text}`;
      if (!found.has(k)) problems.push({ at, from, text });
      found.add(k);
    };

    const visitDecl = (d: Decl | undefined): void => {
      if (!d || seen.has(d)) return;
      seen.add(d);
      if (d.file.startsWith('src/sim/data/') || allowed.has(`${d.file}#${d.name}`)) return;
      const label = `${d.file} ${d.name}`;
      if (d.kind === 'var') {
        if (d.node) value(d.node, label);
        for (const a of prog.assigns) if (resolve(prog, a.left as N) === d) value(a.right as N, label);
      } else if (d.kind === 'param') {
        const fn = d.node!;
        let callers = 0;
        for (const c of prog.calls) {
          const callee = c.callee as N;
          if (callee.type === 'Identifier' && fnOf(resolve(prog, callee)) === fn) {
            callers++;
            const arg = (c.arguments as N[])[d.index!];
            if (arg) value(arg.type === 'SpreadElement' ? (arg.argument as N) : arg, label);
          }
        }
        // A callback: what the array it runs over holds (`names.forEach((n) => …)`).
        const parent = prog.parentOf.get(fn);
        if (!callers && parent?.type === 'CallExpression' && (parent.callee as N).type === 'MemberExpression') value((parent.callee as N).object as N, label);
      }
    };

    const value = (node: N, via: string): void => {
      if (seen.has(node)) return;
      seen.add(node);
      switch (node.type) {
        case 'Literal':
          if (typeof node.value === 'string' && VIETNAMESE.test(node.value)) report(via, node.value);
          return;
        case 'TemplateLiteral':
          for (const q of node.quasis as N[]) {
            const text = ((q.value as { cooked?: string; raw: string }).cooked ?? (q.value as { raw: string }).raw) as string;
            if (VIETNAMESE.test(text)) report(via, text);
          }
          for (const e of node.expressions as N[]) value(e, via);
          return;
        case 'Identifier':
          visitDecl(resolve(prog, node));
          return;
        case 'MemberExpression':
          value(node.object as N, via);
          if (node.computed) value(node.property as N, via);
          return;
        case 'CallExpression':
        case 'NewExpression': {
          const callee = node.callee as N;
          if (callee.type === 'Identifier') {
            const d = resolve(prog, callee);
            const fn = fnOf(d);
            if (fn && d) {
              if (!seen.has(fn)) {
                seen.add(fn);
                if (!d.file.startsWith('src/sim/data/') && !allowed.has(`${d.file}#${d.name}`)) for (const r of returns(fn)) value(r, `${d.file} ${d.name}()`);
              }
            } else visitDecl(d);
          } else value(callee, via);
          for (const a of node.arguments as N[]) value(a, via);
          return;
        }
        case 'FunctionExpression':
        case 'ArrowFunctionExpression':
          for (const r of returns(node)) value(r, via);
          return;
        case 'Property':
          if (node.computed) value(node.key as N, via);
          value(node.value as N, via);
          return;
        default:
          for (const c of kids(node)) value(c, via);
      }
    };

    for (const a of args.slice(1)) value(a, `${prog.fileOf.get(call)} msg('${key}')`);
  }
  return problems;
}
