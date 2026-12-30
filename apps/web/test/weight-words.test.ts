import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * One word per thing around the weight (`docs/features/weight-and-energy.md`, "The words"): "Trend" is a level,
 * "Veränderung" a difference, "Pro Woche" the rate; the forecast has "Prognose" and "Spanne". The words that stood for
 * the same things before stay out of every text of the app. Comments and identifiers are not read.
 */
const GONE: readonly [RegExp, string][] = [
  [/7-Tage-Mittel|Niveau/, 'Trend'],
  [/Trend ?\/ ?Woche|kg \/ Woche|^ ?\/ Woche/, 'Pro Woche'],
  [/Kurve \(|\(80 ?%\)/, 'Spanne'],
  [/Treffer nach|ungeprüft|\bFaktor\b|Kalibrier/, 'the words under "Genauigkeit"'],
  [/Erhaltungsbedarf|Bedarf \(gelernt\)|^Bedarf mit Training/, 'Bedarf (am Tag)'],
];

const root = join(__dirname, '..', 'src');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

/** Every text of a source file: string literals, the parts of templates, JSX text. */
export function goneWords(fileName: string, source: string): string[] {
  const kind = fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const found: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n) || ts.isJsxText(n)) {
      const text = n.text.replace(/\s+/g, ' ');
      for (const [word, instead] of GONE)
        if (word.test(text))
          found.push(
            `${relative(root, fileName)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: „${text.trim()}“, say ${instead}`,
          );
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

describe('the words around the weight', () => {
  it('finds them in texts, not in comments or names', () => {
    const src = `
      // 7-Tage-Mittel, Faktor
      const Niveau = 'Trend';
      const a = { label: '7-Tage-Mittel', b: \`Kurve (\${x} %)\` };
      const el = <p title="Trend / Woche">{signed} / Woche <b>Faktor {f}</b> pro Woche</p>;
    `;
    expect(goneWords(join(root, 'a.tsx'), src)).toHaveLength(5);
  });

  it('the app does not say them', () => {
    expect(files(root).flatMap((f) => goneWords(f, readFileSync(f, 'utf8')))).toEqual([]);
  }, 20_000);
});
