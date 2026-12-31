/**
 * Marked foods that become a meal. From two on there is the app's draft of a new meal (`db/mealDraft.ts`), which the meal
 * editor shows; marking adds and removes its ingredients, removing one in the editor takes its mark away. It becomes a
 * meal only with "Speichern". An amount set in the editor stays, also when its food is unmarked and marked again, and
 * the marks survive another page and a reload. No React.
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

/** A meal takes this many ingredients (`mealSchema`). */
export const MAX_ITEMS = 100;
const KEY = 'deskFoodPick';

export interface PickState {
  marked: ReadonlySet<string>;
  /** The draft's meal; null until two were marked. */
  mealId: string | null;
  /** Counts what the marks wrote into the draft: the editor reads it again. */
  writes: number;
}

/** The ingredients of the foods with these ids, in their usual amounts. */
export type MakeItems = (ids: readonly string[]) => Promise<MealItem[]>;

interface Stored {
  mealId: string;
  given: [string, number | null][];
}

const idsOf = (items: readonly MealItem[]) => new Set(items.flatMap((i) => i.foodId ?? []));

export function createFoodPick(db: UserDb) {
  let state: PickState = { marked: new Set(), mealId: null, writes: 0 };
  const listeners = new Set<() => void>();
  const set = (next: Partial<PickState>) => {
    state = { ...state, ...next };
    listeners.forEach((f) => f());
  };
  /** The foods of the draft as last seen: what differs was done in the editor. */
  let written = new Set<string>();
  /** Amounts of unmarked ingredients, should they come back. */
  const put = new Map<string, MealItem>();
  /** The amount each ingredient came with: another one was set by hand. */
  let given = new Map<string, number | null>();
  let make: MakeItems = async () => [];
  /** One after the other: fast marking never writes over itself. */
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  };
  const remember = () =>
    state.mealId
      ? db.kv.put({ key: KEY, value: { mealId: state.mealId, given: [...given] } satisfies Stored })
      : db.kv.delete(KEY);

  async function drop() {
    written = new Set();
    put.clear();
    given = new Map();
    set({ marked: new Set(), mealId: null });
    await db.kv.delete(KEY);
  }

  /** Brings the draft to the marks. */
  async function sync() {
    let { mealId } = state;
    if (!mealId) {
      // Only from the second on: the draft begins with all that is marked then.
      if (state.marked.size < 2) return;
      mealId = await startNewMeal(db);
      written = new Set();
      set({ mealId });
    }
    const draft = await readMealDraft(db, mealId);
    if (!draft) return;
    const has = idsOf(draft.items);
    const wanted = state.marked;
    const added = [...wanted].filter((id) => !has.has(id));
    const fresh = await make(added.filter((id) => !put.has(id)));
    for (const item of fresh) given.set(item.foodId!, item.grams);
    const byId = new Map(fresh.map((i) => [i.foodId!, i]));
    await db.transaction('rw', db.kv, async () => {
      const now = await readMealDraft(db, mealId);
      if (!now) return;
      const stays = now.items.filter((i) => !i.foodId || wanted.has(i.foodId));
      for (const i of now.items) if (i.foodId && !wanted.has(i.foodId)) put.set(i.foodId, i);
      const there = idsOf(stays);
      const more = added.flatMap((id) => (there.has(id) ? [] : (put.get(id) ?? byId.get(id) ?? [])));
      const items = [...stays, ...more].slice(0, MAX_ITEMS);
      written = idsOf(items);
      if (more.length === 0 && stays.length === now.items.length) return;
      await writeMealDraft(db, { ...now, items });
      set({ writes: state.writes + 1 });
    });
    await remember();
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
    clear(): Promise<(() => Promise<void>) | null> {
      const { mealId, marked } = state;
      if (!mealId) {
        set({ marked: new Set() });
        return Promise.resolve(null);
      }
      // At once, so that Esc never waits for the draft.
      set({ marked: new Set() });
      return inTurn(async () => {
        const draft = await readMealDraft(db, mealId);
        const photo = draft ? await readMealDraftPhoto(db, mealId) : null;
        const start = given;
        await clearMealDraft(db, mealId);
        await drop();
        const touched =
          draft &&
          (draft.name.trim() ||
            draft.cookedGrams ||
            draft.photo !== 'keep' ||
            draft.items.some((i) => !i.foodId || start.get(i.foodId) !== i.grams));
        if (!touched) return null;
        return () =>
          inTurn(async () => {
            await writeMealDraft(db, draft);
            if (photo) await setMealDraftPhoto(db, mealId, photo);
            given = start;
            written = idsOf(draft.items);
            set({ mealId, marked: new Set([...marked, ...written]), writes: state.writes + 1 });
            await remember();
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
        const ids = idsOf(draft.items);
        if (draft.items.length === 0) {
          await clearMealDraft(db, mealId);
          return drop();
        }
        const gone = [...written].filter((id) => !ids.has(id));
        const come = [...ids].filter((id) => !written.has(id));
        written = ids;
        if (!gone.length && !come.length) return;
        const marked = new Set([...state.marked, ...come]);
        for (const id of gone) marked.delete(id);
        set({ marked });
      });
    },
    /** After a reload: the marks are the draft's foods. */
    restore(): Promise<void> {
      return inTurn(async () => {
        if (state.mealId || state.marked.size) return;
        const stored = (await db.kv.get(KEY))?.value as Stored | undefined;
        if (!stored) return;
        const draft = await readMealDraft(db, stored.mealId);
        if (!draft?.items.length) return void (await db.kv.delete(KEY));
        written = idsOf(draft.items);
        given = new Map(stored.given);
        set({ mealId: stored.mealId, marked: new Set(written) });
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
