/**
 * Keeps the look of the app the same on all devices of an account. `localStorage` is the fast copy every reader
 * uses (`appearance.ts`, `deskStore.ts`: right before the first paint, offline and before the sign-in); the account's
 * settings (`settings.look`) are what counts.
 *
 * - A choice shows at once and waits under `ft.look.<account>` until it is in the settings record (`saveLook`): several
 *   quick ones are one write, one made before the first sync is through waits for it, a reload loses none.
 * - What the record brings goes into the local copy and never back.
 * - Handing in: what a device had before there was a record of it. For "Aussehen" all of it or nothing, and only when
 *   something differs from the defaults; of the desktop's choices each one that is missing. A phone's look counts more
 *   than a computer's (`HANDED_IN`), and any choice more than both. As long as there is something to hand in, nothing
 *   moves in either direction before a sync of this session is through: what the account has by now decides, not what
 *   this device last knew of it.
 */
import {
  fitsLook,
  HANDED_IN,
  mergeLook,
  SETTINGS_ID,
  stableStringify,
  tidyLook,
  type Look,
} from '@ft/shared';
import { liveQuery } from 'dexie';
import type { UserDb } from '@/db/dexie';
import { lastSync, saveLook } from '@/db/settings';

/** A group of choices with its local copy. */
export interface LookPart {
  /** `app.` or `desk.`: the beginning of its keys in the record. */
  prefix: string;
  /** What this device has: every choice of the part if one differs from the defaults (`whole`), or those once made. */
  held: () => Record<string, unknown>;
  /** Handed in together: what the record has of it is replaced by a device that counts more. */
  whole?: boolean;
  /** Takes a value of the record into the local copy; `undefined`: this version cannot show it, the default. */
  take: (name: string, value: unknown) => void;
}

const PENDING = 'ft.look.';
/** Whose look the local copy holds. It stays after signing out: the login page keeps the last look. */
const OWNER = 'ft.lookOwner';
/** Quick changes in a row are one write. */
const COLLECT_MS = 500;

const parts: LookPart[] = [];
export const registerLook = (part: LookPart) => void parts.push(part);

interface Active {
  db: UserDb;
  id: string;
  /** What the record said, and what this page wrote since. */
  seen: Look | null;
  /** The record is there and a sync of this device was through once. */
  synced: boolean;
  /** A sync of this session was through. */
  fresh: boolean;
  timer?: ReturnType<typeof setTimeout>;
}
let active: Active | null = null;
/** Pending choices while the storage of the browser is blocked. */
let memory: Look | null = null;
/** Choices of the same millisecond keep their order. */
let lastAt = 0;

function readPending(id: string): Look | null {
  try {
    return mergeLook(JSON.parse(localStorage.getItem(PENDING + id) ?? 'null'), memory);
  } catch {
    return memory;
  }
}
function writePending(id: string, look: Look | null) {
  memory = null;
  try {
    if (look) localStorage.setItem(PENDING + id, JSON.stringify(look));
    else localStorage.removeItem(PENDING + id);
  } catch {
    memory = look;
  }
}

/** A choice the person made on this device; the caller has it in its local copy already. */
export function noteLook(key: string, v: unknown): void {
  if (!active) return;
  const { db, id, seen } = active;
  const at = (lastAt = Math.max(Date.now() + db.clockOffset, lastAt + 1, (seen?.[key]?.at ?? 0) + 1));
  writePending(id, tidyLook({ ...readPending(id), [key]: { v, at } }));
  clearTimeout(active.timer);
  active.timer = setTimeout(() => void flushLook(), COLLECT_MS);
}

