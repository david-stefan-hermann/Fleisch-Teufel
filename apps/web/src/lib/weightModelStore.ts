import {
  bodyProfile,
  buildWeightModel,
  creditOf,
  dailyRows,
  get,
  isLosing,
  kcalGoalForDate,
  modelDays,
  modelStart,
  N,
  SETTINGS_ID,
  tdee,
  type DailyRow,
  type Goal,
  type ISODate,
  type ModelDay,
  type Settings,
  type Versioned,
  type WaterPhase,
  type WeightEntry,
  type WeightModel,
} from '@ft/shared';
import { liveQuery, type Subscription } from 'dexie';
import type { UserDb } from '@/db/dexie';
import { mealRecordsFor } from '@/db/diaryMeals';
import { sameButLook } from '@/db/settings';
import { addMonths, firstOfMonth, lastOfMonth, monthOf, type Month } from '@/lib/calendar';

export interface WeightModels {
  /** The days the model ran on, from its start (`modelStart`) to today. */
  days: ModelDay[];
  /** All weigh-ins. */
  weights: WeightEntry[];
  phases: WaterPhase[];
  /** Null with fewer than two weigh-ins since the start. `trend` is calculated on first use: only the chart needs it. */
  models: { kcal: WeightModel; readonly trend: WeightModel | null } | null;
}

/** What can change without the diary: weigh-ins, goals and settings. */
interface Basis {
  weights: WeightEntry[];
  goals: Goal[];
  settings: Settings | undefined;
}

/** Kept this long after the last page has gone, so that going on to the next one reads nothing again. */
const LINGER_MS = 5000;

const readBasis = async (db: UserDb): Promise<Basis> => {
  const [weights, goals, settings] = await Promise.all([
    db.weightEntries.toArray(),
    db.goals.toArray(),
    db.settings.get(SETTINGS_ID),
  ]);
  return { weights: weights.filter((w) => !w.deleted), goals: goals.filter((g) => !g.deleted), settings };
};

const isSameList = (a: readonly Versioned[], b: readonly Versioned[]) =>
  a.length === b.length && a.every((r, i) => r.id === b[i]!.id && r.updatedAt === b[i]!.updatedAt);

/** Read again without a change that counts: only the look of the app changed in the settings. */
const isSameBasis = (a: Basis, b: Basis) =>
  (a.settings && b.settings ? sameButLook(a.settings, b.settings) : a.settings === b.settings) &&
  isSameList(a.weights, b.weights) &&
  isSameList(a.goals, b.goals);

/**
 * The diary days of a month, still without their targets (`withTargets`). Without a Dexie filter (a cursor, several times slower); a month at a time, so the
 * reading of a year never blocks the page for long.
 */
async function readMonth(db: UserDb, month: Month): Promise<DailyRow[]> {
  const [from, to] = [firstOfMonth(month), lastOfMonth(month)];
  const [stored, exercises, notes] = await Promise.all([
    db.foodEntries.where('date').between(from, to, true, true).toArray(),
    db.exerciseEntries.where('date').between(from, to, true, true).toArray(),
    db.dayNotes.where('date').between(from, to, true, true).toArray(),
  ]);
  // The model needs the calories only: the other nutrients are not summed over a year.
  const entries = stored
    .filter((e) => !e.deleted)
    .map((e) => ({ ...e, nutrients: { [N.kcal]: get(e.nutrients, N.kcal) } }));
  const diaryMeals = await mealRecordsFor(db, from, to, entries);
  return dailyRows({ from, to, entries, diaryMeals, exercises, weights: [], goals: [], notes });
}

/** The days with the kcal target each had: the months in memory outlive a change of the goals. */
const withTargets = (rows: DailyRow[], goals: Goal[]): DailyRow[] =>
  rows.map((r) => {
    const goal = kcalGoalForDate(goals, r.date);
    return { ...r, targetKcal: goal.kcal, hasGoal: goal.goalId !== null };
  });

/**
 * What a device database gave while the app runs: the months as few numbers a day, and the last calculation, so
 * the same input is never calculated twice.
 */
interface Memory {
  months: Map<Month, DailyRow[]>;
  calculated: { key: string; models: WeightModels['models'] } | null;
}
const memories = new WeakMap<UserDb, Memory>();

function memoryOf(db: UserDb): Memory {
  let memory = memories.get(db);
  if (!memory) memories.set(db, (memory = { months: new Map(), calculated: null }));
  return memory;
}

