import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Messages carry no final period (owner's decision 2026-12-19, `docs/design-system.md`, "Messages end
 * without a period"): a message of one sentence ends without one, a message of two sentences keeps the period between them
 * and has none at the end. Question marks and "…" stay. This test reads the source (TypeScript AST)
 * and checks the string literals that end up as such a message:
 *
 * - the first argument of `notify(…)` and `notify.<any>(…)`;
 * - the value of every JSX attribute `error` or `hint` (the line under a field, `FieldNote`);
 * - the children of `<FieldNote>`, of `<Footnote>` (the grey line about the data: a footnote of several
 *   sentences keeps its inner periods and drops only the last) and of `<Callout tone="warn">` /
 *   `<Callout tone="error">`;
 * - the argument of `setError(…)` and of `refuse(…, message)` (the steps API);
 * - the first argument of `new …Error(…)` (texts thrown to be shown: skin packs, backup);
 * - what functions named `…Message`, `…Text`, `…Warnings` return and what variables named `…Error`,
 *   `…Errors`, `…ERRORS`, `…warnings` hold, and object properties named `error`.
 *
 * Inside such an expression it follows `? :`, `??`, `||`, `&&`, `+`, template literals (their last
 * part), arrow bodies, object literals and getters, arrays and the callback of `.map`/`.flatMap`, and an identifier bound to a string `const` of the
 * same file. It cannot see a message that comes from another file or a function call it does not
 * know, text built at run time, or text from the server it does not scan (only `apps/api/src/routes/
 * steps.ts` and `apps/api/src/steps`).
 */

const root = join(__dirname, '..');
const repo = join(root, '../..');
const SCAN = [
  join(root, 'src'),
  join(repo, 'apps/api/src/routes/steps.ts'),
  join(repo, 'apps/api/src/steps'),
];

/** Abbreviations whose period is part of the word, not the end of a sentence. */
const ABBREVIATIONS = /(?:^|[\s(])(?:Min|Std|Nr|ca|bzw|usw|vgl|z\. B|Mo|Di|Mi|Do|Fr|Sa|So)\.$/;

/** True for a text that ends with a sentence's period. */
export function endsWithPeriod(text: string): boolean {
  const t = text.trimEnd();
  if (!t.endsWith('.') || t.endsWith('..')) return false;
  return !ABBREVIATIONS.test(t);
}

const FUNCTION_NAME = /(?:Message|Text|Warnings)$/;
const VARIABLE_NAME = /(?:Error|Errors|ERRORS|^warnings|^errors|^message)$/;
const MESSAGE_CALLS = new Set(['setError']);

function files(path: string): string[] {
  if (/\.(ts|tsx)$/.test(path)) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(path, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(path, e.name)] : [],
  );
}

interface Finding {
  where: string;
  text: string;
}

export function scanSource(fileName: string, source: string): Finding[] {
  const kind = fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const consts = new Map<string, ts.Expression>();
  const findings: Finding[] = [];
  const seen = new Set<ts.Node>();

  const collectConsts = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer)
      consts.set(n.name.text, n.initializer);
    ts.forEachChild(n, collectConsts);
  };
  collectConsts(sf);

  const report = (node: ts.Node, text: string) => {
    if (seen.has(node) || !endsWithPeriod(text)) return;
    seen.add(node);
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    findings.push({ where: `${relative(repo, fileName)}:${line}`, text: text.trim() });
  };

  /** Follows an expression to the string parts that can end the message. */
  const leaves = (e: ts.Node | undefined, depth = 0): void => {
    if (!e || depth > 8) return;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return report(e, e.text);
    if (ts.isTemplateExpression(e)) {
      const last = e.templateSpans[e.templateSpans.length - 1]!.literal.text;
      // `${a}.` ends with the period too; an empty tail leaves the end to the last expression.
      if (last) report(e, last.trim() === '.' ? `x.` : last);
      return;
    }
    if (ts.isJsxText(e)) return report(e, e.text);
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e))
      return leaves(e.expression, depth + 1);
    if (ts.isConditionalExpression(e)) {
      leaves(e.whenTrue, depth + 1);
      return leaves(e.whenFalse, depth + 1);
    }
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken)
        leaves(e.left, depth + 1);
      if (
        op === ts.SyntaxKind.QuestionQuestionToken ||
        op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.AmpersandAmpersandToken ||
        op === ts.SyntaxKind.PlusToken
      )
        leaves(e.right, depth + 1);
      return;
    }
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return leaves(e.body, depth + 1);
    if (ts.isBlock(e)) return returns(e, depth + 1);
    if (ts.isObjectLiteralExpression(e)) {
      for (const p of e.properties) {
        if (ts.isPropertyAssignment(p)) leaves(p.initializer, depth + 1);
        else if (ts.isGetAccessorDeclaration(p) && p.body) returns(p.body, depth + 1);
      }
      return;
    }
    if (ts.isArrayLiteralExpression(e)) return e.elements.forEach((x) => leaves(x, depth + 1));
    if (ts.isSpreadElement(e)) return leaves(e.expression, depth + 1);
    // `days.map((d) => \`…\`)`: what the callback returns.
    if (
      ts.isCallExpression(e) &&
      ts.isPropertyAccessExpression(e.expression) &&
      ['map', 'flatMap'].includes(e.expression.name.text)
    )
      return leaves(e.arguments[0], depth + 1);
    if (ts.isIdentifier(e)) return leaves(consts.get(e.text), depth + 1);
    if (ts.isJsxExpression(e)) return leaves(e.expression, depth + 1);
  };

  /** The returned values of a function body (not of functions nested in it). */
  const returns = (body: ts.Node, depth: number) => {
    const walk = (n: ts.Node) => {
      if (ts.isReturnStatement(n)) leaves(n.expression, depth);
      if (!ts.isFunctionLike(n)) ts.forEachChild(n, walk);
    };
    ts.forEachChild(body, walk);
  };

  /** The children that end a JSX element: the last one that is not whitespace. */
  const lastChild = (children: ts.NodeArray<ts.JsxChild>) => {
    for (let i = children.length - 1; i >= 0; i--) {
      const c = children[i]!;
      if (ts.isJsxText(c) && !c.text.trim()) continue;
      return leaves(c);
    }
  };

  const calleeName = (e: ts.Expression): string => (ts.isIdentifier(e) ? e.text : '');
  const attr = (el: ts.JsxOpeningLikeElement, name: string) =>
    el.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name) as
      ts.JsxAttribute | undefined;

  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const isNotify =
        (ts.isIdentifier(callee) && callee.text === 'notify') ||
        (ts.isPropertyAccessExpression(callee) && calleeName(callee.expression) === 'notify');
      if (isNotify || MESSAGE_CALLS.has(calleeName(callee))) leaves(n.arguments[0]);
      if (calleeName(callee) === 'refuse') leaves(n.arguments[1]);
    }
    if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText())) leaves(n.arguments?.[0]);
    if (ts.isJsxAttribute(n) && ['error', 'hint'].includes(n.name.getText())) leaves(n.initializer);
    if (ts.isJsxElement(n)) {
      const tag = n.openingElement.tagName.getText();
      const tone = attr(n.openingElement, 'tone')?.initializer;
      const errorTone = tone && ts.isStringLiteral(tone) && (tone.text === 'warn' || tone.text === 'error');
      if (tag === 'FieldNote' || tag === 'Footnote' || (tag === 'Callout' && errorTone))
        lastChild(n.children);
    }
    if (ts.isFunctionDeclaration(n) && n.name && FUNCTION_NAME.test(n.name.text) && n.body)
      returns(n.body, 0);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      if (
        FUNCTION_NAME.test(n.name.text) &&
        (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
      )
        leaves(n.initializer);
      else if (VARIABLE_NAME.test(n.name.text)) leaves(n.initializer);
    }
    if (ts.isPropertyAssignment(n) && n.name.getText() === 'error') leaves(n.initializer);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return findings;
}

