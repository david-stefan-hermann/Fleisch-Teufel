// @vitest-environment node
/** When the sync engine uploads by itself (`SyncEngine.start`), against a fake server that takes everything. */
import { uuidv7 } from '@ft/shared';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '../src/db/dexie';
import { storePhoto } from '../src/db/photos';
import { patchRecord, saveRecord } from '../src/db/write';
import { SyncEngine } from '../src/sync/syncEngine';

const DEBOUNCE = 20;
/** Room for a loaded machine; the wait ends as soon as it holds. */
const WAIT = { timeout: 5000 };
/** Long enough for several debounced runs: a repeated upload would show. */
const quiet = () => new Promise((r) => setTimeout(r, 400));

interface Sent {
  table: string;
  data: { id: string; note?: string };
}

interface Hooks {
  /** Runs while the n-th push (from 1) is on its way; returns another answer than "taken". */
  push?: (n: number, records: Sent[]) => Promise<Response | void> | Response | void;
  /** The n-th pull after the first push. */
  pull?: (n: number) => Promise<Response | void> | Response | void;
  photo?: (n: number) => Promise<Response | void> | Response | void;
}

const engines: SyncEngine[] = [];
afterEach(() => {
  for (const e of engines.splice(0)) e.stop();
});

function setup(hooks: Hooks, name = `sync-${uuidv7()}`) {
  const db = new UserDb(name);
  const pushes: Sent[][] = [];
  const photos: string[] = [];
  let pulls = 0;
  const engine = new SyncEngine(db, {
    writeDebounceMs: DEBOUNCE,
    fetch: async (path, init) => {
      if (path.startsWith('/api/photos/')) {
        photos.push(path.slice('/api/photos/'.length));
        return (await hooks.photo?.(photos.length)) ?? new Response(null, { status: 204 });
      }
      if (path === '/api/sync/push') {
        const { records } = JSON.parse(init!.body as string) as { records: Sent[] };
        pushes.push(records);
        const answer = await hooks.push?.(pushes.length, records);
        return (
          answer ?? Response.json({ applied: records.length, stale: 0, rejected: [], serverTime: Date.now() })
        );
      }
      return (
        (pushes.length ? await hooks.pull?.(++pulls) : undefined) ??
        Response.json({ changes: [], cursor: 0, hasMore: false, epoch: 'e', serverTime: Date.now() })
      );
    },
  });
  engines.push(engine);
  /** Starts the engine and lets its first run pass: what follows depends on writes alone. */
  const start = async () => {
    engine.start();
    await vi.waitFor(() => expect(engine.getState().lastSyncAt).not.toBeNull(), WAIT);
    await quiet();
  };
  return { db, engine, pushes, photos, start };
}

const note = (db: UserDb, day: number, text: string) => {
  const date = `2026-10-${String(day).padStart(2, '0')}`;
  return saveRecord(db, 'dayNotes', { id: `n:${date}`, date, note: text, completedAt: null });
};
const texts = (pushes: Sent[][]) => pushes.map((p) => p.map((r) => r.data.note).sort());

