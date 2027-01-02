/**
 * Creates a demo account with one year of invented data (weights, meals with times, trainings, steps, goals,
 * notes, a creatine phase, a holiday, saved meals and trainings, own foods, shopping lists, a week plan, a training plan, progress
 * photos) through the real API, ending today. The same data for the same day; the weight follows the energy balance, so
 * the app computes an expenditure and a forecast. Nothing of it belongs to a real person. Meant for a fresh
 * account; needs a running server with registration open. With the account in the server's `BOLUS_ACCOUNTS` also 90 days
 * of invented glucose readings (SEED_GLUCOSE_DAYS), with hours and a few days missing.
 *
 *   pnpm --filter @ft/api seed:year
 *
 * Environment: API_URL (default http://localhost:3000), SEED_EMAIL (demo@fleisch-teufel.local), SEED_PASSWORD
 * (demo-password).
 */
import {
  addDays,
  computeItem,
  dateRange,
  dayId,
  dayStartOf,
  diffDays,
  EXERCISE_TYPE_MAP,
  get,
  metFor,
  N,
  parseISODate,
  OWN_PLAN_SLOT,
  SHOPPING_STEP,
  shoppingCheckId,
  STEPS_MET,
  STEPS_TYPE_KEY,
  stampTraining,
  stepsValues,
  sumNutrients,
  SYNC_SCHEMAS,
  targetsForDate,
  today,
  trainingKcal,
  trainingRowId,
  uniformWeek,
  weekdayIndex,
  type CustomFood,
  type DayNote,
  type DiaryMeal,
  type ExerciseEntry,
  type ExerciseTemplate,
  type Food,
  type FoodEntry,
  type Goal,
  type Intensity,
  type ISODate,
  type Meal,
  type Pin,
  type PlanExercise,
  type PlanEntry,
  type SessionRow,
  type Settings,
  type SyncTable,
  type TrainingPlan,
  type TrainingSession,
  type WeightEntry,
} from '@ft/shared';
import { createHash } from 'node:crypto';

const baseUrl = process.env.API_URL ?? 'http://localhost:3000';
const email = process.env.SEED_EMAIL ?? 'demo@fleisch-teufel.local';
const password = process.env.SEED_PASSWORD ?? 'demo-password';

let cookie = '';
async function call(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set('cookie', cookie);
  if (typeof init.body === 'string') headers.set('content-type', 'application/json');
  return fetch(baseUrl + path, { ...init, headers });
}

const credentials = JSON.stringify({ email, password });
let auth = await call('/api/auth/register', { method: 'POST', body: credentials });
if (auth.status === 409 || auth.status === 403)
  auth = await call('/api/auth/login', { method: 'POST', body: credentials });
if (!auth.ok) throw new Error(`auth failed: ${auth.status} ${await auth.text()}`);
cookie = /ft_session=[^;]+/.exec(auth.headers.get('set-cookie') ?? '')![0];

const NOW = Date.now();
const TODAY: ISODate = today(new Date(NOW), dayStartOf(null));
const FIRST_DAY: ISODate = addDays(TODAY, -364);
/** The second half year has its own random start and goals. */
const SECOND_HALF: ISODate = addDays(TODAY, -179);
/** The holiday: entries are missing there, never 0. */
const VACATION = { from: addDays(TODAY, -129), to: addDays(TODAY, -118) };
const CREATINE_START = addDays(TODAY, -108);
const LAST_CUT = addDays(TODAY, -94);

let seed = 20261217;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
/** A wall time of the app day `date`; today's times never lie ahead of the clock. */
const msAt = (date: ISODate, h: number, m = 0) => {
  const d = parseISODate(date);
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
  return date === TODAY ? Math.min(at, NOW - 60_000) : at;
};
const base = (id: string) => ({ id, updatedAt: NOW, deleted: false });
/** Whether a time of today has passed (snacks and lunch appear only then). */
const passed = (h: number, m: number) => msAt(TODAY, h, m) < NOW - 60_000;

// ---------------------------------------------------------------- Foods

const customFoods: CustomFood[] = [
  {
    ...base('cf-whey'),
    name: 'Eiweißpulver Vanille',
    brand: 'Hausmarke',
    barcode: '4000000000017',
    unit: 'g',
    nutrients: {
      ENERCC: 384,
      ENERCJ: 1621,
      PROT625: 76,
      FAT: 6.1,
      CHO: 6.4,
      SUGAR: 5.2,
      FASAT: 3.4,
      FIBT: 0.6,
      NACL: 0.6,
    },
    portions: [{ label: 'Messlöffel', grams: 30 }],
  },
  {
    ...base('cf-riegel'),
    name: 'Proteinriegel Haselnuss',
    brand: 'Hausmarke',
    barcode: '4000000000024',
    unit: 'g',
    nutrients: {
      ENERCC: 362,
      ENERCJ: 1514,
      PROT625: 33,
      FAT: 13.5,
      CHO: 24,
      SUGAR: 2.8,
      FASAT: 5.6,
      FIBT: 14,
      NACL: 0.55,
    },
    portions: [{ label: 'Riegel', grams: 45 }],
  },
  {
    ...base('cf-granola'),
    name: 'Granola selbst gemacht',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: {
      ENERCC: 452,
      ENERCJ: 1892,
      PROT625: 11.8,
      FAT: 19.5,
      CHO: 53,
      SUGAR: 14,
      FASAT: 2.6,
      FIBT: 8.9,
      NACL: 0.05,
    },
    portions: [{ label: 'Portion', grams: 50 }],
  },
  {
    ...base('cf-aufstrich'),
    name: 'Paprika-Aufstrich',
    brand: 'Wochenmarkt',
    barcode: null,
    unit: 'g',
    nutrients: {
      ENERCC: 214,
      ENERCJ: 895,
      PROT625: 3.9,
      FAT: 17.8,
      CHO: 8.6,
      SUGAR: 5.1,
      FASAT: 1.9,
      FIBT: 3.2,
      NACL: 1.3,
    },
    portions: [{ label: 'Portion', grams: 25 }],
  },
];

