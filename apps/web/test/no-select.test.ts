import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Nothing is marked by touching: one rule on `body` turns selection and the long press menu of iOS off, the
 * fields and the values that are copied get both back. jsdom computes none of this and no engine but iOS knows
 * `-webkit-touch-callout`, so the rules are read from `src/index.css`; `e2e/no-select.spec.ts` marks for real.
 */
const SRC = join(__dirname, '../src');
const css = readFileSync(join(SRC, 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of every rule of the base layer whose selector list holds `selector`. */
function declarations(selector: string): string {
  const base = css.slice(css.indexOf('@layer base'));
  return [...base.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .filter(([, list]) =>
      list!
        .split(',')
        .map((s) => s.trim())
        .includes(selector),
    )
    .map(([, , body]) => body!)
    .join(' ');
}

describe('text selection', () => {
  it('is off on the body, with the long press menu', () => {
    const body = declarations('body');
    expect(body).toMatch(/-webkit-user-select:\s*none/);
    expect(body).toMatch(/[\s;{]user-select:\s*none/);
    expect(body).toMatch(/-webkit-touch-callout:\s*none/);
  });

  it.each(['input', 'textarea', "[contenteditable]:not([contenteditable='false'])"])('is on in %s', (s) => {
    const field = declarations(s);
    expect(field).toMatch(/-webkit-user-select:\s*text/);
    expect(field).toMatch(/[\s;{]user-select:\s*text/);
    expect(field).toMatch(/-webkit-touch-callout:\s*default/);
  });

  it.each(['.select-all', '.select-text'])('keeps the long press menu of %s', (s) => {
    expect(declarations(s)).toMatch(/-webkit-touch-callout:\s*default/);
  });

  it.each(['components/CopyField.tsx', 'components/StepList.tsx', 'app/AppBanners.tsx'])(
    'the value to copy in %s is selectable',
    (file) => {
      expect(readFileSync(join(SRC, file), 'utf8')).toMatch(/\bselect-all\b/);
    },
  );
});