function handedIn(seen: Look | null): Look | null {
  const at = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
    ? HANDED_IN.computer
    : HANDED_IN.phone;
  const own: Look = {};
  for (const { prefix, held, whole } of parts) {
    // The record speaks for a whole part once it has any of it: a value it lacks is a default there.
    const spoken = whole && Object.keys(seen ?? {}).some((k) => k.startsWith(prefix));
    for (const [name, v] of Object.entries(held())) {
      const key = prefix + name;
      const known = seen?.[key];
      if (spoken && !known) continue;
      if (known && (!whole || known.at >= at || !fitsLook(key, known.v))) continue;
      if (known && stableStringify(known.v) === stableStringify(v)) continue;
      if (fitsLook(key, v)) own[key] = { v, at };
    }
  }
  return Object.keys(own).length > 0 ? own : null;
}

/** Writes what waits into the settings record, once there is one. */
async function flushLook(): Promise<void> {
  const now = active;
  if (!now) return;
  clearTimeout(now.timer);
  const handed = handedIn(now.seen);
  if (!now.synced || (handed && !now.fresh)) return;
  const pending = readPending(now.id);
  const look = mergeLook(handed, pending);
  if (!look) return;
  try {
    if (!(await saveLook(now.db, look))) return;
  } catch {
    return; // Database closed or full: it waits for the next start.
  }
  now.seen = mergeLook(now.seen, look);
  // What was chosen meanwhile stays.
  const left = Object.entries(readPending(now.id) ?? {}).filter(([k, e]) => e.at !== pending?.[k]?.at);
  writePending(now.id, left.length > 0 ? Object.fromEntries(left) : null);
}

/** Another tab signed in with another account: the local copy is that one's. */
function isMine(id: string): boolean {
  try {
    return (localStorage.getItem(OWNER) ?? id) === id;
  } catch {
    return true;
  }
}

/** The record's choices into the local copy, over them what still waits here. */
function adopt(look: Look | null) {
  // A whole part the record has any of: what it lacks is the default.
  for (const { prefix, held, whole, take } of parts) {
    if (!whole || !Object.keys(look ?? {}).some((k) => k.startsWith(prefix))) continue;
    for (const name of Object.keys(held())) if (!look?.[prefix + name]) take(name, undefined);
  }
  for (const [key, { v }] of Object.entries(look ?? {})) {
    const part = parts.find((p) => key.startsWith(p.prefix));
    part?.take(key.slice(part.prefix.length), fitsLook(key, v) ? v : undefined);
  }
}

/** Another account than the one whose look the browser shows begins with the defaults, not with that look. */
export function claimLook(id: string, reset: () => void): void {
  try {
    const owner = localStorage.getItem(OWNER);
    if (owner === id) return;
    if (owner !== null) reset();
    localStorage.setItem(OWNER, id);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/**
 * The account's data goes from this device: what waits as well, and nothing is written any more (call it before the
 * database is deleted). The look stays for the login page.
 */
export function forgetLook(id: string): void {
  if (active?.id === id) active = null;
  writePending(id, null);
}

/** Follows the settings record of the signed-in account. Returns the stop function. */
export function startLook(db: UserDb, id: string): () => void {
  const own: Active = { db, id, seen: null, synced: false, fresh: false };
  const startedAt = Date.now();
  active = own;
  const sub = liveQuery(async () => {
    const record = await db.settings.get(SETTINGS_ID);
    return record && { look: record.look, syncedAt: await lastSync(db) };
  }).subscribe({
    next: (now) => {
      if (active !== own || !now) return;
      own.seen = mergeLook(own.seen, now.look);
      own.synced = now.syncedAt !== undefined;
      own.fresh = (now.syncedAt ?? 0) >= startedAt;
      const handed = handedIn(own.seen);
      if ((handed && !own.fresh) || !isMine(id)) return;
      adopt(mergeLook(mergeLook(own.seen, handed), readPending(id)));
      void flushLook();
    },
    error: () => {},
  });
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flushLook();
  };
  const onLeave = () => void flushLook();
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onLeave);
  return () => {
    sub.unsubscribe();
    clearTimeout(own.timer);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onLeave);
    if (active === own) active = null;
  };
}