const PORTIONS: Record<string, [string, number][]> = {
  'bls:F503100': [['Stück', 120]],
  'bls:F110100': [['Stück', 150]],
  'bls:E111132': [['Stück', 55]],
  'bls:B121000': [['Scheibe', 50]],
  'bls:B221000': [['Scheibe', 45]],
  'bls:B511000': [['Stück', 55]],
  'bls:Q120000': [['Esslöffel', 10]],
  'bls:S120000': [['Teelöffel', 8]],
  'bls:N410100': [['Tasse', 150]],
  'bls:P192000': [['Flasche', 500]],
};

/** Every catalog food the data uses, from the server's BLS. */
const foods = new Map<string, Food>(
  await Promise.all(
    (
      [
        'C133000',
        'M710100',
        'F503100',
        'F304100',
        'H120100',
        'B121000',
        'E111132',
        'M711100',
        'G561100',
        'M713100',
        'F302100',
        'S120000',
        'H210100',
        'Y562032',
        'C352032',
        'G312152',
        'Q120000',
        'X461913',
        'B221000',
        'T410082',
        'X610042',
        'X522012',
        'U010182',
        'H742902',
        'G568900',
        'X548163',
        'E432032',
        'M306400',
        'C119232',
        'M012200',
        'G520100',
        'K420162',
        'M713200',
        'T121902',
        'G103100',
        'M111200',
        'F110100',
        'S560000',
        'N410100',
        'X912033',
        'P192000',
        'S242000',
        'D130100',
        'Y911360',
        'K130362',
        'Q611000',
        'M402600',
        'G620100',
        'F502100',
        'B511000',
        'X925012',
        'W424000',
      ] as string[]
    ).map(async (code): Promise<[string, Food]> => {
      const res = await call(`/api/foods/${encodeURIComponent(`bls:${code}`)}`);
      if (!res.ok) throw new Error(`food bls:${code} not found (${res.status})`);
      const { food } = (await res.json()) as { food: Food };
      const portions = (PORTIONS[food.id] ?? []).map(([label, grams]) => ({ label, grams }));
      return [food.id, { ...food, portions }];
    }),
  ),
);
for (const f of customFoods)
  foods.set(f.id, {
    id: f.id,
    source: 'custom',
    sourceId: null,
    name: f.name,
    nameEn: null,
    brand: f.brand,
    group: null,
    unit: f.unit,
    nutrients: f.nutrients,
    portions: f.portions,
  });
const foodOf = (key: string) => {
  const f = foods.get(key.startsWith('cf-') ? key : `bls:${key}`);
  if (!f) throw new Error(`food missing: ${key}`);
  return f;
};

function itemOf(key: string, grams: number) {
  const f = foodOf(key);
  const portion = f.portions[0];
  const whole = portion && grams % portion.grams === 0 ? portion : undefined;
  const quantity = whole ? grams / whole.grams : grams;
  const { nutrients } = computeItem({
    per100: f.nutrients,
    portionLabel: whole?.label ?? '1 g',
    quantity,
    portionGrams: whole?.grams ?? 1,
  });
  return {
    foodId: f.id,
    source: f.source,
    name: f.name,
    brand: f.brand,
    grams,
    portionLabel: whole?.label ?? '1 g',
    portionGrams: whole?.grams ?? 1,
    quantity,
    per100: f.nutrients,
    nutrients,
  };
}

// ---------------------------------------------------------------- Meals

type Parts = [string, number][];
const mealOf = (id: string, name: string, parts: Parts, cookedGrams: number | null = null): Meal => ({
  ...base(id),
  name,
  items: parts.map(([k, g]) => itemOf(k, g)),
  photoId: null,
  cookedGrams,
  purgedAt: null,
});

/** Saved meals. */
const meals: Meal[] = [
  mealOf('m-hafer', 'Haferflocken mit Skyr und Banane', [
    ['C133000', 60],
    ['M710100', 200],
    ['F503100', 120],
    ['F304100', 60],
    ['H120100', 15],
  ]),
  mealOf('m-brot-ei', 'Vollkornbrot mit Ei', [
    ['B121000', 100],
    ['E111132', 110],
    ['M711100', 80],
    ['G561100', 80],
  ]),
  mealOf('m-quark', 'Quark mit Himbeeren', [
    ['M713100', 300],
    ['F302100', 120],
    ['S120000', 16],
    ['H210100', 20],
    ['C133000', 30],
  ]),
  mealOf('m-granola', 'Granola mit Skyr', [
    ['cf-granola', 50],
    ['M710100', 250],
    ['F304100', 100],
  ]),
  mealOf(
    'm-haehnchen',
    'Hähnchen-Reis-Pfanne',
    [
      ['Y562032', 180],
      ['C352032', 220],
      ['G312152', 150],
      ['Q120000', 10],
    ],
    540,
  ),
  mealOf('m-linsen', 'Linsen-Eintopf mit Brot', [
    ['X461913', 450],
    ['B221000', 90],
  ]),
  mealOf('m-lachs', 'Lachs mit Kartoffeln und Spinat', [
    ['T410082', 150],
    ['X610042', 280],
    ['X522012', 150],
  ]),
  mealOf(
    'm-chili',
    'Chili con Carne',
    [
      ['U010182', 120],
      ['H742902', 60],
      ['G568900', 200],
      ['C352032', 150],
      ['X548163', 50],
    ],
    610,
  ),
  mealOf(
    'm-bolognese',
    'Nudeln Bolognese',
    [
      ['E432032', 260],
      ['U010182', 100],
      ['G568900', 150],
      ['M306400', 15],
      ['Q120000', 5],
    ],
    520,
  ),
  mealOf('m-couscous', 'Couscous-Salat mit Feta', [
    ['C119232', 220],
    ['M012200', 60],
    ['G520100', 100],
    ['G561100', 120],
    ['Q120000', 10],
  ]),
  mealOf('m-suesskartoffel', 'Ofensüßkartoffel mit Quark', [
    ['K420162', 300],
    ['M713200', 200],
    ['G561100', 80],
  ]),
  mealOf('m-thunfisch', 'Thunfischsalat', [
    ['T121902', 150],
    ['G103100', 80],
    ['G561100', 100],
    ['H742902', 50],
    ['Q120000', 10],
    ['B221000', 45],
  ]),
  mealOf('m-abendbrot', 'Abendbrot', [
    ['B511000', 125],
    ['W424000', 60],
    ['M402600', 40],
    ['Q611000', 10],
    ['G520100', 100],
  ]),
  mealOf('m-shake', 'Eiweißshake', [
    ['cf-whey', 30],
    ['M111200', 300],
  ]),
  mealOf('m-apfel', 'Apfel mit Mandeln', [
    ['F110100', 150],
    ['H210100', 25],
  ]),
];
const mealById = new Map(meals.map((m) => [m.id, m]));
const SLOT_NAMES = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'] as const;
/** A diary meal of its own name, on some training days. */
const PRE_WORKOUT = 'Pre-Workout';

