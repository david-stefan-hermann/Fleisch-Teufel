/**
 * Marked foods that become a meal. From two on there is the app's draft of a new meal (`db/mealDraft.ts`), which the meal
 * editor shows; marking adds and removes its ingredients, removing one in the editor takes its mark away. It becomes a
 * meal only with "Speichern". An amount set in the editor stays, also when its food is unmarked and marked again, and
 * the marks survive another page and a reload. Each tab has a draft of its own (`pickTab.ts`). No React.
 */
import type { MealItem } from '@ft/shared';
import {
  clearMealDraft,
  mealItem,
  readMealDraft,
  readMealDraftPhoto,
  saveMealDraft,
  setMealDraftPhoto,
  startNewMeal,
  writeMealDraft,
  type MealDraft,
} from '@/db/mealDraft';
import type { UserDb } from '@/db/dexie';
import type { DraftPhoto } from '@/db/draftPhotos';
import { pickTab, type PickTab } from './pickTab';

/** A meal takes this many ingredients (`mealSchema`). */
export const MAX_ITEMS = 100;
/** In `kv`, one per draft: what `given` holds. */
const PREFIX = 'deskFoodPick:';

export interface PickState {
  marked: ReadonlySet<string>;
  /** The draft's meal; null until two were marked. */
  mealId: string | null;
  /** Counts what the marks wrote into the draft: the editor reads it again. */
  writes: number;
}

/** The ingredients of the foods with these ids, in their usual amounts. */
export type MakeItems = (ids: readonly string[]) => Promise<MealItem[]>;

type Given = Map<string, number | null>;

/** Everything of a selection that was taken away. */
interface Kept {
  marked: ReadonlySet<string>;
  mealId: string | null;
  draft: MealDraft | null;
  photo: DraftPhoto | null;
  given: Given;
}

/** Brings a selection back. The one it takes the place of comes back by the function this returns. */
export type PickUndo = () => Promise<PickUndo | null>;

const itemsOf = (items: readonly MealItem[]) =>
  new Map(items.flatMap((i) => (i.foodId ? [[i.foodId, i] as const] : [])));

/** Something was set in the editor, not only marked. */
const isTouched = (draft: MealDraft, given: Given) =>
  !!draft.name.trim() ||
  !!draft.cookedGrams ||
  draft.photo !== 'keep' ||
  draft.items.some((i) => !i.foodId || given.get(i.foodId) !== i.grams);

