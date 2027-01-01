/**
 * Device side of the last-write-wins sync (see docs/sync.md).
 *
 *   push: send outbox records (≤ 500 per request); afterwards drop outbox entries whose record
 *         did not change meanwhile. Records the server already has newer are dropped from the
 *         outbox too; the newer server version arrives with the next pull. A record the server
 *         rejects is deleted on the device (kept as a snapshot in `sync.rejected`) and the next pull
 *         starts from cursor 0, so the server's valid version of it comes back.
 *   pull: fetch changes after the stored cursor and apply them with the shared LWW rule.
 *         A local version that is newer than the incoming one (pending upload) is kept; of a training
 *         session or row both versions are merged (`takeMerged`).
 *   epoch: the server names its database epoch in every pull. A new epoch or a `reset` answer (cursor
 *         above anything the server handed out) means the database was restored from a backup: every
 *         own record goes into the outbox again, photos (and progress media still on the device) are
 *         uploaded again, then the pull starts at 0.
 *
 * Runs on start, when the app becomes visible, when the device comes online, shortly after
 * local writes and on demand. iOS has no Background Sync, so there is no service-worker sync.
 * Single-flight: concurrent calls share one run, and a call during a run schedules one more.
 * Local writes are noticed by the outbox growing; what that cannot show (a record written again while it
 * was on its way, as many new records as the push removed) is found by a look after the push (`sendRest`).
 *
 * Free of `@/` aliases on purpose: the API test suite runs this engine against the real server.
 */
import {
  CLOCK_AHEAD,
  incomingWins,
  isMergedTable,
  meetEntry,
  MAX_PUSH_RECORDS,
  stableStringify,
  SYNC_SCHEMAS,
  SYNC_TABLES,
  type AnySyncRecord,
  type ExerciseEntry,
  type PullResult,
  type PushResult,
  type Settings,
  type SyncTable,
  type WeightEntry,
} from '@ft/shared';
import { liveQuery, type Subscription } from 'dexie';
import type { UserDb } from '../db/dexie';
import { takeSettings } from '../db/settings';
import { takeWeight } from '../db/weights';
import { noteMet, queueRecord, settleMet, takeMerged, takenTables, type MetEntries } from '../db/write';
import { addMissingEntries } from '../db/trainingEntry';
import { adoptGroupPhotos, adoptTrainingPhotos, restoreEmptiedGroupPhotos } from '../db/groupPhotos';
import { PhotoHttpError, pruneLocalPhotos, uploadPendingPhotos } from '../db/photos';
import { markOldEntries, pruneShoppingDrafts } from '../db/shopping';
import {
  dropPurgedMedia,
  dropSentFulls,
  MediaHttpError,
  uploadPendingProgressMedia,
} from '../db/progressMedia';
import { withTimeLimit } from './timeLimit';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'unauthorized';

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: number | null;
  pending: number;
  error: string | null;
  rejected: number;
  /** The server sent changes this app version does not know (a table or a shape): update the app. */
  needsUpdate: boolean;
  /** Server clock minus device clock (ms), see `UserDb.clockOffset`. */
  clockOffset: number;
}

export interface SyncSummary {
  pushed: number;
  pulled: number;
  rejected: number;
}

export interface SyncEngineOptions {
  /** Defaults to global fetch with same-origin credentials. */
  fetch?: (path: string, init?: RequestInit) => Promise<Response>;
  /** Called when the server answers 401 (session expired or revoked). */
  onUnauthorized?: () => void;
  /** Debounce after local writes (ms). */
  writeDebounceMs?: number;
  pullPageSize?: number;
  /** A request is given up when nothing moves for this long (ms), see `withTimeLimit`. */
  timeLimitMs?: number;
  /**
   * Version of the running app. When changes were skipped as unknown (`needsUpdate`), the flag is
   * stored with this version; after an app update the next pull loads everything again.
   */
  appVersion?: string;
  /**
   * Called after the device noticed a restored server database and queued all its records again
   * (`reason`: `reset` = cursor above the server's sequence, `epoch` = another epoch than stored).
   */
  onReset?: (info: { epoch: string; records: number; reason: 'reset' | 'epoch' }) => void;
  /**
   * Called after every successful run (records pushed and pulled), e.g. to fetch the catalog products a
   * pin names (`ensurePinnedFoods`). Must not throw; a failure is ignored and never fails the run.
   */
  afterSync?: () => Promise<void>;
}

