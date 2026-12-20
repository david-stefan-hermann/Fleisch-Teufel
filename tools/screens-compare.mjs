/**
 * Puts before and after screenshots side by side (plan 2026-12-designsystem-umstellung, section 9 point 4):
 * for every PNG name present in both folders it writes one image "vorher | nachher" into the output folder,
 * both shots top aligned on a grey ground with a label above each.
 *
 *   node tools/screens-compare.mjs <before folder> <after folder> <out folder>
 *
 * Screenshots come from `SCREENS=1 npx playwright test route-screens --project=chromium-iphone` (apps/web,
 * `test-results/screens`). Uses `sharp` from tools/skin-pack (no own dependency).
 */
import { mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(new URL('./skin-pack/package.json', import.meta.url));
const sharp = require('sharp');

const [beforeDir, afterDir, outDir] = process.argv.slice(2);
if (!beforeDir || !afterDir || !outDir) {
  console.error('usage: screens-compare.mjs <before folder> <after folder> <out folder>');
  process.exit(1);
}

const GAP = 24;
const LABEL = 40;
const pngs = (dir) => new Set(readdirSync(dir).filter((f) => f.endsWith('.png')));
const before = pngs(beforeDir);
const after = pngs(afterDir);
const both = [...before].filter((f) => after.has(f)).sort();

const label = (text, width) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${LABEL}">` +
      `<text x="8" y="28" font-family="sans-serif" font-size="22" font-weight="600" fill="#222">${text}</text></svg>`,
  );

mkdirSync(outDir, { recursive: true });
for (const name of both) {
  const a = join(beforeDir, name);
  const b = join(afterDir, name);
  const [ma, mb] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()]);
  const width = ma.width + GAP + mb.width;
  const height = LABEL + Math.max(ma.height, mb.height);
  await sharp({ create: { width, height, channels: 3, background: '#c8c8c8' } })
    .composite([
      { input: label('vorher', ma.width), left: 0, top: 0 },
      { input: label('nachher', mb.width), left: ma.width + GAP, top: 0 },
      { input: a, left: 0, top: LABEL },
      { input: b, left: ma.width + GAP, top: LABEL },
    ])
    .png()
    .toFile(join(outDir, name));
}

const only = (set, other) => [...set].filter((f) => !other.has(f));
console.log(`${both.length} pairs written to ${outDir}`);
const newOnes = only(after, before);
const gone = only(before, after);
if (newOnes.length) console.log(`only after: ${newOnes.join(', ')}`);
if (gone.length) console.log(`only before: ${gone.join(', ')}`);