export function createFoodPick(db: UserDb, tab: PickTab = pickTab()) {
  let state: PickState = { marked: new Set(), mealId: null, writes: 0 };
  const listeners = new Set<() => void>();
  const set = (next: Partial<PickState>) => {
    state = { ...state, ...next };
    listeners.forEach((f) => f());
  };
  /** The foods of the draft as last seen: what differs was done in the editor. */
  let seen = new Map<string, MealItem>();
  /** Ingredients that went, with the amount they had, should they come back. */
  let put = new Map<string, MealItem>();
  /** The amount each ingredient came with: another one was set by hand. */
  let given: Given = new Map();
  let make: MakeItems = async () => [];
  /** One after the other: fast marking never writes over itself. */
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  };
  const remember = async () => {
    const { mealId } = state;
    if (!mealId) return;
    tab.write(mealId);
    await db.kv.put({ key: PREFIX + mealId, value: [...given] });
  };

  /** Marks set since the draft was last seen: they belong to what comes next. */
  const later = () => new Set([...state.marked].filter((id) => !seen.has(id)));
  /** Ends the draft; `marked` stays marked. */
  async function drop(marked: ReadonlySet<string> = later()) {
    const { mealId } = state;
    seen = new Map();
    put = new Map();
    given = new Map();
    set({ marked, mealId: null });
    tab.write('');
    tab.release();
    if (!mealId) return;
    await clearMealDraft(db, mealId);
    await db.kv.delete(PREFIX + mealId);
  }

  async function read(marked: ReadonlySet<string>): Promise<Kept> {
    const { mealId } = state;
    const draft = mealId ? await readMealDraft(db, mealId) : null;
    const photo = draft && mealId ? await readMealDraftPhoto(db, mealId) : null;
    return { marked, mealId, draft, photo, given };
  }
  /** Takes the whole selection away; `marked`: what was marked when that was asked for. */
  async function takeAway(marked: ReadonlySet<string>): Promise<Kept> {
    const kept = await read(marked);
    await drop(state.marked);
    return kept;
  }

  /** Brings the draft to the marks. */
  async function sync() {
    // Too many for a meal: the draft waits until they are fewer.
    if (state.marked.size > MAX_ITEMS) return;
    if (state.mealId && !(await readMealDraft(db, state.mealId))) await drop();
    let { mealId } = state;
    if (!mealId) {
      // Only from the second on: the draft begins with all that is marked then.
      if (state.marked.size < 2) return;
      mealId = await startNewMeal(db);
      seen = new Map();
      await tab.claim(mealId, false);
      set({ mealId });
    }
    const draft = await readMealDraft(db, mealId);
    if (!draft) return;
    const has = itemsOf(draft.items);
    const wanted = state.marked;
    const added = [...wanted].filter((id) => !has.has(id));
    const fresh = await make(added.filter((id) => !put.has(id)));
    for (const item of fresh) given.set(item.foodId!, item.grams);
    const byId = itemsOf(fresh);
    await db.transaction('rw', db.kv, async () => {
      const now = await readMealDraft(db, mealId);
      if (!now) return;
      const stays = now.items.filter((i) => !i.foodId || wanted.has(i.foodId));
      for (const i of now.items) if (i.foodId && !wanted.has(i.foodId)) put.set(i.foodId, i);
      const there = itemsOf(stays);
      const more = added.flatMap((id) => (there.has(id) ? [] : (put.get(id) ?? byId.get(id) ?? [])));
      const items = [...stays, ...more].slice(0, MAX_ITEMS);
      seen = itemsOf(items);
      if (more.length === 0 && stays.length === now.items.length) return;
      await writeMealDraft(db, { ...now, items });
      set({ writes: state.writes + 1 });
    });
    await remember();
  }

  async function putBack(kept: Kept): Promise<PickUndo | null> {
    const { mealId, draft, photo } = kept;
    if (!mealId || !draft) {
      // Only marks: they do not join another selection.
      if (state.mealId || state.marked.size) return null;
      set({ marked: kept.marked });
      await sync();
      return null;
    }
    // It became a meal meanwhile.
    if (await db.meals.get(mealId)) return null;
    let other: Kept | null = null;
    if (state.mealId || state.marked.size) {
      const { marked } = state;
      set({ marked: new Set() });
      other = await takeAway(marked);
    }
    await writeMealDraft(db, draft);
    if (photo) await setMealDraftPhoto(db, mealId, photo);
    await tab.claim(mealId, false);
    given = kept.given;
    seen = itemsOf(draft.items);
    set({ mealId, marked: new Set([...kept.marked, ...seen.keys()]), writes: state.writes + 1 });
    await remember();
    const displaced = other;
    return displaced && (() => inTurn(() => putBack(displaced)));
  }

  return {
    get: () => state,
    subscribe: (f: () => void) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    /** Another choice of rows; none at all goes through `clear`. */
    mark(keys: ReadonlySet<string>, items: MakeItems): Promise<void> {
      make = items;
      set({ marked: new Set(keys) });
      return inTurn(sync);
    },
    /** Takes all marks away. With something set in the editor a function comes back that restores all of it. */
    clear(): Promise<PickUndo | null> {
      const { marked } = state;
      // At once, so that Esc never waits for the draft; what is marked from here on is a new selection.
      set({ marked: new Set() });
      return inTurn(async () => {
        const kept = await takeAway(marked);
        return kept.draft && isTouched(kept.draft, kept.given) ? () => inTurn(() => putBack(kept)) : null;
      });
    },
    /** These foods are gone (deleted). The function that comes back marks them again, with all that was set. */
    async without(ids: ReadonlySet<string>): Promise<PickUndo | null> {
      const { marked } = state;
      const gone = [...marked].filter((id) => ids.has(id));
      if (gone.length === 0) return null;
      const left = new Set([...marked].filter((id) => !ids.has(id)));
      set({ marked: left });
      return inTurn(async () => {
        const kept = left.size ? await read(marked) : await takeAway(marked);
        if (left.size) await sync();
        return () =>
          inTurn(async () => {
            if (!left.size || state.mealId !== kept.mealId) return putBack(kept);
            set({ marked: new Set([...state.marked, ...gone]) });
            await sync();
            return null;
          });
      });
    },
    /** Follows the editor: an ingredient removed or added there, the meal saved, the draft discarded. */
    follow(): Promise<void> {
      return inTurn(async () => {
        const { mealId } = state;
        if (!mealId) return;
        const [draft, saved] = await Promise.all([readMealDraft(db, mealId), db.meals.get(mealId)]);
        if (saved || !draft) return drop();
        const now = itemsOf(draft.items);
        const gone = [...seen].filter(([id]) => !now.has(id));
        const come = [...now.keys()].filter((id) => !seen.has(id));
        for (const [id, item] of gone) put.set(id, item);
        seen = now;
        if (!gone.length && !come.length) return;
        const marked = new Set([...state.marked, ...come]);
        for (const [id] of gone) marked.delete(id);
        set({ marked });
      });
    },
    /**
     * After a reload: the marks are the foods of this tab's draft. A new tab takes over the latest one that no other tab
     * has (the browser was closed over it).
     */
    restore(): Promise<void> {
      return inTurn(async () => {
        if (state.mealId || state.marked.size) return;
        const own = tab.read();
        if (own === '') return;
        const left = async () =>
          (await db.kv.where('key').startsWith(PREFIX).primaryKeys())
            .map((key) => key.slice(PREFIX.length))
            .sort()
            .reverse();
        for (const mealId of own ? [own] : await left()) {
          if (!(await tab.claim(mealId, own !== null))) continue;
          const draft = await readMealDraft(db, mealId);
          const stored = (await db.kv.get(PREFIX + mealId))?.value as [string, number | null][] | undefined;
          const start: Given = new Map(stored);
          if (draft && (draft.items.length || isTouched(draft, start))) {
            seen = itemsOf(draft.items);
            given = start;
            // What was marked while this was read stays.
            set({ mealId, marked: new Set([...seen.keys(), ...state.marked]) });
            tab.write(mealId);
            if (state.marked.size > seen.size) await sync();
            return;
          }
          tab.release();
          await clearMealDraft(db, mealId);
          await db.kv.delete(PREFIX + mealId);
        }
        tab.write('');
      });
    },
    /** "Auswahl als Meal speichern": the draft under this name. Returns the meal's id, null without a draft. */
    save(name: string): Promise<string | null> {
      return inTurn(async () => {
        const { mealId } = state;
        const draft: MealDraft | null = mealId ? await readMealDraft(db, mealId) : null;
        if (!draft) return null;
        const saved = await saveMealDraft(db, { ...draft, items: draft.items.map(mealItem), name });
        if (!saved) return null;
        await drop();
        return mealId;
      });
    },
  };
}
export type FoodPick = ReturnType<typeof createFoodPick>;

const picks = new WeakMap<UserDb, FoodPick>();
/** One per account and tab: another page and back keeps the marks. */
export function foodPickOf(db: UserDb): FoodPick {
  let pick = picks.get(db);
  if (!pick) picks.set(db, (pick = createFoodPick(db)));
  return pick;
}