/** A record the server refused, as listed under "Daten & Sync" (`sync.rejected`, the last 50). */
export interface RejectedRecord {
  table: string;
  id: string | null;
  error: string;
  at: number;
  /** The record as it was on the device before it was dropped (`null` in older list entries). */
  record?: AnySyncRecord | null;
}

const CURSOR_KEY = 'sync.cursor';
const LAST_SYNC_KEY = 'sync.lastSyncAt';
const REJECTED_KEY = 'sync.rejected';
const CLOCK_OFFSET_KEY = 'sync.clockOffset';
/** `{ version }`: the app version that skipped unknown changes (see `SyncEngineOptions.appVersion`). */
const NEEDS_UPDATE_KEY = 'sync.needsUpdate';
/** Epoch of the server database this device last synced with (see `resetForEpoch`). */
const EPOCH_KEY = 'sync.epoch';
const MAX_REJECTED = 50;
/** When the pictures nobody needs were last looked for (see `pruneDaily`). */
const PRUNED_KEY = 'sync.prunedAt';
const DAY_MS = 24 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** Only a failed network request counts as offline; everything else is an error worth showing. */
function isNetworkError(e: unknown): boolean {
  return (
    e instanceof TypeError ||
    (e instanceof DOMException && (e.name === 'AbortError' || e.name === 'TimeoutError'))
  );
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export class SyncEngine {
  private state: SyncState = {
    status: 'idle',
    lastSyncAt: null,
    pending: 0,
    error: null,
    rejected: 0,
    needsUpdate: false,
    clockOffset: 0,
  };
  private listeners = new Set<(s: SyncState) => void>();
  private running: Promise<SyncSummary> | null = null;
  private again = false;
  /** When the last run began (`refresh`). */
  private lastRunAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private subs: Subscription[] = [];
  /** The photo takeovers (`db/groupPhotos.ts`) ran in this session. */
  private photosAdopted = false;
  /** Pictures whose upload ran into the time limit in this session: tried behind the others. */
  private readonly slow = new Set<string>();
  private cleanup: (() => void)[] = [];
  private readonly doFetch: (path: string, init?: RequestInit) => Promise<Response>;
  /** The next pull starts at cursor 0 (after a rejected record, an app update or on request). */
  private fullPull = false;
  private loaded: Promise<void> | null = null;

  constructor(
    private readonly db: UserDb,
    private readonly opts: SyncEngineOptions = {},
  ) {
    this.doFetch = withTimeLimit(
      opts.fetch ?? ((path, init) => fetch(path, { credentials: 'same-origin', ...init })),
      opts.timeLimitMs,
    );
  }

  getState(): SyncState {
    return this.state;
  }

  subscribe(listener: (s: SyncState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  /**
   * Restores what a previous start left: the "update the app" flag, or, when the app was updated since
   * it was set, a full pull that loads the skipped changes. Once per engine, before the first sync.
   */
  private load(): Promise<void> {
    this.loaded ??= (async () => {
      const stored = (await this.db.kv.get(NEEDS_UPDATE_KEY))?.value as { version?: unknown } | undefined;
      if (!stored) return;
      if (stored.version === (this.opts.appVersion ?? null)) this.set({ needsUpdate: true });
      else this.fullPull = true;
    })().catch((e: unknown) => {
      this.loaded = null; // a storage error now must not block every later sync
      throw e;
    });
    return this.loaded;
  }

  /** Wires automatic triggers (browser only). */
  start(): void {
    void this.load().catch(() => {});
    void this.db.kv.get(LAST_SYNC_KEY).then((v) => this.set({ lastSyncAt: (v?.value as number) ?? null }));
    void this.db.kv
      .get(REJECTED_KEY)
      .then((v) => this.set({ rejected: ((v?.value as unknown[]) ?? []).length }));
    void this.db.kv.get(CLOCK_OFFSET_KEY).then((v) => {
      const offset = typeof v?.value === 'number' ? v.value : 0;
      // Writes before the first server answer of this start still use the last known offset.
      if (this.db.clockOffset === 0) this.db.clockOffset = offset;
      this.set({ clockOffset: this.db.clockOffset });
    });
    this.subs.push(
      liveQuery(() => this.db.outbox.count()).subscribe((n) => {
        const grew = n > this.state.pending;
        this.set({ pending: n });
        if (grew) this.schedule(this.opts.writeDebounceMs ?? 800);
      }),
    );
    if (typeof window !== 'undefined') {
      // Visible: fetch what other devices wrote. Hidden (app switched away / closed on iOS): push now.
      const onVisible = () => this.schedule(0);
      const onOnline = () => this.schedule(0);
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('online', onOnline);
      window.addEventListener('focus', onOnline);
      const interval = setInterval(
        () => document.visibilityState === 'visible' && this.schedule(0),
        5 * 60_000,
      );
      this.cleanup.push(() => {
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('focus', onOnline);
        clearInterval(interval);
      });
    }
    this.schedule(0);
  }

  stop(): void {
    for (const s of this.subs) s.unsubscribe();
    for (const c of this.cleanup) c();
    this.subs = [];
    this.cleanup = [];
    if (this.timer) clearTimeout(this.timer);
  }

  schedule(delayMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sync().catch(() => {});
    }, delayMs);
  }

  /**
   * Syncs unless a run began less than `maxAgeMs` ago (failed ones count, so nobody asks an unreachable server more often).
   * Not after a 401: that waits for the sign-in.
   */
  refresh(maxAgeMs: number): void {
    if (this.running || this.state.status === 'unauthorized') return;
    if (Date.now() - this.lastRunAt >= maxAgeMs) this.schedule(0);
  }

  /** Push then pull until both are drained. */
  sync(): Promise<SyncSummary> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.lastRunAt = Date.now();
    this.running = (async () => {
      const total: SyncSummary = { pushed: 0, pulled: 0, rejected: 0 };
      let photoError: Error | null = null;
      // The photos this run took along; null while its last push has not gone through.
      let taken: Set<string> | null = null;
      let failed = false;
      try {
        await this.load();
        do {
          this.again = false;
          this.set({ status: 'syncing', error: null });
          taken = null;
          const waiting = new Set(await this.waitingPhotos());
          const p = await this.push();
          taken = waiting;
          total.pushed += p.pushed;
          total.rejected += p.rejected;
          photoError ??= p.photoError;
          total.pulled += await this.pull();
        } while (this.again);
        // Records went both ways; a photo that could not be uploaded is reported now, retried next run.
        if (photoError)
          throw photoError instanceof PhotoHttpError || photoError instanceof MediaHttpError
            ? new HttpError(photoError.status)
            : photoError;
        // Groups of a saved meal and packages of a saved training logged before they got a photo list of
        // their own take what they show as their own, and lists the first takeover emptied get their picture back, once this device is
        // up to date (after a pull that brought something, and once per start). Their writes go out with
        // the next run.
        if (total.pulled > 0 || !this.photosAdopted) {
          // Never a reason for a failed sync: the groups stay as they are until the next run.
          await restoreEmptiedGroupPhotos(this.db).catch(() => 0);
          await adoptGroupPhotos(this.db).catch(() => 0);
          await adoptTrainingPhotos(this.db).catch(() => 0);
          this.photosAdopted = true;
        }
        await this.pruneDaily();
        // What waits for a shopping list that is gone.
        await pruneShoppingDrafts(this.db);
        await markOldEntries(this.db);
        // Progress images whose photo was removed for good.
        await dropPurgedMedia(this.db);
        if (this.opts.afterSync) void this.opts.afterSync().catch(() => {});
        const now = Date.now();
        await this.db.kv.put({ key: LAST_SYNC_KEY, value: now });
        this.set({ status: 'idle', lastSyncAt: now, pending: await this.db.outbox.count() });
        return total;
      } catch (e) {
        failed = true;
        if (e instanceof HttpError && e.status === 401) {
          this.set({ status: 'unauthorized', error: 'Sitzung abgelaufen' });
          this.opts.onUnauthorized?.();
        } else if (e instanceof HttpError) {
          this.set({ status: 'error', error: `Server-Fehler (${e.status})` });
        } else if (isNetworkError(e)) {
          this.set({ status: 'offline', error: null });
        } else {
          this.set({ status: 'error', error: errorText(e) });
        }
        throw e;
      } finally {
        this.running = null;
        // A write that happened during a failed run must not wait for the next trigger, nor one that arrived while a
        // good run was only tidying up (that one need not be held back).
        if (this.again) {
          this.again = false;
          this.schedule(failed ? 5_000 : (this.opts.writeDebounceMs ?? 800));
        } else if (taken) {
          void this.sendRest(taken).catch(() => {});
        }
      }
    })();
    return this.running;
  }

  /** Ids of the photos and progress media waiting for upload (from the index, without their bytes). */
  private async waitingPhotos(): Promise<string[]> {
    const [photos, media] = await Promise.all([
      this.db.photos.where('uploaded').equals(0).primaryKeys(),
      this.db.progressMedia.where('uploaded').equals(0).primaryKeys(),
    ]);
    return [...photos, ...media];
  }

  /**
   * Plans another run when something was written during the one that just ended. A push that went through
   * leaves no row it sent in the outbox (taken, refused or stale, all are gone), so any row is new; a
   * photo is new when the run did not try it (`taken`), a failed one waits for the next trigger. After a
   * failed push nobody looks: its rows are all still there and would be sent again and again.
   */
  private async sendRest(taken: Set<string>): Promise<void> {
    const rows = await this.db.outbox.count();
    const photos = await this.waitingPhotos();
    if (this.subs.length === 0) return; // not started, or stopped meanwhile
    // The next write is compared with this count, not with one from before the push.
    this.set({ pending: rows });
    if ((rows > 0 || photos.some((id) => !taken.has(id))) && !this.timer)
      this.schedule(this.opts.writeDebounceMs ?? 800);
  }

  /**
   * Once a day, for it reads much: uploaded photos nothing references any more (deleted on another device)
   * leave this device too, and big progress images on the server for two weeks keep only their thumbnail.
   */
  private async pruneDaily(): Promise<void> {
    const now = Date.now();
    const last = (await this.db.kv.get(PRUNED_KEY))?.value as number | undefined;
    // A clock that was set back must not put it off.
    if (last !== undefined && last <= now && now - last < DAY_MS) return;
    await pruneLocalPhotos(this.db, now);
    await dropSentFulls(this.db, now);
    await this.db.kv.put({ key: PRUNED_KEY, value: now });
  }

  private async request<T extends { serverTime?: number }>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.doFetch(path, init);
    if (!res.ok) throw new HttpError(res.status);
    const body = (await res.json()) as T;
    if (typeof body.serverTime === 'number') await this.noteServerTime(body.serverTime);
    return body;
  }

  /** Measures the device clock against the server's (request latency is noise at this scale). */
  private async noteServerTime(serverTime: number): Promise<void> {
    const offset = serverTime - Date.now();
    // Below a few seconds the clock is fine; do not shift versions around for network jitter.
    const next = Math.abs(offset) < 5_000 ? 0 : offset;
    if (next === this.db.clockOffset) return;
    this.db.clockOffset = next;
    this.set({ clockOffset: next });
    await this.db.kv.put({ key: CLOCK_OFFSET_KEY, value: next });
  }

  async push(): Promise<{ pushed: number; rejected: number; photoError: Error | null }> {
    // Photos first, so a meal never arrives on another device before its photo. A failed upload
    // (429 after many analyses, 5xx) is reported after the records went through, not instead.
    const photos = await uploadPendingPhotos(this.db, this.doFetch, this.slow);
    if (photos.error instanceof PhotoHttpError && photos.error.status === 401) throw new HttpError(401);
    // Progress photos the same way: their media before the records that name them.
    const media = await uploadPendingProgressMedia(this.db, this.doFetch, this.slow);
    if (media.error instanceof MediaHttpError && media.error.status === 401) throw new HttpError(401);
    let pushed = 0;
    let rejectedCount = 0;
    for (;;) {
      const items = await this.db.outbox.limit(MAX_PUSH_RECORDS).toArray();
      if (items.length === 0) break;
      const records: { table: SyncTable; data: AnySyncRecord }[] = [];
      for (const item of items) {
        const data = await this.db.syncTable(item.table).get(item.id);
        if (data) records.push({ table: item.table, data });
      }
      const result = await this.request<PushResult>('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ records }),
      });
      await this.db.transaction(
        'rw',
        [this.db.outbox, this.db.kv, ...items.map((i) => this.db.syncTable(i.table))],
        async () => {
          // Versions from the future (device clock was ahead): stamp them with the server time
          // and send them again instead of dropping them.
          const ahead = new Set(
            result.rejected.filter((r) => r.error === CLOCK_AHEAD).map((r) => `${r.table}:${r.id}`),
          );
          const rejected = result.rejected.filter((r) => r.error !== CLOCK_AHEAD);
          const refused = new Map(rejected.map((r) => [`${r.table}:${r.id}`, r]));
          const listed: RejectedRecord[] = rejected
            .filter((r) => r.id === null)
            .map((r) => ({ ...r, at: Date.now(), record: null }));
          for (const item of items) {
            const t = this.db.syncTable(item.table);
            const current = await t.get(item.id);
            if (!current) {
              await this.db.outbox.delete(item.key);
              continue;
            }
            // Changed again while the request was in flight: it stays queued, under the version it has
            // now (a row that named another one for good would be sent after every run).
            if (current.updatedAt !== item.updatedAt) {
              await this.db.outbox.put({ ...item, updatedAt: current.updatedAt });
              continue;
            }
            if (ahead.has(item.key) && result.serverTime) {
              const fixed = { ...current, updatedAt: Math.min(current.updatedAt, result.serverTime) };
              await t.put(fixed);
              await this.db.outbox.put({ ...item, updatedAt: fixed.updatedAt });
              this.again = true;
              continue;
            }
            const refusal = refused.get(item.key);
            if (refusal) {
              // The server never takes this version. Kept here it would count on this device only
              // (a tombstone would be sent again), so it goes; the full pull brings the server's.
              await t.delete(item.id);
              listed.push({ ...refusal, at: Date.now(), record: current });
              this.fullPull = true;
            }
            await this.db.outbox.delete(item.key);
          }
          if (listed.length) {
            const prev = ((await this.db.kv.get(REJECTED_KEY))?.value as RejectedRecord[]) ?? [];
            const next = [...prev, ...listed].slice(-MAX_REJECTED);
            await this.db.kv.put({ key: REJECTED_KEY, value: next });
            this.set({ rejected: next.length });
          }
        },
      );
      pushed += result.applied;
      rejectedCount += result.rejected.filter((r) => r.error !== CLOCK_AHEAD).length;
      if (items.length < MAX_PUSH_RECORDS) break;
    }
    return { pushed, rejected: rejectedCount, photoError: photos.error ?? media.error };
  }

  async pull(): Promise<number> {
    let applied = 0;
    let unknown = 0;
    const met: MetEntries = new Map();
    const pageSize = this.opts.pullPageSize ?? 1000;
    // The flag is cleared only after the last page: a pull cut off halfway starts at 0 again.
    const full = this.fullPull;
    if (full) await this.db.kv.delete(CURSOR_KEY);
    for (;;) {
      const since = ((await this.db.kv.get(CURSOR_KEY))?.value as number) ?? 0;
      const page = await this.request<PullResult>(`/api/sync/pull?since=${since}&limit=${pageSize}`);
      const stored = (await this.db.kv.get(EPOCH_KEY))?.value as string | undefined;
      if (page.reset || (page.epoch && stored && page.epoch !== stored)) {
        await this.resetForEpoch(page.epoch ?? stored!, page.reset ? 'reset' : 'epoch');
        // sync() runs push and pull again: everything goes up first (LWW decides), then a pull from 0.
        return applied;
      }
      if (page.epoch && !stored) await this.db.kv.put({ key: EPOCH_KEY, value: page.epoch });
      // Changes this app version cannot store (a table or a shape added by a newer version) are
      // skipped, not fatal: the cursor still moves, so an outdated device keeps syncing the rest.
      const changes = page.changes.filter(({ table, data }) => {
        const schema = Object.hasOwn(SYNC_SCHEMAS, table) ? SYNC_SCHEMAS[table] : null;
        const ok = schema && this.db.tables.some((t) => t.name === table) && schema.safeParse(data).success;
        if (!ok) unknown++;
        return ok;
      });
      const tables = [...new Set(changes.map((c) => c.table))];
      if (met.size > 0) tables.push('trainingSessions');
      await this.db.transaction('rw', [this.db.kv, ...takenTables(this.db, tables)], async () => {
        for (const { table, data } of changes) {
          const t = this.db.syncTable(table);
          const local = await t.get(data.id);
          noteMet(met, table, local, data);
          const key = `${table}:${data.id}`;
          if (isMergedTable(table) && local) {
            const taken = await takeMerged(this.db, table, local, data);
            if (taken !== local) applied++;
            // The server's own version: nothing of this device waits any more.
            if (taken === data) await this.db.outbox.delete(key);
            // Merged here, or this device knows more than the server: that goes up, in this run. What is waiting
            // already (written since the push) goes its usual way.
            else if (
              stableStringify(taken) !== stableStringify(data) &&
              (await this.db.outbox.get(key))?.updatedAt !== taken.updatedAt
            ) {
              await queueRecord(this.db, table, taken);
              this.again = true;
            }
            continue;
          }
          if (incomingWins(local, data)) {
            const taken =
              table === 'weightEntries'
                ? takeWeight(
                    local as WeightEntry | undefined,
                    data as WeightEntry,
                    (await this.db.outbox.get(key)) !== undefined,
                  )
                : table === 'settings'
                  ? takeSettings(local as Settings | undefined, data as Settings)
                  : table === 'exerciseEntries' && local
                    ? meetEntry(local as ExerciseEntry, data as ExerciseEntry)
                    : data;
            await t.put(taken);
            if (taken.updatedAt !== data.updatedAt) {
              // It took over what only this device knew: that goes up, in this run.
              await this.db.outbox.put({ key, table, id: taken.id, updatedAt: taken.updatedAt });
              this.again = true;
            }
            // Our pending version lost against a newer one from another device.
            else await this.db.outbox.delete(key);
            applied++;
          }
        }
        // Training sessions and their diary entries belong together; only now both are here.
        if (!page.hasMore && (await settleMet(this.db, met))) this.again = true;
        await this.db.kv.put({ key: CURSOR_KEY, value: page.cursor });
      });
      if (!page.hasMore) break;
    }
    if (met.size > 0 && (await addMissingEntries(this.db)) > 0) this.again = true;
    if (full) this.fullPull = false;
    if (unknown > 0) {
      // Kept across starts; after an app update `load()` turns it into a full pull.
      await this.db.kv.put({ key: NEEDS_UPDATE_KEY, value: { version: this.opts.appVersion ?? null } });
      if (!this.state.needsUpdate) this.set({ needsUpdate: true });
    } else if (full) {
      // Everything from cursor 0 fitted this version: nothing is missing any more.
      await this.db.kv.delete(NEEDS_UPDATE_KEY);
      if (this.state.needsUpdate) this.set({ needsUpdate: false });
    }
    return applied;
  }

  /**
   * The server database was restored: what this device wrote after the backup exists only here. Queues
   * every own record (tombstones too) and every uploaded photo again and forgets the cursor, in one
   * transaction; the server keeps whichever version is newer.
   */
  private async resetForEpoch(epoch: string, reason: 'reset' | 'epoch'): Promise<void> {
    const tables = SYNC_TABLES.filter((t) => this.db.tables.some((x) => x.name === t));
    let records = 0;
    await this.db.transaction(
      'rw',
      [
        this.db.outbox,
        this.db.kv,
        this.db.photos,
        this.db.progressMedia,
        ...tables.map((t) => this.db.syncTable(t)),
      ],
      async () => {
        await this.db.kv.delete(CURSOR_KEY);
        await this.db.kv.put({ key: EPOCH_KEY, value: epoch });
        for (const t of tables) {
          const rows = await this.db.syncTable(t).toArray();
          await this.db.outbox.bulkPut(
            rows.map((r) => ({ key: `${t}:${r.id}`, table: t, id: r.id, updatedAt: r.updatedAt })),
          );
          records += rows.length;
        }
        // Photos the server refused for good (2) stay refused.
        await this.db.photos.where('uploaded').equals(1).modify({ uploaded: 0 });
        // Progress media too, as far as this device still has their bytes (big images go after
        // two weeks: older ones are back only as far as the restored backup holds them).
        await this.db.progressMedia
          .where('uploaded')
          .equals(1)
          .filter((m) => !!m.bytes)
          .modify({ uploaded: 0 });
      },
    );
    this.again = true;
    this.opts.onReset?.({ epoch, records, reason });
  }

  /** Empties the list of records the server rejected ("Daten & Sync"). */
  async clearRejected(): Promise<void> {
    await this.db.kv.delete(REJECTED_KEY);
    this.set({ rejected: 0 });
  }

  /**
   * Puts a cleared list back (undo of "Liste leeren"), before anything rejected since. A record
   * rejected again since the list was cleared is listed once, with its newer rejection; an entry
   * already in the list (the same undo twice) is not added again.
   */
  async restoreRejected(list: RejectedRecord[]): Promise<void> {
    const since = ((await this.db.kv.get(REJECTED_KEY))?.value as RejectedRecord[] | undefined) ?? [];
    const keyOf = (r: RejectedRecord) =>
      r.id === null ? `${r.table}::${r.at}:${r.error}` : `${r.table}:${r.id}`;
    const newer = new Set(since.map(keyOf));
    const back = list.filter((r) => !newer.has(keyOf(r)));
    const next = [...back, ...since].slice(-MAX_REJECTED);
    await this.db.kv.put({ key: REJECTED_KEY, value: next });
    this.set({ rejected: next.length });
  }

  /** Forget the cursor and re-download everything (repair tool in settings). */
  async resetAndPull(): Promise<number> {
    this.fullPull = true;
    return this.pull();
  }
}
