import type { Food } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { loadBls } from '@/foods/bls';
import { mergeOnline, ownBarcodes, searchLocal, searchOnline, type SearchRow } from '@/foods/foodService';
import { useUserPortions } from '@/hooks/data';
import { useDebounced } from '@/hooks/useDebounced';
import { allFoods, foodRow, foodUses, groupsOf, usageFor, type FoodRow } from './rows';

/** As on the food search: the server is asked from two characters on. */
const ONLINE_FROM = 2;

/**
 * Every food of the list, and with a search text the matches of the app's food search (`searchLocal`, then Open Food
 * Facts sorted in by `mergeOnline`), in its ranking. Null while the device is read.
 */
export function useFoodRows(query: string) {
  const db = useDb();
  const [bls, setBls] = useState<readonly Food[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadBls().then(
      (catalog) => live && setBls([...catalog.foods.values()]),
      () => live && setBls([]),
    );
    return () => {
      live = false;
    };
  }, []);
  const custom = useLiveQuery(() => db.customFoods.filter((f) => !f.deleted).toArray(), [db]);
  const cached = useLiveQuery(() => db.foodCache.where('id').startsWith('off:').toArray(), [db]);
  const entries = useLiveQuery(() => db.foodEntries.filter((e) => !e.deleted && !!e.foodId).toArray(), [db]);
  const portions = useUserPortions();
  const uses = useMemo(() => foodUses(entries ?? []), [entries]);
  const usage = useMemo(() => usageFor(uses), [uses]);
  const foods = useMemo(
    () => (bls && custom && cached && entries ? allFoods(bls, custom, cached, uses) : null),
    [bls, custom, cached, entries, uses],
  );
  const all = useMemo(() => foods?.map((f) => foodRow(f, uses, portions)) ?? null, [foods, uses, portions]);
  const byId = useMemo(() => new Map(all?.map((r) => [r.food.id, r])), [all]);
  const groups = useMemo(() => groupsOf(bls ?? []), [bls]);

  const q = useDeferredValue(query.trim());
  const asked = useDebounced(q, 150);
  const [online, setOnline] = useState<{ q: string; foods: Food[] } | null>(null);
  useEffect(() => {
    if (asked.length < ONLINE_FROM) return;
    const ctrl = new AbortController();
    searchOnline(asked, ctrl.signal).then(
      (r) => {
        // Without a hit nothing changes: the list is not drawn again.
        if (r.foods.length) setOnline({ q: asked, foods: r.foods });
      },
      // Offline or no answer: what the device finds stays.
      () => {},
    );
    return () => ctrl.abort();
  }, [asked]);

  const [local, setLocal] = useState<{ q: string; rows: SearchRow[] } | null>(null);
  useEffect(() => {
    if (!q || !all) return;
    let live = true;
    void searchLocal(db, q, Infinity, usage).then((r) => {
      if (live) setLocal({ q, rows: r.rows });
    });
    return () => {
      live = false;
    };
  }, [db, q, all, usage]);
  const found = useMemo(() => {
    if (!local) return null;
    const merged =
      online?.q === local.q
        ? mergeOnline(local.rows, online.foods, local.q, usage, ownBarcodes(custom ?? []))
        : local.rows;
    return merged.flatMap((r) => (r.kind === 'food' ? [r.food] : []));
  }, [local, online, usage, custom]);

  // Until the first answer the list before stays.
  const matches = useMemo(
    (): FoodRow[] | null =>
      q && found ? found.map((f) => byId.get(f.id) ?? foodRow(f, uses, portions)) : null,
    [q, found, byId, uses, portions],
  );
  return { all, rows: matches ?? all, matches, byId, groups, usage, portions };
}
