import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AVERNUS_ICON_NAMES, PATTERN_ICON_NAMES, TEUFEL_ICON_NAMES, TEUFEL_ICONS } from '@/lib/teufelIcons';

const DIR = join(__dirname, '../src/assets/teufel');
const drawings = readdirSync(DIR)
  .filter((f) => /-[0-9]\.svg$/.test(f))
  .map((f) => f.slice(0, -4))
  .sort();

describe('devil drawings', () => {
  it('the list of names is exactly the drawings in the folder', () => {
    expect([...TEUFEL_ICON_NAMES]).toEqual(drawings);
    expect(drawings).toHaveLength(59);
    expect(Object.keys(TEUFEL_ICONS).sort()).toEqual(drawings);
  });

  it('every drawing takes the text colour', () => {
    for (const name of drawings)
      expect(readFileSync(join(DIR, `${name}.svg`), 'utf8')).toContain('currentColor');
  });

  it('the pattern and the Avernus motifs are drawings of the folder', () => {
    expect(PATTERN_ICON_NAMES).toHaveLength(20);
    expect(AVERNUS_ICON_NAMES).toHaveLength(24);
    for (const n of [...PATTERN_ICON_NAMES, ...AVERNUS_ICON_NAMES]) expect(drawings).toContain(n);
  });
});