// ---------------------------------------------------------------- Profile and goals

const settings: Settings = {
  ...base('profile'),
  sex: 'male',
  birthDate: '1990-05-01',
  heightCm: 183,
  activityLevel: 'light',
  targetWeightKg: 80,
  weeklyRateKg: -0.43,
  goalKind: 'lose',
  mealNames: [...SLOT_NAMES],
  addExerciseCalories: true,
  onboardedAt: msAt(FIRST_DAY, 9),
  macroPlan: null,
  weightStepKg: null,
  weightRangeKg: null,
  stepsMinimum: null,
  addStepsCalories: true,
  customMealNames: ['Pre-Workout', 'Kuchen bei Oma', 'Grillabend'],
  legacyMealNames: null,
  dayStartHour: 5,
  waterPhases: [{ kind: 'creatine_load', start: CREATINE_START, days: 7, bufferDays: 7, offsetKg: 0.9 }],
  poses: ['Vorne', 'Seite', 'Hinten'],
  goalSince: null,
  glucoseLowMmol: null,
  glucoseHighMmol: null,
  look: null,
};

const week = (kcal: number, weekend: number, p: number, f: number) => {
  const of = (k: number) => ({ kcal: k, proteinG: p, fatG: f, carbsG: Math.round((k - p * 4 - f * 9) / 4) });
  const w = uniformWeek(of(kcal));
  w[5] = of(weekend);
  w[6] = of(weekend);
  return w;
};
const goals: Goal[] = [
  { ...base(dayId.goal(FIRST_DAY)), validFrom: FIRST_DAY, days: week(2150, 2350, 175, 70), micros: {} },
  {
    ...base(dayId.goal(SECOND_HALF)),
    validFrom: SECOND_HALF,
    days: week(1900, 2110, 180, 62),
    micros: {},
  },
  { ...base(dayId.goal(LAST_CUT)), validFrom: LAST_CUT, days: week(1850, 2060, 175, 60), micros: {} },
];

// ---------------------------------------------------------------- Training

const act = (
  typeKey: string,
  minutes: number,
  intensity: Intensity = 'moderate',
  note: string | null = null,
) => ({
  typeKey,
  typeName: EXERCISE_TYPE_MAP.get(typeKey)!.name,
  minutes,
  intensity,
  note,
});
const strength = [...EXERCISE_TYPE_MAP.values()].find((t) => t.category === 'strength')!.key;
const template = (
  id: string,
  name: string,
  items: ReturnType<typeof act>[],
  pinned = false,
): ExerciseTemplate => ({
  ...base(id),
  name,
  ...items[0]!,
  extraItems: items.length > 1 ? items.slice(1) : null,
  pinned,
  photoId: null,
  purgedAt: null,
});
const templates: ExerciseTemplate[] = [
  template('t-ober', 'Oberkörper', [act(strength, 55), act('treadmill', 10, 'light')], true),
  template('t-unter', 'Unterkörper', [act(strength, 60, 'vigorous')], true),
  template('t-lauf', 'Laufrunde', [act('running', 40, 'light')]),
  template('t-rad', 'Radtour', [act('cycling', 90)]),
];
const templateItems = (t: ExerciseTemplate) => [
  { typeKey: t.typeKey, typeName: t.typeName, minutes: t.minutes, intensity: t.intensity, note: t.note },
  ...(t.extraItems ?? []),
];

// ---------------------------------------------------------------- One year, day by day

const foodEntries: FoodEntry[] = [];
const diaryMeals: DiaryMeal[] = [];
const exerciseEntries: ExerciseEntry[] = [];
const weightEntries: WeightEntry[] = [];
const dayNotes: DayNote[] = [];

function logParts(
  date: ISODate,
  slot: number,
  h: number,
  m: number,
  parts: Parts,
  meal?: Meal,
  name?: string,
  part = 0,
) {
  const at = msAt(date, h, m);
  const dmId = part ? `dm-${date}-${slot}-${part}` : dayId.diaryMeal(date, slot);
  if (!diaryMeals.some((d) => d.id === dmId))
    diaryMeals.push({
      ...base(dmId),
      date,
      name: name ?? SLOT_NAMES[slot]!,
      eatenAt: at,
      slot,
      timeEdited: false,
      bolus: null,
    });
  parts.forEach(([key, grams], i) =>
    foodEntries.push({
      ...base(`fe-${date}-${slot}-${part}-${meal?.id ?? 'x'}-${i}`),
      ...itemOf(key, grams),
      date,
      meal: slot,
      loggedAt: at + i,
      mealId: meal?.id ?? null,
      aiAnalysisId: null,
      groupId: meal ? `g-${date}-${slot}-${part}` : null,
      groupName: null,
      photoId: null,
      // As logging writes it: a group of a saved meal has a list of its own, empty without a photo. With
      // null every device would take the list over after its first sync and send the records back.
      photoIds: meal ? [] : null,
      note: null,
      diaryMealId: dmId,
    }),
  );
}

