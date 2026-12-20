import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTES, routerPaths, SKIPPED_ROUTES } from '../e2e/routeList';

// The router's source text: importing it would pull in every page.
const source = readFileSync(resolve(__dirname, '../src/app/router.tsx'), 'utf8');

describe('route run list (e2e/routeList.ts)', () => {
  it('reads the paths of the router', () => {
    const paths = routerPaths(source);
    expect(paths).toContain('/');
    expect(paths).toContain('/login');
    expect(paths).toContain('/day/$date/complete');
    expect(paths.length).toBeGreaterThan(40);
  });

  it('visits every route of the router except the named ones', () => {
    const visited = new Set(ROUTES.map((r) => r.pattern));
    const missing = routerPaths(source).filter((p) => !visited.has(p) && !(p in SKIPPED_ROUTES));
    expect(missing).toEqual([]);
  });

  it('names only routes the router has', () => {
    const paths = new Set(routerPaths(source));
    const unknown = [...ROUTES.map((r) => r.pattern), ...Object.keys(SKIPPED_ROUTES)].filter(
      (p) => !paths.has(p),
    );
    expect(unknown).toEqual([]);
  });

  it('gives every visit its own screenshot name', () => {
    const names = ROUTES.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z0-9-]+$/);
  });
});
