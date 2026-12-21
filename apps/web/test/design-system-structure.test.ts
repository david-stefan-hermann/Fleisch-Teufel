import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The design system is a core (`docs/design-system.md`, read in full by every session that touches UI) plus area
 * files (`docs/design-system/*.md`, read when the routing table of the core names them for the task). This keeps the
 * split honest: the routing table and the folder agree, and the core stays small enough to read in full.
 */

const ROOT = join(__dirname, '../../..');
const CORE = join(ROOT, 'docs/design-system.md');
const AREAS = join(ROOT, 'docs/design-system');

/** Upper bound of the core in bytes. It was about 25 KB after the split; raise it only with a reason. */
const CORE_LIMIT = 32_000;

/** The section "Area files" of the core: the routing table. */
function routing(core: string): string {
  const start = core.search(/^## Area files/m);
  if (start < 0) return '';
  const rest = core.slice(start + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** The area files a routing table names (`design-system/<name>.md` in a link target). */
function routedFiles(section: string): string[] {
  return [...new Set([...section.matchAll(/\]\(design-system\/([a-z0-9-]+\.md)\)/g)].map((m) => m[1] ?? ''))];
}

describe('helpers', () => {
  it('reads the area files of the routing table only', () => {
    const core =
      '# T\n[x](design-system/a.md)\n## Area files\n| x | [y](design-system/b.md) |\n## Next\n[z](design-system/c.md)';
    expect(routedFiles(routing(core))).toEqual(['b.md']);
  });
});

describe('design system structure', () => {
  const core = readFileSync(CORE, 'utf8');
  const routed = routedFiles(routing(core));
  const present = readdirSync(AREAS).filter((name) => statSync(join(AREAS, name)).isFile());

  it('has a routing table', () => {
    expect(routed.length, 'no section "Area files" with links in docs/design-system.md').toBeGreaterThan(3);
  });

  it('names only area files that exist', () => {
    expect(routed.filter((name) => !present.includes(name))).toEqual([]);
  });

  it('names every file of docs/design-system in the routing table', () => {
    expect(
      present.filter((name) => !routed.includes(name)),
      'add a row to "Area files" in docs/design-system.md',
    ).toEqual([]);
  });

  it(`keeps the core under ${CORE_LIMIT} bytes`, () => {
    expect(
      Buffer.byteLength(core, 'utf8'),
      'move details into an area file; the core holds the ground rules, the index and the routing table',
    ).toBeLessThan(CORE_LIMIT);
  });
});