const partsOf = (meal: Meal): Parts => meal.items.map((i) => [i.foodId!.replace('bls:', ''), i.grams!]);
const scaled = (parts: Parts, f: number): Parts =>
  parts.map(([k, g]) => [k, Math.max(5, Math.round((g * f) / 5) * 5)]);
const kcalOf = (parts: Parts) =>
  parts.reduce((s, [k, g]) => s + (get(foodOf(k).nutrients, N.kcal) * g) / 100, 0);

function logTraining(date: ISODate, t: ExerciseTemplate, h: number, weightKg: number) {
  const at = msAt(date, h, 10);
  const items = templateItems(t);
  items.forEach((i, k) => {
    const met = metFor(EXERCISE_TYPE_MAP.get(i.typeKey)!, i.intensity);
    exerciseEntries.push({
      ...base(`ex-${date}-${t.id}-${k}`),
      date,
      typeKey: i.typeKey,
      name: i.typeName,
      minutes: i.minutes,
      intensity: i.intensity,
      met,
      weightKg,
      kcal: trainingKcal(met, weightKg, i.minutes),
      loggedAt: at + k,
      note: null,
      templateId: t.id,
      groupId: `tg-${date}-${t.id}`,
      groupName: null,
      // The same as for a logged meal: a package has its own list from the start.
      photoIds: [],
      steps: null,
      distanceM: null,
      purgedAt: null,
    });
  });
}
function logSteps(date: ISODate, steps: number, weightKg: number) {
  const v = stepsValues({ steps, distanceM: steps * (0.71 + rnd() * 0.04), weightKg });
  exerciseEntries.push({
    ...base(dayId.steps(date)),
    date,
    typeKey: STEPS_TYPE_KEY,
    name: 'Schritte',
    minutes: v.minutes,
    intensity: 'moderate',
    met: STEPS_MET,
    weightKg,
    kcal: v.kcal,
    loggedAt: msAt(date, 22),
    note: null,
    templateId: null,
    groupId: null,
    groupName: null,
    photoIds: null,
    steps,
    distanceM: v.distanceM,
    purgedAt: null,
  });
}

/** Christmas to New Year and Easter: more on the plate. Never in the last two weeks. */
const isFeast = (d: ISODate) =>
  d < addDays(TODAY, -14) &&
  (d.slice(5) >= '12-24' || d.slice(5) <= '01-01' || (d.slice(5) >= '04-03' && d.slice(5) <= '04-06'));
const inVacation = (d: ISODate) => d >= VACATION.from && d <= VACATION.to;
const LUNCH = [
  'm-haehnchen',
  'm-linsen',
  'm-couscous',
  'm-chili',
  'm-suesskartoffel',
  'm-thunfisch',
  'm-bolognese',
];
const DINNER = [
  'm-lachs',
  'm-abendbrot',
  'm-bolognese',
  'm-chili',
  'm-thunfisch',
  'm-haehnchen',
  'm-abendbrot',
];
const BREAKFAST = ['m-hafer', 'm-hafer', 'm-hafer', 'm-quark', 'm-brot-ei', 'm-granola'];
const TREATS: Parts[] = [
  [['X912033', 380]],
  [
    ['Y911360', 260],
    ['K130362', 150],
  ],
  [
    ['X912033', 340],
    ['P192000', 500],
  ],
  [
    ['X925012', 260],
    ['S120000', 16],
  ],
];
const NOTES = [
  'Lange im Büro, spät gegessen',
  'Gut geschlafen, Training lief leicht',
  'Geburtstag im Freundeskreis',
  'Viel unterwegs, wenig Hunger',
];

let level = 94.6;
const CREATINE = settings.waterPhases![0]!;
/** The invented true need without movement (trainings and steps come on top): falls a little with the weight. */
const maintenance = (kg: number) => 2360 + (kg - 85) * 13;