describe('SyncEngine: changes made during a run', () => {
  it('sends a record again that was written again during its push', async () => {
    const { db, engine, pushes, start } = setup({
      push: async (n) => {
        if (n === 1) await note(db, 1, 'second');
      },
    });
    await start();
    await note(db, 1, 'first');
    await vi.waitFor(() => expect(texts(pushes)).toEqual([['first'], ['second']]), WAIT);
    await quiet();
    expect(pushes).toHaveLength(2);
    expect(await db.outbox.count()).toBe(0);
    expect(engine.getState().pending).toBe(0);
  });

  it('sends as many new records as the push removed', async () => {
    const { db, pushes, start } = setup({});
    await start();
    // Queued while the push takes its rows out, so the count is the same whenever anyone looks.
    let written: Promise<unknown> | null = null;
    db.outbox.hook('deleting', () => {
      written ??= Dexie.ignoreTransaction(() =>
        db.transaction('rw', [db.dayNotes, db.outbox], async () => {
          for (const d of [4, 5, 6]) await note(db, d, `new ${d}`);
        }),
      );
    });
    await db.transaction('rw', [db.dayNotes, db.outbox], async () => {
      for (const d of [1, 2, 3]) await note(db, d, `old ${d}`);
    });
    await vi.waitFor(() => expect(pushes.flat()).toHaveLength(6), WAIT);
    await quiet();
    expect(pushes.flat()).toHaveLength(6);
    expect(await db.outbox.count()).toBe(0);
  });

  it('sends what was saved just before and just after the answer', async () => {
    const { db, pushes, start } = setup({
      push: async (n) => {
        if (n === 1) await note(db, 2, 'before the answer');
      },
      pull: async (n) => {
        if (n === 1) await note(db, 3, 'after the answer');
      },
    });
    await start();
    await note(db, 1, 'first');
    await vi.waitFor(async () => {
      expect(new Set(texts(pushes).flat())).toEqual(
        new Set(['first', 'before the answer', 'after the answer']),
      );
      expect(await db.outbox.count()).toBe(0);
    }, WAIT);
  });

  // The debounced run fires while the one before is past its last push and only tidies up: under load, that is where
  // "just before and just after the answer" lost five seconds.
  it('does not make a write wait that comes while a run tidies up', async () => {
    const { db, engine, pushes, start } = setup({});
    await start();
    const put = db.kv.put.bind(db.kv);
    let late = false;
    vi.spyOn(db.kv, 'put').mockImplementation(((row: Parameters<typeof put>[0]) => {
      if (late || !pushes.length || !/lastSync/i.test(String(row.key))) return put(row);
      late = true;
      return note(db, 2, 'late').then(() => {
        void engine.sync();
        return put(row);
      });
    }) as typeof db.kv.put);
    await note(db, 1, 'first');
    await vi.waitFor(() => expect(texts(pushes)).toEqual([['first'], ['late']]), { timeout: 2000 });
  });

  it('sends it although the pull of the same run failed, and does not repeat the failed pull', async () => {
    let pulls = 0;
    const { db, pushes, start } = setup({
      push: async (n) => {
        if (n === 1) await note(db, 1, 'second');
      },
      pull: (n) => {
        pulls = n;
        return new Response(null, { status: 500 });
      },
    });
    await start();
    await note(db, 1, 'first');
    await vi.waitFor(() => expect(texts(pushes)).toEqual([['first'], ['second']]), WAIT);
    await quiet();
    expect(pushes).toHaveLength(2);
    expect(pulls).toBe(2);
  });

  it('uploads a photo that came after the run had read the waiting photos', async () => {
    let late = '';
    const { db, engine, photos, start } = setup({
      photo: async (n) => {
        if (n === 1) late = await storePhoto(db, new Blob(['late'], { type: 'image/jpeg' }));
      },
    });
    await start();
    const first = await storePhoto(db, new Blob(['first'], { type: 'image/jpeg' }));
    void engine.sync();
    await vi.waitFor(() => expect(photos).toEqual([first, late]), WAIT);
    await quiet();
    expect(photos).toHaveLength(2);
  });

  it('plans nothing once it was stopped', async () => {
    const { db, engine, pushes, start } = setup({
      push: async () => {
        await note(db, 1, 'second');
        engine.stop();
      },
    });
    await start();
    await note(db, 1, 'first');
    await vi.waitFor(() => expect(pushes).toHaveLength(1), WAIT);
    await quiet();
    expect(pushes).toHaveLength(1);
  });
});

