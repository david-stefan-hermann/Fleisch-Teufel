/**
 * The 3D exercise collection (third party, see the About page): its files lie beside the app under
 * `/exercise-3d/<version>/` and are only fetched when a 3D view opens, never precached. Also the one choice of
 * this device: which body is shown. Which exercise shows which clip is data of the training plan, not of this file.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { germanWords, MUSCLES } from '@/lib/exerciseWords';
import type { Sex } from '@/vendor/exercise-player/asset';

export type { Sex };

/** The commit of the source; also in `apps/api/src/app.ts`, the Dockerfile and the workflows (tested). */
export const EXERCISE_3D_VERSION = '81c9cb3';
export const EXERCISE_3D_DATA = `/exercise-3d/${EXERCISE_3D_VERSION}`;

export interface CatalogEntry {
  id: string;
  name: string;
  muscles: { name: string; share: number }[];
  mistakes: { id: string; region: string; label: string }[];
  /** Lower case: name, muscles and the German words for them. */
  words: string;
}

export const searchWords = (name: string, muscles: readonly string[] = []) =>
  [name, ...muscles, ...muscles.map((m) => MUSCLES[m] ?? ''), germanWords(name)].join(' ').toLowerCase();

/** Every word of the query occurs in `words`. */
export const matches = (words: string, query: string) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .every((w) => words.includes(w));

/**
 * The clip of an exercise. `stored`: what was chosen (`''`: none on purpose). Without a choice it is guessed by the
 * name: the entry of that very name, else the shortest one that has every word of it. Null: no clip.
 */
export function clipFor(
  name: string,
  stored: string | null | undefined,
  catalog: readonly CatalogEntry[] | null | undefined,
): string | null {
  if (typeof stored === 'string') return stored || null;
  const plain = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[-,/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain || !catalog) return null;
  const same = catalog.find((e) => e.name.toLowerCase().replace(/-/g, ' ') === plain);
  if (same) return same.id;
  const length = (e: CatalogEntry) => e.name.split(/[\s-]+/).length * 100 + e.name.length;
  const found = catalog.filter((e) => matches(e.words, plain)).sort((a, b) => length(a) - length(b));
  return found[0]?.id ?? null;
}

let request: Promise<CatalogEntry[] | null> | undefined;

/** `null`: not available (offline, no files on the server). A failure is not kept: the next call asks again. */
export function loadCatalog(): Promise<CatalogEntry[] | null> {
  return (request ??= fetch(`${EXERCISE_3D_DATA}/catalog.json`)
    .then(async (response) => {
      if (!response.ok) return null;
      const entries = (await response.json()) as Omit<CatalogEntry, 'words'>[];
      return entries.map((e) => ({
        ...e,
        words: searchWords(
          e.name,
          e.muscles.map((m) => m.name),
        ),
      }));
    })
    .catch(() => null)
    .then((catalog) => {
      if (!catalog) request = undefined;
      return catalog;
    }));
}

/** For tests. */
export function resetCatalog() {
  request = undefined;
  webgl = undefined;
}

let webgl: boolean | undefined;

/** Whether this browser can draw the 3D view at all. */
export function canShow(): boolean {
  if (webgl === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    webgl = !!gl;
  }
  return webgl;
}

/** The collection; `undefined` while loading, `null` without 3D (no files or no WebGL). */
export function useCatalog(): CatalogEntry[] | null | undefined {
  const [catalog, setCatalog] = useState<CatalogEntry[] | null | undefined>(() =>
    canShow() ? undefined : null,
  );
  useEffect(() => {
    if (!canShow()) return;
    let current = true;
    void loadCatalog().then((c) => current && setCatalog(c));
    return () => {
      current = false;
    };
  }, []);
  return catalog;
}

const SEX_KEY = 'ft.exercise3d.sex';
const listeners = new Set<() => void>();
let chosen: Sex | undefined;

function storedSex(): Sex {
  try {
    return localStorage.getItem(SEX_KEY) === 'female' ? 'female' : 'male';
  } catch {
    return 'male';
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The body shown, kept on this device. */
export function useSex(): [Sex, (sex: Sex) => void] {
  const sex = useSyncExternalStore(subscribe, () => (chosen ??= storedSex()));
  return [
    sex,
    (next) => {
      chosen = next;
      try {
        localStorage.setItem(SEX_KEY, next);
      } catch {
        // Without storage the choice holds until the reload.
      }
      listeners.forEach((listener) => listener());
    },
  ];
}