function live(date: ISODate) {
  const early = date < SECOND_HALF;
  const wd = weekdayIndex(date);
  const weekend = wd >= 5;
  const holiday = inVacation(date);
  const isToday = date === TODAY;
  const kg = Math.round(level * 10) / 10;

  // Weighing in the morning: not every day, never on holiday.
  const water =
    date < CREATINE.start ? 0 : Math.min(CREATINE.offsetKg!, (diffDays(CREATINE.start, date) + 1) * 0.13);
  if (!holiday && (isToday || rnd() < 0.86)) {
    const v = level + water + [0.28, 0.12, 0, -0.1, -0.15, -0.05, 0.05][wd]! + gauss() * 0.27;
    weightEntries.push({
      ...base(dayId.weight(date)),
      date,
      kg: Math.round(v * 20) / 20,
      purgedAt: null,
    });
  }

  // Training: Mon and Fri upper body, Wed lower body, Tue or Sat running, sometimes cycling on Sun.
  if (!isToday && !holiday) {
    if ((wd === 0 || wd === 4) && rnd() < 0.86) logTraining(date, templates[0]!, 18, kg);
    if (wd === 2 && rnd() < 0.84) logTraining(date, templates[1]!, 18, kg);
    if (wd === 1 && rnd() < 0.45) logTraining(date, templates[2]!, 19, kg);
    if (wd === 5 && rnd() < 0.6) logTraining(date, templates[2]!, 10, kg);
    if (wd === 6 && date.slice(5) >= '04-01' && date.slice(5) < '10-20' && rnd() < 0.5)
      logTraining(date, templates[3]!, 14, kg);
  }
  logSteps(
    date,
    isToday
      ? 5240
      : Math.max(
          2100,
          Math.round((holiday ? 13500 : weekend ? 7200 : 9300) - (early ? 1700 : 0) + gauss() * 2300),
        ),
    kg,
  );

  const credited = exerciseEntries.filter((x) => x.date === date).reduce((s, x) => s + x.kcal, 0);
  if (isToday) {
    const hafer = mealById.get('m-hafer')!;
    const couscous = mealById.get('m-couscous')!;
    logParts(date, 0, 7, 25, partsOf(hafer), hafer);
    logParts(date, 0, 7, 25, [['N410100', 300]]);
    if (passed(12, 35)) logParts(date, 1, 12, 35, partsOf(couscous), couscous);
    if (passed(14, 5))
      logParts(date, 3, 14, 5, [
        ['F110100', 150],
        ['cf-riegel', 45],
      ]);
  } else if (!(holiday && rnd() < 0.4)) {
    const budget = targetsForDate(goals, date).kcal + credited;
    const want =
      budget * ((holiday ? 1.24 : weekend ? 1.05 : 0.985) + (isFeast(date) ? 0.2 : 0) + gauss() * 0.11);
    const b = mealById.get(pick(BREAKFAST))!;
    const treat = (weekend && rnd() < 0.42) || (holiday && rnd() < 0.7);
    const l = mealById.get(pick(LUNCH))!;
    let d = mealById.get(pick(DINNER))!;
    while (d.id === l.id) d = mealById.get(pick(DINNER))!;
    const snacks: { parts: Parts; meal?: Meal; h: number; own?: string }[] = [];
    const trained = exerciseEntries.some((x) => x.date === date && x.typeKey === strength);
    if (trained)
      snacks.push({ parts: partsOf(mealById.get('m-shake')!), meal: mealById.get('m-shake')!, h: 20 });
    if (rnd() < 0.55)
      snacks.push({
        parts: partsOf(mealById.get('m-apfel')!),
        meal: mealById.get('m-apfel')!,
        // Before strength training the same snack is called "Pre-Workout": the sum of the day stays.
        ...(trained ? { h: 17, own: PRE_WORKOUT } : { h: 15 }),
      });
    if (rnd() < 0.3) snacks.push({ parts: [['S560000', 25]], h: 21 });
    if (rnd() < 0.3) snacks.push({ parts: [['cf-riegel', 45]], h: 16 });
    if (weekend && rnd() < 0.35) snacks.push({ parts: [['D130100', 130]], h: 15 });
    if (weekend && date.slice(5) >= '05-01' && date.slice(5) < '09-20' && rnd() < 0.4)
      snacks.push({ parts: [['S242000', 100]], h: 16 });
    const fixed = kcalOf(partsOf(b)) + snacks.reduce((s, x) => s + kcalOf(x.parts), 0) + 5;
    const lunchParts = partsOf(l);
    const dinnerParts = treat ? pick(TREATS) : partsOf(d);
    const f = Math.min(1.55, Math.max(0.65, (want - fixed) / (kcalOf(lunchParts) + kcalOf(dinnerParts))));
    const half = !holiday && rnd() < 0.045;
    logParts(date, 0, weekend ? 9 : 7, Math.floor(rnd() * 40), partsOf(b), b);
    logParts(date, 0, weekend ? 9 : 7, 40, [['N410100', 300]]);
    if (!half) {
      logParts(date, 1, 12, 15 + Math.floor(rnd() * 44), scaled(lunchParts, f), l);
      logParts(
        date,
        2,
        treat ? 20 : 19,
        Math.floor(rnd() * 50),
        scaled(dinnerParts, f),
        treat ? undefined : d,
      );
      snacks.forEach((s, i) => logParts(date, 3, s.h, Math.floor(rnd() * 50), s.parts, s.meal, s.own, i));
    }
  }

  const eaten = get(sumNutrients(foodEntries.filter((e) => e.date === date).map((e) => e.nutrients)), N.kcal);
  // Days without complete entries were eaten on too: more on holiday, else like the days around.
  const real = eaten > 1300 ? eaten : maintenance(level) + credited + (holiday ? 150 : -430) + gauss() * 200;
  if (!isToday) level += (real - credited - maintenance(level)) / 7700;

  const closed = !isToday && eaten > 1300 && rnd() < 0.55;
  const note = !isToday && rnd() < 0.09 ? pick(NOTES) : '';
  if (closed || note)
    dayNotes.push({ ...base(dayId.note(date)), date, note, completedAt: closed ? msAt(date, 21, 40) : null });
}
// The first half year has its own random numbers, then the second follows.
{
  const [keepSeed, start] = [seed, level];
  seed = 20251218;
  level = 97.4;
  for (const date of dateRange(FIRST_DAY, addDays(SECOND_HALF, -1))) live(date);
  // The transition: the rest up to the second half spreads over all weigh-ins before it.
  const rest = start - level;
  const span = diffDays(FIRST_DAY, SECOND_HALF);
  for (const w of weightEntries)
    w.kg = Math.round((w.kg + (rest * diffDays(FIRST_DAY, w.date)) / span) * 20) / 20;
  [seed, level] = [keepSeed, start];
}
for (const date of dateRange(SECOND_HALF, TODAY)) live(date);

const pins: Pin[] = [
  { ...base('p:meal:m-hafer'), kind: 'meal', ref: 'm-hafer', name: 'Haferflocken mit Skyr und Banane' },
  { ...base('p:meal:m-haehnchen'), kind: 'meal', ref: 'm-haehnchen', name: 'Hähnchen-Reis-Pfanne' },
  { ...base('p:food:bls:M710100'), kind: 'food', ref: 'bls:M710100', name: 'Skyr' },
  { ...base('p:food:cf-whey'), kind: 'food', ref: 'cf-whey', name: 'Eiweißpulver Vanille' },
];

// ---------------------------------------------------------------- Shopping lists

const records: { table: SyncTable; data: { id: string } }[] = [];
const add = (table: SyncTable, data: readonly { id: string }[]) =>
  records.push(...data.map((d) => ({ table, data: d })));

