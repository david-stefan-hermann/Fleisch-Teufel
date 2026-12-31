import { useState } from 'react';

/**
 * Where the desktop variant keeps its choices in the browser (period, hidden cards, saved views): under the account, so two
 * accounts in one browser do not share them. `app/session.tsx` names the account before a page shows. A phone keeps
 * nothing here.
 */
const PREFIX = 'ft.desktop.';
let account: string | null = null;
const listeners = new Set<() => void>();

export const deskKey = (name: string) => PREFIX + (account ? `${account}.` : '') + name;
/** For what belongs to the device, not to the account. */
export const deviceKey = (name: string) => PREFIX + name;

export function setDeskAccount(id: string | null) {
  if (id === account) return;
  account = id;
  listeners.forEach((f) => f());
}
/** For values read outside a component: they are read anew. */
export function onDeskAccount(run: () => void) {
  listeners.add(run);
  return () => void listeners.delete(run);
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

/** A value that stays in the browser, per account (hidden cards) or for the device (folded navigation). */
export function useStored<T>(
  key: string,
  initial: T,
  per: 'account' | 'device' = 'account',
): [T, (v: T) => void] {
  const name = per === 'device' ? deviceKey(key) : deskKey(key);
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(name);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  return [
    value,
    (v) => {
      setValue(v);
      try {
        localStorage.setItem(name, JSON.stringify(v));
      } catch {
        // Storage blocked: the value lasts until the reload.
      }
    },
  ];
}
