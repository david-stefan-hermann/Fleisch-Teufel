import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No surface blurs what lies behind it (design system, "Opaque surfaces"): heads, footers, the tab bar and
 * full-screen layers are filled with an opaque token. The one blur of the app is the privacy blur over the
 * progress photos (`ProgressImage`). ESLint refuses `backdrop-*` classes in `.tsx`; this reads every file.
 */

const SRC = join(__dirname, '../src');
const PRIVACY_BLUR = 'features/progress/photos/ProgressImage.tsx';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });

/** Blur classes, CSS functions and properties; not the `blur` of a field that loses the focus. */
const BLUR =
  /backdrop-|backdropFilter|\bblur\((?!\))|(?<=[\s"'`:!])blur(-(xs|sm|md|lg|\d?xl|\[[^\]]+\]|\([^)]+\)))(?=[\s"'`!])/g;
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const blurs = (text: string) => withoutComments(text).match(BLUR) ?? [];

describe('no blur', () => {
  it('finds a blur and leaves the focus event alone', () => {
    for (const code of [
      "'bg-background/90 backdrop-blur-md'",
      "'supports-[backdrop-filter]:bg-background/70'",
      "'sm:blur-sm'",
      'filter: blur(4px);',
      "{ backdropFilter: 'none' }",
    ])
      expect(blurs(code), code).not.toEqual([]);
    for (const code of ['field.blur();', "addEventListener('blur', f)", 'onBlur={f}', 'blurred && x'])
      expect(blurs(code), code).toEqual([]);
  });

  it('only the privacy blur over the progress photos', () => {
    const found = files(SRC)
      .filter((path) => blurs(readFileSync(path, 'utf8')).length > 0)
      .map((path) => relative(SRC, path));
    expect(found).toEqual([PRIVACY_BLUR]);
  });
});