// Entries without a group, groups, ticked entries (`!`).
const shopping: { name: string; entries: string[]; groups: Record<string, string[]> }[] = [
  {
    name: 'Wocheneinkauf',
    entries: ['Backpapier', 'Kaffee, ganze Bohnen'],
    groups: {
      Kühlregal: ['Magerquark 500 g', 'Eiklar', '!Hüttenkäse'],
      'Obst und Gemüse': ['Bananen', 'Brokkoli', '2 Paprika', '!Zwiebeln'],
      Fleischtheke: ['1 kg Hähnchenbrust', 'Rinderhack 5 %'],
    },
  },
  { name: 'Drogerie', entries: ['Zahnpasta', 'Spülmittel', '!Handseife'], groups: {} },
];
shopping.forEach((l, n) => {
  const listId = `sl-${n}`;
  add('shoppingLists', [{ ...base(listId), name: l.name, position: (n + 1) * SHOPPING_STEP } as never]);
  let position = 0;
  const addItems = (entries: string[], groupId: string | null) => {
    for (const entry of entries) {
      const id = `si-${n}-${(position += 1)}`;
      const done = entry.startsWith('!');
      const text = done ? entry.slice(1) : entry;
      add('shoppingItems', [
        { ...base(id), listId, groupId, text, position: position * SHOPPING_STEP } as never,
      ]);
      if (done) add('shoppingChecks', [{ ...base(shoppingCheckId(id)), itemId: id, doneAt: NOW } as never]);
    }
  };
  addItems(l.entries, null);
  Object.entries(l.groups).forEach(([name, entries], i) => {
    const groupId = `sg-${n}-${i}`;
    add('shoppingGroups', [{ ...base(groupId), listId, name, position: (i + 1) * SHOPPING_STEP } as never]);
    addItems(entries, groupId);
  });
});

// ---------------------------------------------------------------- Progress photos

/**
 * A grey baseline JPEG made of flat 8x8 blocks (only DC coefficients): enough for a placeholder without an
 * image library. `shade` gives the grey (0..255) of the block at column `x`, row `y`.
 */
function blockJpeg(cols: number, rows: number, shade: (x: number, y: number) => number) {
  const word = (v: number) => [v >> 8, v & 255];
  const segment = (marker: number, data: number[]) => [0xff, marker, ...word(data.length + 2), ...data];
  const bytes = [
    0xff,
    0xd8,
    // Quantisation 8 everywhere: the DC coefficient of a flat block is then its grey minus 128.
    ...segment(0xdb, [0, ...Array<number>(64).fill(8)]),
    ...segment(0xc0, [8, ...word(rows * 8), ...word(cols * 8), 1, 1, 0x11, 0]),
    // DC: the categories 0..11 as 4-bit codes. AC: only "end of block", the 1-bit code 0.
    ...segment(0xc4, [0x00, 0, 0, 0, 12, ...Array<number>(12).fill(0), 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    ...segment(0xc4, [0x10, 1, ...Array<number>(15).fill(0), 0]),
    ...segment(0xda, [1, 1, 0x00, 0, 63, 0]),
  ];
  let buffer = 0;
  let filled = 0;
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      buffer = (buffer << 1) | ((value >> i) & 1);
      if (++filled === 8) {
        bytes.push(buffer);
        if (buffer === 0xff) bytes.push(0);
        buffer = filled = 0;
      }
    }
  };
  let previous = 0;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const dc = Math.round(shade(x, y)) - 128;
      const diff = dc - previous;
      previous = dc;
      const size = diff === 0 ? 0 : Math.floor(Math.log2(Math.abs(diff))) + 1;
      put(size, 4);
      if (size) put(diff > 0 ? diff : diff + (1 << size) - 1, size);
      put(0, 1);
    }
  if (filled) put((1 << (8 - filled)) - 1, 8 - filled);
  return new Uint8Array([...bytes, 0xff, 0xd9]);
}

/** A drawn figure (head, body, arms, legs) on a soft gradient; `u` and `v` run from 0 to 1. */
function silhouette(pose: string, width: number) {
  const side = pose === 'Seite' ? 0.6 : 1;
  return (u: number, v: number) => {
    const dx = Math.abs(u - 0.5);
    const head = (dx / 0.085) ** 2 + ((v - 0.15) / 0.07) ** 2 <= 1;
    const neck = v > 0.2 && v < 0.25 && dx < 0.035;
    const torso = v >= 0.24 && v < 0.57 && dx < (0.19 - 0.3 * (v - 0.24) * (1 - width + 0.3)) * side * width;
    const arms =
      pose !== 'Seite' && v >= 0.26 && v < 0.6 && Math.abs(dx - 0.21 * width - (v - 0.26) * 0.15) < 0.032;
    const legs = v >= 0.57 && v < 0.94 && dx < 0.15 * side * width && (pose === 'Seite' || dx > 0.022);
    if (head || neck || torso || arms || legs) return pose === 'Hinten' ? 70 : 86;
    return 214 - v * 50;
  };
}

let photos = 0;
for (const [n, back] of [182, 6].entries()) {
  const date = addDays(TODAY, -back);
  const kg = [...weightEntries].reverse().find((w) => w.date <= date)?.kg ?? 90;
  for (const [i, pose] of ['Vorne', 'Seite', 'Hinten'].entries()) {
    const [mediaId, thumbId] = [`demo-photo-${n}-${i}`, `demo-thumb-${n}-${i}`];
    const draw = silhouette(pose, 1 + (kg - 88) / 60);
    const image = (cols: number, rows: number) =>
      blockJpeg(cols, rows, (x, y) => draw((x + 0.5) / cols, (y + 0.5) / rows));
    const big = image(90, 120);
    for (const [id, data] of [
      [mediaId, big],
      [thumbId, image(30, 40)],
    ] as const) {
      const res = await call(`/api/progress-media/${id}`, { method: 'PUT', body: data });
      if (!res.ok) throw new Error(`photo upload failed: ${res.status} ${await res.text()}`);
    }
    add('progressPhotos', [
      {
        ...base(`demo-pp-${n}-${i}`),
        takenAt: `${date}T07:0${i}`,
        date,
        takenAtSource: 'manual',
        pose,
        mediaId,
        thumbId,
        width: 720,
        height: 960,
        bytes: big.length,
        purgedAt: null,
      } as never,
    ]);
    photos++;
  }
}

// ---------------------------------------------------------------- Week plan

