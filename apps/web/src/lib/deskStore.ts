import { fitsLook, stableStringify } from '@ft/shared';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { noteLook, registerLook } from './lookSync';

/**
 * The choices of the desktop variant (hidden cards, saved views, folded navigation): in the browser under the account, so two
 * accounts in one browser do not share them, and through the settings the same on all computers of the account
 * (`lookSync.ts`). `app/session.tsx` names the account before a page shows. The period and the scroll positions
 * (`components/desktop/trail.ts`, `keepScroll.ts`) use only the names here: they stay in the browser.
 */
const PREFIX = 'ft.desktop.';
const LOOK = 'desk.';
/** Kept under the account by `trail.ts`: where one is, not how it looks. */
const OF_BROWSER: ReadonlySet<string> = new Set(['period', 'photos.view', 'photos.pose', 'photos.pair']);
let account: string | null = null;
const listeners = new Set<() => void>();
const onAccount = new Set<() => void>();

export const deskKey = (name: string) => PREFIX + (account ? `${account}.` : '') + name;

export function setDeskAccount(id: string | null) {
  if (id === account) return;
  account = id;
  if (id) takeOverFolded();
  onAccount.forEach((f) => f());
  changed();
}
/** For values read outside a component: they are read anew. */
export function onDeskAccount(run: () => void) {
  onAccount.add(run);
  return () => void onAccount.delete(run);
}

/** The folded navigation belonged to the device once: the first account takes it over. */
function takeOverFolded() {
  const old = `${PREFIX}nav.closed`;
  try {
    const raw = localStorage.getItem(old);
    if (raw === null) return;
    if (localStorage.getItem(deskKey('nav.closed')) === null)
      localStorage.setItem(deskKey('nav.closed'), raw);
    localStorage.removeItem(old);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** The account's data goes from this device, its choices as well. */
export function forgetDeskAccount(id: string) {
  for (const store of ['localStorage', 'sessionStorage'] as const) {
    try {
      for (const key of Object.keys(window[store]))
        if (key.startsWith(`${PREFIX}${id}.`)) window[store].removeItem(key);
    } catch {
      // Storage blocked: nothing was kept.
    }
  }
  if (account === id) setDeskAccount(null);
}

/** Values the storage did not take (blocked, full): they last until the reload. */
const memory = new Map<string, string>();
/** The last reading of a key: the same text gives the same object. */
const parsed = new Map<string, { raw: string; value: unknown }>();

/** The kept value; `undefined`: none, or none this version can show. */
function read(key: string): unknown {
  const name = deskKey(key);
  let raw: string | null = memory.get(name) ?? null;
  try {
    raw ??= localStorage.getItem(name);
  } catch {
    // Storage blocked.
  }
  if (raw === null) return undefined;
  const known = parsed.get(name);
  if (known?.raw === raw) return known.value;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Not ours: the initial value.
  }
  if (!fitsLook(LOOK + key, value)) value = undefined;
  parsed.set(name, { raw, value });
  return value;
}
function write(key: string, value: unknown) {
  const name = deskKey(key);
  const raw = JSON.stringify(value);
  try {
    localStorage.setItem(name, raw);
    memory.delete(name);
  } catch {
    memory.set(name, raw);
  }
  changed();
}
const changed = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

registerLook({
  prefix: LOOK,
  held: () => {
    const own: Record<string, unknown> = {};
    if (!account) return own;
    try {
      for (const name of Object.keys(localStorage)) {
        const key = name.startsWith(deskKey('')) ? name.slice(deskKey('').length) : '';
        const value = key && !OF_BROWSER.has(key) ? read(key) : undefined;
        if (value !== undefined) own[key] = value;
      }
    } catch {
      // Storage blocked: nothing was kept.
    }
    return own;
  },
  take: (key, value) => {
    // What this version cannot show stays in the record; here the last value it can show stays.
    if (value !== undefined && stableStringify(read(key)) !== stableStringify(value)) write(key, value);
  },
});

/**
 * A choice of the desktop variant: `[value, setter]`. The value may change from outside at any time (another computer,
 * another tab). Setting the value it has writes nothing.
 */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [first] = useState(initial);
  const kept = useSyncExternalStore(subscribe, () => read(key)) as T | undefined;
  const set = useCallback(
    (v: T) => {
      const now = read(key);
      if (stableStringify(now === undefined ? first : now) === stableStringify(v)) return;
      write(key, v);
      noteLook(LOOK + key, v);
    },
    [key, first],
  );
  return [kept === undefined ? first : kept, set];
}
