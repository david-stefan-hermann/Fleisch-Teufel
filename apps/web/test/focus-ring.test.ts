import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Keyboard focus marks have one strength, decided by the tokens `--focus-ring` and `--focus-ring-on-photo`
 * in `src/index.css` (3:1 against every ground, test/contrast.test.ts). This test refuses what would bring
 * the weak marks back: a ring, outline or border colour with an opacity inside a focus variant
 * (`focus-visible:ring-ring/50`, also the stroke of a mark in an SVG chart), the bare `ring-ring/NN` and `outline-ring/NN`, a focus ring in another
 * colour than the tokens, a ring under `focus:` (a finger would see it), and a `color-mix` of the ring
 * tokens in CSS.
 */

const SRC = join(__dirname, '../src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

/** The class-like tokens of a source text (split at quotes, spaces and backticks). */
const tokens = (text: string) => text.split(/[\s"'`{}()]+/).filter(Boolean);

/** Splits `a:b:[&:x]:ring-y` into its variants and its utility, respecting brackets. */
function splitVariants(token: string): { variants: string[]; utility: string } {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of token) {
    if (ch === '[') depth++;
    if (ch === ']') depth--;
    if (ch === ':' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  return { variants: parts, utility: current };
}

/** Rings a focus variant may use: the tokens, width, inset, offset, and the ink of a filled red action. */
const FOCUS_RING_OK =
  /^!?(ring-(focus-ring|focus-ring-on-photo|destructive-foreground|inset|offset-.+|\d+|\[\d+px\])|outline-(focus-ring|none|hidden|\d+)|stroke-(focus-ring|\d+)|border-(focus-ring|primary))$/;

/** Problems in one source text. */
function focusRingFindings(text: string): string[] {
  const out: string[] = [];
  for (const token of tokens(text)) {
    const { variants, utility } = splitVariants(token);
    const bare = utility.replace(/^!/, '');
    if (/^(ring|outline)-ring\/\d+$/.test(bare)) {
      out.push(`${token}: weakened ring colour`);
      continue;
    }
    const focusVariant = variants.some((v) => /focus/.test(v));
    if (!focusVariant || !/^(ring|outline|border|stroke)(-|$)/.test(bare)) continue;
    if (variants.includes('focus') && /^(ring|outline)/.test(bare))
      out.push(`${token}: use focus-visible, never focus`);
    else if (/\/\d+$/.test(bare)) out.push(`${token}: focus mark with reduced strength`);
    else if (/^(ring|outline|stroke)-/.test(bare) && !FOCUS_RING_OK.test(bare))
      out.push(`${token}: focus mark in another colour than --focus-ring`);
  }
  for (const m of text.matchAll(/color-mix\([^)]*var\(--(focus-)?ring\)[^)]*\)/g))
    out.push(`${m[0]}: the focus colour at reduced strength`);
  return out;
}

describe('focus marks keep the strength of --focus-ring', () => {
  it('the rule finds the weak and the wrong marks', () => {
    expect(focusRingFindings("'focus-visible:ring-[3px] focus-visible:ring-ring/50'")).toHaveLength(1);
    expect(focusRingFindings("'ring-ring/50 hover:ring-4'")).toHaveLength(1);
    expect(focusRingFindings("'has-[:focus-visible]:ring-primary'")).toHaveLength(1);
    expect(focusRingFindings("'[&:focus-visible>span]:ring-on-photo/60'")).toHaveLength(1);
    expect(focusRingFindings("'focus:ring-2 focus:ring-focus-ring'")).toHaveLength(2);
    expect(focusRingFindings("'[&:focus-visible>circle]:stroke-ring stroke-4'")).toHaveLength(1);
    expect(focusRingFindings("'aria-invalid:focus-visible:ring-destructive/20'")).toHaveLength(1);
    expect(
      focusRingFindings('box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);'),
    ).toHaveLength(1);
    expect(
      focusRingFindings(
        "'focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:border-focus-ring focus-visible:outline-none focus-visible:ring-offset-2 focus:bg-accent'",
      ),
    ).toEqual([]);
  });

  it('no file in src weakens a focus mark', () => {
    const findings = files(SRC).flatMap((path) =>
      focusRingFindings(readFileSync(path, 'utf8')).map((f) => `${relative(SRC, path)}: ${f}`),
    );
    expect(findings).toEqual([]);
  });
});