/** Per day of this and the next week: a saved meal for breakfast, lunch and dinner (null: none), then own meals. */
const WEEK_PLAN: { meals: (string | null)[]; snack?: string; own?: string; note?: string }[] = [
  { meals: ['m-hafer', 'm-linsen', 'm-lachs'] },
  { meals: ['m-quark', 'm-couscous', 'm-bolognese'], own: 'm-apfel' },
  { meals: ['m-hafer', 'm-haehnchen', 'm-thunfisch'], snack: 'm-shake' },
  { meals: ['m-hafer', 'm-chili', 'm-lachs'] },
  { meals: ['m-hafer', 'm-chili', 'm-abendbrot'], snack: 'm-shake' },
  { meals: ['m-brot-ei', 'm-suesskartoffel', null], own: 'm-apfel', note: 'Essen bei Freunden' },
  { meals: ['m-brot-ei', 'm-haehnchen', 'm-bolognese'] },
  { meals: ['m-hafer', 'm-haehnchen', 'm-abendbrot'], snack: 'm-shake' },
  { meals: ['m-hafer', 'm-linsen', 'm-lachs'], own: 'm-apfel' },
  { meals: ['m-quark', 'm-chili', 'm-thunfisch'], snack: 'm-shake' },
  { meals: ['m-hafer', 'm-couscous', null], own: 'm-apfel' },
  { meals: ['m-hafer', null, null] },
];
const planEntries: PlanEntry[] = WEEK_PLAN.flatMap((day, n) => {
  const date = addDays(TODAY, n - weekdayIndex(TODAY));
  // Of today only the evening: the rest is in the diary.
  if (date < TODAY) return [];
  const rows = [
    ...day.meals.map((mealId, slot) => ({ slot, mealName: null, mealId, name: null as string | null })),
    { slot: 3, mealName: null, mealId: day.snack ?? null, name: null },
    { slot: OWN_PLAN_SLOT, mealName: PRE_WORKOUT, mealId: day.own ?? null, name: null },
    { slot: 2, mealName: null, mealId: null, name: day.note ?? null },
  ];
  return rows
    .filter((r) => (r.mealId ?? r.name) && (date > TODAY || r.slot === 2))
    .map((r, i) => ({
      ...base(`demo-plan-${date}-${i}`),
      date,
      ...r,
      items: null,
      name: r.name ?? mealById.get(r.mealId!)!.name,
      portions: 1,
      position: SHOPPING_STEP,
      loggedAt: null,
    }));
});
add('planEntries', planEntries);

// ---------------------------------------------------------------- Training plan

/** An exercise with the load it begins with (0: body weight) and its repetitions. */
type DemoExercise = [name: string, load: number, from: number, to: number, over?: Partial<PlanExercise>];
const DEMO_UNITS: { id: string; code: string; name: string; template: string; exercises: DemoExercise[] }[] =
  [
    {
      ...{ id: 'demounit0a', code: 'A', name: 'Oberkörper', template: 't-ober' },
      exercises: [
        ['Bankdrücken', 50, 6, 10, { warmup: 2 }],
        ['Rudern am Kabel', 45, 8, 12, { warmup: 1 }],
        ['Schulterdrücken', 30, 8, 12, { superset: true }],
        ['Seitheben', 8, 12, 15],
        ['Unterarmstütz', 0, 30, 60, { seconds: true, load: 'body', sets: 2 }],
      ],
    },
    {
      ...{ id: 'demounit0b', code: 'B', name: 'Unterkörper', template: 't-unter' },
      exercises: [
        ['Kniebeuge', 70, 6, 10, { warmup: 2 }],
        ['Rumänisches Kreuzheben', 60, 8, 12],
        ['Ausfallschritte', 14, 10, 12, { perSide: true }],
        ['Wadenheben', 40, 12, 15],
      ],
    },
  ];
const demoExerciseId = (unit: number, i: number) => `demoex${unit}00${i}`;
const trainingPlan: TrainingPlan = {
  ...base('demo-training-plan'),
  name: 'Zwei Tage im Wechsel',
  units: DEMO_UNITS.map(({ id, code, name, exercises }, unit) => ({
    ...{ id, code, name },
    exercises: exercises.map(([exercise, , from, to, over], i) => ({
      ...{ id: demoExerciseId(unit, i), name: exercise, warmup: 0, sets: 3, from, to, seconds: false },
      ...{ perSide: false, load: 'kg', superset: false, alt: null, note: '', clip: null },
      ...over,
    })),
  })),
  cycle: DEMO_UNITS.map((u) => u.id),
  purgedAt: null,
};
const trainingSessions: TrainingSession[] = [];
const trainingRows: SessionRow[] = [];
/** As a device stamps them: the first change of each on a device is then no conflict. */
const DEMO_DEVICE = 'demoyear';
DEMO_UNITS.forEach((unit, u) => {
  // The days of the last 12 weeks this training is in the diary; that entry stays the only one (`logged` null).
  const logged = exerciseEntries.filter(
    (e) => e.templateId === unit.template && e.typeKey === strength && e.date > addDays(TODAY, -84),
  );
  logged.forEach((entry, n) => {
    const sessionId = `ts:${unit.id}:${entry.date}:0`;
    trainingSessions.push(
      stampTraining(
        'trainingSessions',
        undefined,
        {
          ...{
            ...base(sessionId),
            planId: trainingPlan.id,
            unitId: unit.id,
            unitName: `${unit.code} ${unit.name}`,
          },
          ...{ date: entry.date, state: 'done', log: null, baseMs: null, minutes: Math.round(entry.minutes) },
          ...{ logged: null, seen: null, marks: null, purgedAt: null },
        },
        DEMO_DEVICE,
      ),
    );
    unit.exercises.forEach(([name, load, from, to], i) => {
      const { warmup, sets } = trainingPlan.units[u]!.exercises[i]!;
      const made = (l: number, r: number) => ({
        ...{ l: String(l).replace('.', ','), r: String(r), done: true, at: null, open: null, auto: false },
      });
      // A little more every third time, the repetitions grow in between.
      const now = load && load + Math.floor(n / 3) * 2.5;
      const reps = (set: number) => Math.min(to, from + ((n % 3) + 1) * Math.round((to - from) / 3) - set);
      const exerciseId = demoExerciseId(u, i);
      trainingRows.push(
        stampTraining(
          'trainingRows',
          undefined,
          {
            ...{ ...base(trainingRowId(sessionId, exerciseId)), sessionId, exerciseId, name, position: i },
            ...{ extra: false, target: null, added: null, skipped: false, by: null, seen: null, marks: null },
            sets: Object.fromEntries([
              ...Array.from({ length: warmup }, (_, w) => [`W${w + 1}`, made(Math.round(now / (3 - w)), 12)]),
              ...Array.from({ length: sets }, (_, s) => [String(s + 1), made(now, reps(s))]),
            ]),
          },
          DEMO_DEVICE,
        ),
      );
    });
  });
});
add('trainingPlans', [trainingPlan]);
add('trainingSessions', trainingSessions);
add('trainingRows', trainingRows);

