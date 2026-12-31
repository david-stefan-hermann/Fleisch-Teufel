import {
  addDays,
  dateRange,
  dayId,
  eatenAtOf,
  uniformWeek,
  type DayNote,
  type DiaryMeal,
  type ExerciseEntry,
  type FoodEntry,
  type Goal,
  type ISODate,
  type Settings,
  type WeightEntry,
} from '@ft/shared';
import { DEFAULT_SETTINGS } from '@/db/settings';

/** Records of a made-up account for the tests of the desktop data: the same for the same arguments. */
export interface Account {
  settings: Settings;
  goals: Goal[];
  weights: WeightEntry[];
  entries: FoodEntry[];
  exercises: ExerciseEntry[];
  meals: DiaryMeal[];
  notes: DayNote[];
}
const base = { updatedAt: 1, deleted: false };
const uuid = (n: number) => `00000000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

export const food = (id: number, date: ISODate, meal: number, kcal: number, more: Partial<FoodEntry> = {}) =>
  ({
    ...base,
    id: uuid(id),
    date,
    meal,
    loggedAt: eatenAtOf(date, 8 + meal * 5, id % 60),
    foodId: `bls:${id % 40}`,
    source: 'bls',
    name: `Essen ${id % 40}`,
    brand: null,
    grams: 100,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: {
      ENERCC: kcal,
      PROT625: kcal * 0.06,
      FAT: kcal * 0.035,
      CHO: kcal * 0.11,
      FIBT: 4,
      SUGAR: 9,
      FASAT: 5,
      NACL: 0.8,
    },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...more,
  }) as FoodEntry;

export const weighIn = (date: ISODate, kg: number): WeightEntry =>
  ({ ...base, id: dayId.weight(date), date, kg }) as WeightEntry;

export const goalFrom = (validFrom: ISODate, kcal: number, micros: Goal['micros'] = {}): Goal => ({
  ...base,
  id: dayId.goal(validFrom),
  validFrom,
  days: uniformWeek({ kcal, proteinG: 170, fatG: 75, carbsG: 230 }),
  micros,
});

export const settingsOf = (more: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  sex: 'male',
  birthDate: '1990-05-01',
  heightCm: 180,
  activityLevel: 'light',
  goalKind: 'lose',
  weeklyRateKg: -0.5,
  ...more,
});

export function account(from: ISODate, to: ISODate, perMeal = 3, settings: Partial<Settings> = {}): Account {
  const out: Account = {
    settings: settingsOf(settings),
    goals: [goalFrom(from, 2300), goalFrom(addDays(to, -20), 2100, { FIBT: 35 })],
    weights: [],
    entries: [],
    exercises: [],
    meals: [],
    notes: [],
  };
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let n = 1;
  dateRange(from, to).forEach((date, i) => {
    if (i % 4 !== 3) out.weights.push(weighIn(date, Math.round((90 - i * 0.02 + random()) * 10) / 10));
    // Every eleventh day only breakfast was logged, every thirteenth nothing.
    const meals = i % 13 === 12 ? 0 : i % 11 === 10 ? 1 : 4;
    for (let slot = 0; slot < meals; slot++) {
      // Older days have no meal records.
      const recorded = i % 3 !== 0;
      const id = uuid(5_000_000 + n);
      if (recorded)
        out.meals.push({
          ...base,
          id,
          date,
          name: ['Frühstück', 'Mittagessen', 'Abendessen', 'Pre-Workout'][slot]!,
          eatenAt:
            slot === 3 && i % 5 === 0 ? eatenAtOf(date, 1, 0, true) : eatenAtOf(date, 7 + slot * 5, 30),
          slot,
          timeEdited: false,
          bolus: null,
        });
      for (let k = 0; k < perMeal; k++)
        out.entries.push(
          food(n++, date, slot, Math.round((1500 + random() * 1300) / 4 / perMeal), {
            diaryMealId: recorded ? id : null,
            deleted: n % 50 === 0,
          }),
        );
    }
    const sport = (id: string, typeKey: string, kcal: number, steps: number | null) =>
      out.exercises.push({
        ...base,
        id,
        date,
        typeKey,
        name: typeKey,
        minutes: 45,
        intensity: 'moderate',
        met: 5,
        weightKg: 88,
        kcal,
        loggedAt: eatenAtOf(date, 18, 10),
        note: null,
        templateId: null,
        groupId: null,
        steps,
        distanceM: steps && steps * 0.7,
      } as ExerciseEntry);
    if (i % 2) sport(uuid(9_000_000 + i), 'strength', 260, null);
    sport(dayId.steps(date), 'steps', 180, 8000 + (i % 7) * 500);
    // A stray copy: never counted.
    if (i % 9 === 0) sport(uuid(9_500_000 + i), 'steps', 500, 9000);
    if (i % 17 === 0)
      out.notes.push({ ...base, id: dayId.note(date), date, note: '', completedAt: eatenAtOf(date, 22, 0) });
  });
  return out;
}