describe('SyncEngine: no repeated uploads', () => {
  it('sends a refused record once', async () => {
    const { db, engine, pushes, start } = setup({
      push: (_n, records) =>
        Response.json({
          applied: 0,
          stale: 0,
          rejected: records.map((r) => ({ table: r.table, id: r.data.id, error: 'invalid' })),
          serverTime: Date.now(),
        }),
    });
    await start();
    await note(db, 1, 'refused');
    await vi.waitFor(() => expect(engine.getState().rejected).toBe(1), WAIT);
    await quiet();
    expect(pushes).toHaveLength(1);
  });

  it('does not repeat a push the server fails, also with a record written again meanwhile', async () => {
    const { db, engine, pushes, start } = setup({
      push: async (n) => {
        if (n === 1) await patchRecord(db, 'dayNotes', 'n:2026-10-01', { note: 'second' });
        return new Response(null, { status: 503 });
      },
    });
    await start();
    await note(db, 1, 'first');
    await vi.waitFor(() => expect(engine.getState().status).toBe('error'), WAIT);
    await quiet();
    expect(pushes).toHaveLength(1);
    expect(await db.outbox.count()).toBe(1);
  });

  it('does not repeat a failed photo upload', async () => {
    const { db, engine, photos, start } = setup({ photo: () => new Response(null, { status: 503 }) });
    await start();
    await storePhoto(db, new Blob(['x'], { type: 'image/jpeg' }));
    await expect(engine.sync()).rejects.toThrow();
    await vi.waitFor(() => expect(engine.getState().status).toBe('error'), WAIT);
    await quiet();
    expect(photos).toHaveLength(1);
  });

  it('settles an outbox row whose version is not the one of its record', async () => {
    const { db, pushes, start } = setup({});
    await start();
    const { id, updatedAt } = await note(db, 1, 'x');
    await db.outbox.update(`dayNotes:${id}`, { updatedAt: updatedAt - 1 });
    await vi.waitFor(async () => expect(await db.outbox.count()).toBe(0), WAIT);
    await quiet();
    expect(pushes).toHaveLength(2);
  });

  it('settles with the app open in two tabs', async () => {
    const name = `tabs-${uuidv7()}`;
    // Either tab may upload first: during that push the record is written again in the other one.
    let written = false;
    const writeIn = (tab: () => UserDb) => ({
      push: async () => {
        if (written) return;
        written = true;
        await note(tab(), 1, 'second');
      },
    });
    const other = setup(
      writeIn(() => db),
      name,
    );
    const { db, pushes, start } = setup(
      writeIn(() => other.db),
      name,
    );
    await start();
    await other.start();
    await note(db, 1, 'first');
    const all = () => [...texts(pushes), ...texts(other.pushes)].flat();
    await vi.waitFor(async () => {
      expect(all()).toContain('second');
      expect(await db.outbox.count()).toBe(0);
    }, WAIT);
    await quiet();
    const sent = all().length;
    // Each tab sends each version once at most.
    expect(sent).toBeLessThanOrEqual(4);
    await quiet();
    expect(all()).toHaveLength(sent);
  });
});

describe('SyncEngine.refresh', () => {
  it('runs only when the last run began long enough ago, a failed one too, and never after a 401', async () => {
    let answer: Response | undefined;
    const db = new UserDb(`sync-${uuidv7()}`);
    let pulls = 0;
    const engine = new SyncEngine(db, {
      fetch: async () => {
        pulls++;
        return (
          answer ??
          Response.json({ changes: [], cursor: 0, hasMore: false, epoch: 'e', serverTime: Date.now() })
        );
      },
    });
    engines.push(engine);
    engine.refresh(60_000);
    await vi.waitFor(() => expect(engine.getState().lastSyncAt).not.toBeNull(), WAIT);
    engine.refresh(60_000);
    await quiet();
    expect(pulls).toBe(1);
    answer = new Response(null, { status: 500 });
    engine.refresh(0);
    await vi.waitFor(() => expect(engine.getState().status).toBe('error'), WAIT);
    engine.refresh(60_000);
    await quiet();
    expect(pulls).toBe(2);
    answer = new Response(null, { status: 401 });
    engine.refresh(0);
    await vi.waitFor(() => expect(engine.getState().status).toBe('unauthorized'), WAIT);
    engine.refresh(0);
    await quiet();
    expect(pulls).toBe(3);
  });
});