// ---------------------------------------------------------------- Push

add('settings', [settings]);
add('goals', goals);
add('customFoods', customFoods);
add(
  'foodPortions',
  Object.entries(PORTIONS).flatMap(([foodId, list]) =>
    list.map(([label, grams], i) => ({ ...base(`fp-${foodId}-${i}`), foodId, label, grams })),
  ),
);
add('meals', meals);
add('exerciseTemplates', templates);
add('diaryMeals', diaryMeals);
add('foodEntries', foodEntries);
add('exerciseEntries', exerciseEntries);
add('weightEntries', weightEntries);
add('dayNotes', dayNotes);
add('pins', pins);

// Fail here with the field's name, not with a list of rejected records.
for (const r of records) SYNC_SCHEMAS[r.table].parse(r.data);
// The server takes 4 MB per request.
for (let i = 0; i < records.length; i += 300) {
  const res = await call('/api/sync/push', {
    method: 'POST',
    body: JSON.stringify({ records: records.slice(i, i + 300) }),
  });
  if (!res.ok) throw new Error(`push failed: ${res.status} ${await res.text()}`);
  const { rejected } = (await res.json()) as { rejected: unknown[] };
  if (rejected.length) throw new Error(`rejected: ${JSON.stringify(rejected.slice(0, 3))}`);
}

// ---------------------------------------------------------------- Glucose readings

/**
 * Invented glucose readings, one every 5 minutes: a slow swing over the night and the day, a rise after every logged meal
 * by its carbs, a calm noise. Nothing in it follows a model of a body. Missing: two hours at every change of the sensor,
 * now and then some hours, and three whole days.
 */
function glucoseReadings(days: number): { date: number; sgv: number }[] {
  const STEP = 5 * 60_000;
  const end = NOW - 2 * 60_000;
  const meals = diaryMeals
    .filter((m) => !m.deleted)
    .map((m) => ({
      at: m.eatenAt,
      carbs: foodEntries
        .filter((e) => e.diaryMealId === m.id)
        .reduce((sum, e) => sum + get(e.nutrients, N.carbs), 0),
      delay: 40 + rnd() * 25,
      rise: 0.7 + rnd() * 0.9,
    }))
    .sort((a, b) => a.at - b.at);
  const off: [number, number][] = [];
  for (let d = 8; d < days; d += 10) off.push([end - d * 86_400_000, 2 * 3_600_000]);
  for (let d = 3; d < days; d += 6)
    off.push([end - d * 86_400_000 + rnd() * 50_000_000, (1 + rnd() * 5) * 3_600_000]);
  if (days > 40) off.push([msAt(addDays(TODAY, -37), 6), 3 * 86_400_000]);
  const out: { date: number; sgv: number }[] = [];
  let noise = 0;
  let firstMeal = 0;
  for (let at = end - days * 86_400_000; at <= end; at += STEP) {
    noise = noise * 0.93 + gauss() * 3.4;
    const hour = new Date(at).getHours() + new Date(at).getMinutes() / 60;
    let v = 116 + 14 * Math.sin(((hour - 3) / 24) * 2 * Math.PI) + noise * 2;
    while (firstMeal < meals.length && meals[firstMeal]!.at < at - 5 * 3_600_000) firstMeal++;
    for (let i = firstMeal; i < meals.length && meals[i]!.at < at; i++) {
      const m = meals[i]!;
      const t = (at - m.at) / 60_000 / m.delay;
      v += m.carbs * m.rise * t * Math.exp(1 - t) - (m.carbs * m.rise * 0.45 * t * t * Math.exp(2 - t)) / 4;
    }
    if (off.some(([from, long]) => at >= from && at < from + long)) continue;
    // A sensor is never exact to the second.
    out.push({ date: Math.round(at + gauss() * 1500), sgv: Math.round(Math.min(380, Math.max(48, v))) });
  }
  return out;
}

const access = await call('/api/glucose/token', { method: 'POST' });
let glucose = 0;
if (access.ok) {
  const { token } = (await access.json()) as { token: string };
  const secret = createHash('sha1').update(token).digest('hex');
  const readings = glucoseReadings(Number(process.env.SEED_GLUCOSE_DAYS ?? 90));
  for (let i = 0; i < readings.length; i += 1000) {
    const res = await fetch(`${baseUrl}/api/v1/entries`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'api-secret': secret },
      body: JSON.stringify(
        readings.slice(i, i + 1000).map((r) => ({ ...r, type: 'sgv', direction: 'Flat' })),
      ),
    });
    if (!res.ok) throw new Error(`glucose upload failed: ${res.status}`);
  }
  glucose = readings.length;
}

const counts = new Map<string, number>();
for (const r of records) counts.set(r.table, (counts.get(r.table) ?? 0) + 1);
console.log(`Demo year ${FIRST_DAY} to ${TODAY} for ${email} (password: ${password}) on ${baseUrl}:`);
for (const [table, n] of counts) console.log(`  ${table}: ${n}`);
console.log(`  progress photos with images: ${photos}`);
console.log(`  glucose readings: ${glucose || 'none (the account is not in BOLUS_ACCOUNTS)'}`);
