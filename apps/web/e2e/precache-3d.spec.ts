/** The 3D player is a chunk of its own that no device downloads before it opens the 3D window. */
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

test('the precache leaves the 3D player out', () => {
  const chunks = readdirSync(`${dist}/assets`).filter((f) => /^exercise-player-.+\.js$/.test(f));
  expect(chunks, 'one chunk of its own').toHaveLength(1);
  const sw = readFileSync(`${dist}/sw.js`, 'utf8');
  expect(sw).toContain('assets/index-');
  expect(sw).not.toContain('exercise-player');
});
