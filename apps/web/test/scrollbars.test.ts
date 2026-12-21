import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No scrollbar anywhere (plan 2026-12-tagebuch-koepfe, point 6): one global rule in the base layer of
 * `src/index.css` hides the bar of every scrolling box (the page too), and no box carries a rule or a
 * class of its own for it.
 */

const SRC = join(__dirname, '../src');
const css = readFileSync(join(SRC, 'index.css'), 'utf8');

/** The rule bodies of `selector` (exact selector text before `{`). */
function rulesOf(selector: string): string[] {
  const out: string[] = [];
  const escaped = selector.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&');
  const re = new RegExp(`(?:^|[}\\s;])${escaped}\\s*\\{([^}]*)\\}`, 'g');
  for (const m of css.matchAll(re)) out.push(m[1]!);
  return out;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(tsx?|css)$/.test(name)) out.push(path);
  }
  return out;
}

describe('scrollbars', () => {
  it('one rule for every element hides the bar, with the standard property only', () => {
    expect(rulesOf('*').some((body) => /scrollbar-width:\s*none/.test(body))).toBe(true);
  });

  it('the rule sits in the base layer', () => {
    const base = css.slice(css.indexOf('@layer base'));
    expect(base.search(/\*\s*\{\s*scrollbar-width:\s*none/)).toBeGreaterThan(0);
  });

  it('no other scrollbar rule in index.css, and no ::-webkit-scrollbar at all', () => {
    expect(css.match(/scrollbar-width/g)).toHaveLength(1);
    // A `::-webkit-scrollbar` rule gives every scrolling box custom scrollbars in WebKit; on the iPhone the
    // sideways "Zuletzt" rows then drew past the card and widened the page (bug of 2026-12-20).
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/::-webkit-scrollbar/);
  });

  it('no scrollbar class or style in the source', () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => !f.endsWith('index.css'))
      .filter((f) => /scrollbar-|::-webkit-scrollbar|scrollbarWidth/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});