describe('messages end without a period', () => {
  it('knows a sentence from an abbreviation', () => {
    expect(endsWithPeriod('Keine Kamera gefunden.')).toBe(true);
    expect(endsWithPeriod('Keine Kamera gefunden')).toBe(false);
    expect(endsWithPeriod('Wirklich löschen?')).toBe(false);
    expect(endsWithPeriod('Wird geladen …')).toBe(false);
    expect(endsWithPeriod('Lädt...')).toBe(false);
    expect(endsWithPeriod('Höchstens 120 Min.')).toBe(false);
  });

  it('sees the places a message comes from', () => {
    const src = `
      const LIMIT = 'Zu viele Fotos.';
      notify.error('Kaputt.');
      notify(ok ? 'Gut' : \`Nicht \${x}.\`);
      setError('Bitte eine Zahl.');
      const ageError = age > 1 ? 'Zu alt.' : null;
      export function labelMessage(e) { if (e) return LIMIT; return 'Fehler'; }
      throw new SkinPackError('Keine Zip-Datei.');
      const CAM_ERRORS = { get permission() { return 'Kein Zugriff.'; }, other: 'Geht nicht' };
      const el = <><TextField error="Leer." hint={a ?? 'Schon da.'} />
        <Callout tone="warn">Die Uhr geht {n} Minuten {d}.</Callout>
        <Callout>Ein Hinweis.</Callout>
        <FieldNote>Nur Ziffern.</FieldNote>
        <Footnote>Quelle: BLS. Pro 100 g.</Footnote>
        <Footnote busy>Suche läuft …</Footnote>
        <Footnote>{n} Tage seit {d}. {more && \`\${more} weggelassen.\`}</Footnote></>;
      refuse(id, 'Fehler auf dem Server.', 500, c);
      const warnings = [...skipped.map((d) => \`\${d}: nicht übernommen.\`)];
    `;
    const texts = scanSource('/x/a.tsx', src).map((f) => f.text);
    expect(texts.sort()).toEqual(
      [
        'Bitte eine Zahl.',
        '.',
        'Fehler auf dem Server.',
        'Kaputt.',
        'Kein Zugriff.',
        'Keine Zip-Datei.',
        'Leer.',
        ': nicht übernommen.',
        'Nur Ziffern.',
        'Quelle: BLS. Pro 100 g.',
        'weggelassen.',
        'Schon da.',
        'Zu alt.',
        'Zu viele Fotos.',
        'x.',
      ].sort(),
    );
  });

  it('no message of the app ends with a period', () => {
    const found = SCAN.flatMap(files).flatMap((f) => scanSource(f, readFileSync(f, 'utf8')));
    expect(found.map((f) => `${f.where}: ${f.text}`)).toEqual([]);
    // Reads every source file; under the full parallel suite it can pass 5 s.
  }, 20_000);
});
