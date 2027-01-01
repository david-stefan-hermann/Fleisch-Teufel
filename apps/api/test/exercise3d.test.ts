/** The 3D exercise files: served from their own folder, by version, cached for a year. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, EXERCISE_3D_VERSION } from '../src/app.js';
import { createTestContext, type TestCtx } from './helpers.js';

const root = mkdtempSync(join(tmpdir(), 'ft-3d-'));
const dir = join(root, 'exercise-3d');
const base = `/exercise-3d/${EXERCISE_3D_VERSION}`;

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await createTestContext();
  mkdirSync(join(dir, 'clips'), { recursive: true });
  writeFileSync(join(dir, 'catalog.json'), '[]');
  writeFileSync(join(dir, 'clips', 'squat-male.bin'), 'clip');
  writeFileSync(join(root, 'secret.txt'), 'secret');
}, 120_000);
afterAll(async () => {
  await ctx.close();
  rmSync(root, { recursive: true, force: true });
});

const app = () => createApp(ctx.deps, { exercise3dDir: dir });

describe('3D exercise files', () => {
  it('serves the catalog and a clip as immutable', async () => {
    for (const [path, body] of [
      ['/catalog.json', '[]'],
      ['/clips/squat-male.bin', 'clip'],
    ]) {
      const res = await app().request(base + path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(await res.text()).toBe(body);
    }
  });

  it('answers 404 for a missing file and another version, never the page of the app', async () => {
    const web = join(root, 'web');
    mkdirSync(web, { recursive: true });
    writeFileSync(join(web, 'index.html'), '<html></html>');
    const full = createApp(ctx.deps, { webDist: web, exercise3dDir: dir });
    for (const path of [`${base}/clips/none.bin`, `${base}/LICENSE`, '/exercise-3d/0000000/catalog.json']) {
      const res = await full.request(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get('cache-control') ?? '').not.toContain('immutable');
    }
  });

  it('answers 404 without the folder', async () => {
    for (const opts of [{}, { exercise3dDir: join(root, 'absent') }]) {
      expect((await createApp(ctx.deps, opts).request(`${base}/catalog.json`)).status).toBe(404);
    }
  });

  it('never leaves its folder', async () => {
    for (const path of [
      '../secret.txt',
      '%2e%2e/secret.txt',
      '..%2fsecret.txt',
      'clips/%2e%2e%2f%2e%2e%2fsecret.txt',
    ]) {
      const res = await app().request(`${base}/${path}`);
      expect(await res.text(), path).not.toContain('secret');
      expect(res.status, path).toBe(404);
    }
  });

  it('names the same version in the web app, the Dockerfile and the workflows', () => {
    const repo = join(import.meta.dirname, '..', '..', '..');
    const read = (path: string) => readFileSync(join(repo, path), 'utf8');
    const v = EXERCISE_3D_VERSION;
    expect(read('apps/web/src/lib/exerciseCatalog.ts')).toContain(`EXERCISE_3D_VERSION = '${v}'`);
    expect(read('Dockerfile')).toMatch(new RegExp(`fleisch-teufel-3d:${v}@sha256:[0-9a-f]{64}`));
    expect(read('.github/workflows/exercise-3d.yml')).toContain(`fleisch-teufel-3d:${v}`);
    expect(read('.github/workflows/docker.yml')).toContain(`/exercise-3d/${v}/catalog.json`);
  });
});