function calculate(memory: Memory, basis: Basis, rows: DailyRow[], today: ISODate): WeightModels {
  const { weights, goals, settings } = basis;
  const phases = settings?.waterPhases ?? [];
  const first = modelStart(weights, today);
  if (!first) return { days: [], weights, phases, models: null };
  const days = modelDays({
    rows: withTargets(rows, goals),
    weights,
    from: first.date,
    to: today,
    credit: creditOf(settings),
    losing: isLosing(settings),
  });
  const profile = settings ? bodyProfile(settings, first.kg, first.date) : null;
  const startMaintenance =
    profile && settings ? Math.round(tdee(profile, settings.activityLevel)) : undefined;
  const key = JSON.stringify([days, phases, startMaintenance]);
  const known = memory.calculated;
  if (known?.key === key) return { days, weights, phases, models: known.models };
  const kcal = buildWeightModel({ days, mode: 'kcal', startMaintenance, phases });
  let trend: WeightModel | null | undefined;
  const models = kcal && {
    kcal,
    get trend() {
      return (trend ??= buildWeightModel({ days, mode: 'trend', phases }));
    },
  };
  memory.calculated = { key, models };
  return { days, weights, phases, models };
}

/** This many of the newest months are always read before a value shows, older ones may come from memory first. */
const AWAITED_MONTHS = 2;

/**
 * The weight model of a device database, shared by every page: read and calculated once however many ask, again
 * when a weigh-in, the diary, the goals or the settings change (only the month that changed is read again). Opened again, the
 * months read before stand at once and are read anew behind it.
 */
class WeightModelStore {
  private readonly listeners = new Set<() => void>();
  private readonly memory: Memory;
  private basis: Basis | null = null;
  private basisSub: Subscription | null = null;
  private readonly monthSubs = new Map<Month, Subscription>();
  /** The months read since the store began. */
  private readonly read = new Set<Month>();
  private value: WeightModels | undefined;
  private error: unknown = null;
  private leaving: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly db: UserDb,
    private readonly today: ISODate,
    private readonly onIdle: () => void,
  ) {
    this.memory = memoryOf(db);
  }

  subscribe = (listener: () => void) => {
    clearTimeout(this.leaving);
    this.listeners.add(listener);
    this.basisSub ??= liveQuery(() => readBasis(this.db)).subscribe({
      next: (basis) => {
        if (this.basis && isSameBasis(this.basis, basis)) return;
        this.basis = basis;
        this.months().forEach((m) => this.watch(m));
        this.update();
      },
      error: this.fail,
    });
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.leaving = setTimeout(this.stop, LINGER_MS);
    };
  };

  /** Undefined while loading. */
  get = (): WeightModels | undefined => {
    if (this.error) throw this.error;
    return this.value;
  };

  /** The months from the start of the model to today, newest first. */
  private months(): Month[] {
    const from = modelStart(this.basis!.weights, this.today)?.date;
    const months: Month[] = [];
    if (from) for (let m = monthOf(this.today); m >= monthOf(from); m = addMonths(m, -1)) months.push(m);
    return months;
  }

  private watch(month: Month) {
    if (this.monthSubs.has(month)) return;
    const sub = liveQuery(() => readMonth(this.db, month)).subscribe({
      next: (rows) => {
        this.memory.months.set(month, rows);
        this.read.add(month);
        this.update();
      },
      error: this.fail,
    });
    this.monthSubs.set(month, sub);
  }

  private update() {
    if (!this.basis) return;
    const months = this.months();
    // A month is still on its way: the last value stands until then.
    if (!months.every((m, i) => (i < AWAITED_MONTHS ? this.read.has(m) : this.memory.months.has(m)))) return;
    const rows = months.flatMap((m) => this.memory.months.get(m)!);
    const value = calculate(this.memory, this.basis, rows, this.today);
    // A month read again without a change: nobody has to draw.
    if (
      this.value?.models === value.models &&
      this.value?.weights === value.weights &&
      this.value.days.length === value.days.length &&
      value.models
    )
      return;
    this.value = value;
    this.listeners.forEach((l) => l());
  }

  private fail = (error: unknown) => {
    this.error = error;
    this.listeners.forEach((l) => l());
  };

  private stop = () => {
    this.basisSub?.unsubscribe();
    this.monthSubs.forEach((s) => s.unsubscribe());
    // As new, should a page still hold it.
    this.basisSub = this.basis = null;
    this.monthSubs.clear();
    this.read.clear();
    this.value = undefined;
    this.onIdle();
  };
}

const stores = new WeakMap<UserDb, Map<ISODate, WeightModelStore>>();

/** The store of `db` for the app's day `today`; it goes by itself once nobody has listened for a while. */
export function weightModelStore(db: UserDb, today: ISODate): WeightModelStore {
  let days = stores.get(db);
  if (!days) stores.set(db, (days = new Map()));
  let store = days.get(today);
  if (!store) {
    const all = days;
    const made: WeightModelStore = new WeightModelStore(db, today, () => {
      if (all.get(today) === made) all.delete(today);
    });
    days.set(today, (store = made));
  }
  return store;
}
