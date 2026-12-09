import ts from 'typescript-5';

/**
 * #134 guard: Vietnamese text lives only in the catalogue (src/i18n/**).
 * The project's TypeScript (7, native) has no JS API; `typescript-5` (a dev
 * dependency) parses each file, so comments are never tokens and need no
 * stripping. A hit is any string literal, template part, regular expression,
 * JSX text or identifier whose source or value holds a Vietnamese letter:
 * the value too, so `'đ'` is caught. Not caught: text built from code
 * points at run time (`String.fromCharCode(273)`).
 */

export const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export interface Hit {
  file: string;
  line: number;
  /** The literal as written. */
  text: string;
}

const LITERALS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.RegularExpressionLiteral,
  ts.SyntaxKind.JsxText,
  ts.SyntaxKind.Identifier,
  ts.SyntaxKind.PrivateIdentifier,
]);

/** The value of a literal node: escapes decoded where TypeScript decodes them. */
function value(node: ts.Node): string {
  return 'text' in node && typeof (node as { text: unknown }).text === 'string' ? (node as { text: string }).text : '';
}

function parse(file: string, code: string): ts.SourceFile {
  return ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Every literal or name in `code` with a Vietnamese letter. */
export function vietnameseLiterals(file: string, code: string): Hit[] {
  const sf = parse(file, code);
  const hits: Hit[] = [];
  const visit = (node: ts.Node): void => {
    if (LITERALS.has(node.kind)) {
      const raw = node.getText(sf);
      if (VIETNAMESE.test(raw) || VIETNAMESE.test(value(node))) hits.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: raw });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

/**
 * `formatMessage('vi', …)` calls in UI code: text fixed to Vietnamese
 * whatever the player picked (#134 review). Returns the name of the
 * `const` each one initializes (null when it is not a const's initializer).
 */
export function fixedVietnameseCalls(file: string, code: string): { line: number; constName: string | null }[] {
  const sf = parse(file, code);
  const out: { line: number; constName: string | null }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'formatMessage') {
      const first = node.arguments[0];
      if (first && ts.isStringLiteralLike(first) && first.text === 'vi') {
        // The const whose initializer this call is: directly, inside an object or array literal
        // ({ yes: formatMessage('vi', …) }), or in a callback run while it is built (KEYS.map((k) => formatMessage('vi', k))).
        let at: ts.Node = node.parent;
        const inCallArgs = (n: ts.Node): boolean => ts.isCallExpression(n.parent) && n.parent.arguments.includes(n as ts.Expression);
        while (
          ts.isPropertyAssignment(at) ||
          ts.isObjectLiteralExpression(at) ||
          ts.isArrayLiteralExpression(at) ||
          ts.isAsExpression(at) ||
          ts.isParenthesizedExpression(at) ||
          ts.isPropertyAccessExpression(at) ||
          ts.isCallExpression(at) ||
          (ts.isArrowFunction(at) && inCallArgs(at))
        )
          at = at.parent;
        const constName = ts.isVariableDeclaration(at) && ts.isIdentifier(at.name) && (ts.getCombinedNodeFlags(at) & ts.NodeFlags.Const) !== 0 && at.parent.parent.parent === sf ? at.name.text : null;
        out.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, constName });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** The names `code` reads: every identifier except where it is declared (`const name =`, import and export lists). */
export function usedNames(code: string): Set<string> {
  const sf = parse('x.ts', code);
  const used = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const p = node.parent;
      const declared = (ts.isVariableDeclaration(p) && p.name === node) || ts.isExportSpecifier(p) || ts.isImportSpecifier(p);
      if (!declared) used.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return used;
}

/** Whether `name` is used in `code` other than where it is declared. */
export function usesName(code: string, name: string): boolean {
  return usedNames(code).has(name);
}
