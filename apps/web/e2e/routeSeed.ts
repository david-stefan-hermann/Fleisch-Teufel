import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addDays,
  EXERCISE_TYPES,
  metFor,
  stepsValues,
  SYNC_SCHEMAS,
  trainingKcal,
  type Intensity,
  type SyncRecordMap,
  type SyncTable,
} from '@ft/shared';
import type { Page } from '@playwright/test';
import { appDay } from './days';
import type { SeedRefs } from './routeList';

/**
 * An account with something on every page (route run, screenshots): today and yesterday with meals
 * (a group from a saved meal, a group with two photos, single and quick entries), a saved meal, an own
 * food, a saved training logged as a package plus a single training, steps, weigh-ins over four weeks,
 * a creatine phase, a progress photo, day notes and one deleted record per trash section. Written as
 * another device would leave it on the server (like `historySeed.ts`); the app loads it by the sync on
 * the next page load. Every record is checked against the shared schemas before it is sent. Dates are
 * the app's days of the browser (day start 5:00), so the account looks the same on every day.
 */

const BLS = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../public/data/bls-compact.json'), 'utf8'),
) as { keys: string[]; rows: (string | number)[][] };

/** Per-100 g values of a BLS food from the compact catalog (what the app copies into an entry). */
function blsFood(code: string): { id: string; name: string; per100: Record<string, number> } {
  const row = BLS.rows.find((r) => r[0] === code);
  if (!row) throw new Error(`BLS ${code} missing`);
  const per100: Record<string, number> = {};
  BLS.keys.forEach((k, i) => {
    const v = row[3 + i];
    if (typeof v === 'number') per100[k] = v;
  });
  return { id: `bls:${code}`, name: String(row[1]), per100 };
}

const scale = (per100: Record<string, number>, grams: number) =>
  Object.fromEntries(Object.entries(per100).map(([k, v]) => [k, Math.round(v * grams) / 100]));

type Rec = { [K in SyncTable]: { table: K; data: Omit<SyncRecordMap[K], 'updatedAt'> } }[SyncTable];

/** A JPEG drawn in the page (a plate or a person in two colors), uploaded to `path`. */
async function uploadImage(
  page: Page,
  path: string,
  colors: [string, string],
  size: [number, number],
): Promise<number> {
  return page.evaluate(
    async ({ path, colors, size }) => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = size;
      const g = canvas.getContext('2d')!;
      const grad = g.createLinearGradient(0, 0, size[0], size[1]);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(1, colors[1]);
      g.fillStyle = grad;
      g.fillRect(0, 0, size[0], size[1]);
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.ellipse(size[0] / 2, size[1] / 2, size[0] / 3, size[1] / 3, 0, 0, Math.PI * 2);
      g.fill();
      const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/jpeg', 0.85));
      const r = await fetch(path, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: blob });
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return blob.size;
    },
    { path, colors, size },
  );
}

export async function seedRoutes(page: Page): Promise<SeedRefs> {
  const today = await appDay(page, 0);
  const yesterday = addDays(today, -1);
  const day = (n: number) => addDays(today, n);
  /** Epoch ms of a local wall time in the browser's zone. */
  const at = (date: string, hm: string) =>
    page.evaluate(([d, t]) => new Date(`${d}T${t}:00`).getTime(), [date, hm] as const);

  const refs: SeedRefs = {
    today,
    yesterday,
    ownFoodId: 'seed-food-quark',
    ownSportId: 'seed-sport-sup',
    blsFoodId: 'bls:F110100',
    mealId: 'seed-meal-bowl',
    breakfastId: 'seed-dm-today-0',
    photoGroupId: 'seed-g-pasta',
    entryId: 'seed-e-banana',
    quickEntryId: 'seed-e-cappuccino',
    templateId: 'seed-training-upper',
    trainingGroupId: 'seed-xg-1',
    exerciseEntryId: 'seed-x-run',
    progressPhotoId: 'seed-pp-1',
    shoppingListId: 'seed-sl-1',
  };

  // Images first, as the phone uploads them before the records.
  for (const id of ['seed-mp-1', 'seed-mp-2'])
    await uploadImage(
      page,
      `/api/photos/${id}`,
      id.endsWith('1') ? ['#c0392b', '#f39c12'] : ['#27ae60', '#f1c40f'],
      [800, 600],
    );
  const photoBytes: Record<string, number> = {};
  for (const id of ['seed-pm-1', 'seed-pt-1', 'seed-pm-2', 'seed-pt-2']) {
    const big = id.startsWith('seed-pm');
    photoBytes[id] = await uploadImage(
      page,
      `/api/progress-media/${id}`,
      ['#5d6d7e', '#d5dbdb'],
      big ? [900, 1200] : [240, 320],
    );
  }

  const apple = blsFood('F110100');
  const banana = blsFood('F503100');
  const pasta = blsFood('E401032');
  const sauce = blsFood('X321263');
  const quark = {
    id: refs.ownFoodId,
    // Long names: every row runs them (`RowTitle`), the checks see running names.
    name: 'Magerquark Hausmarke cremig gerührt mit Vanille',
    per100: {
      ENERCC: 67,
      ENERCJ: 284,
      PROT625: 12,
      FAT: 0.2,
      CHO: 4,
      FIBT: 0,
      SUGAR: 4,
      FASAT: 0.1,
      NACL: 0.1,
    },
  };
  const item = (
    f: { id: string; name: string; per100: Record<string, number> },
    grams: number,
    source: 'bls' | 'custom',
    portion: { label: string; grams: number; quantity: number } | null = null,
  ) => ({
    foodId: f.id,
    source,
    name: f.name,
    brand: source === 'custom' ? 'Eigenmarke' : null,
    grams,
    // Without a portion the app counts grams in the base unit "1 g" (`logItems`); a null label is a
    // quick entry, and the amount editor would read 250 g as 250 portions.
    portionLabel: portion?.label ?? '1 g',
    portionGrams: portion?.grams ?? 1,
    quantity: portion?.quantity ?? grams,
    per100: f.per100,
    nutrients: scale(f.per100, grams),
  });

  const entryBase = {
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
  };
  const records: Rec[] = [];
  const add = (r: Rec) => records.push(r);

  add({
    table: 'settings',
    data: {
      id: 'profile',
      deleted: false,
      sex: 'male',
      birthDate: '1990-04-12',
      heightCm: 182,
      activityLevel: 'light',
      targetWeightKg: 80,
      weeklyRateKg: -0.43,
      goalKind: 'lose',
      mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
      addExerciseCalories: true,
      onboardedAt: await at(day(-30), '09:00'),
      macroPlan: null,
      weightStepKg: null,
      weightRangeKg: null,
      stepsMinimum: null,
      addStepsCalories: null,
      customMealNames: ['Zweites Frühstück'],
      legacyMealNames: null,
      dayStartHour: null,
      waterPhases: [{ kind: 'creatine_load', start: day(-20), days: 7, bufferDays: 7, offsetKg: null }],
      poses: null,
      goalSince: null,
      glucoseLowMmol: null,
      glucoseHighMmol: null,
      look: null,
    },
  });
  add({
    table: 'goals',
    data: {
      id: `g:${day(-30)}`,
      deleted: false,
      validFrom: day(-30),
      days: Array.from({ length: 7 }, () => ({ kcal: 2200, proteinG: 175, fatG: 70, carbsG: 220 })),
      micros: {},
    },
  });

  // Weigh-ins every third day over four weeks, slowly going down; one deleted (trash "Gewicht").
  for (let n = 27; n >= 0; n -= 3)
    add({
      table: 'weightEntries',
      data: {
        id: `w:${day(-n)}`,
        deleted: false,
        date: day(-n),
        kg: Math.round((84 + n * 0.06) * 10) / 10,
        purgedAt: null,
      },
    });
  add({
    table: 'weightEntries',
    data: { id: `w:${day(-1)}`, deleted: true, date: day(-1), kg: 85.9, purgedAt: null },
  });

  add({
    table: 'customFoods',
    data: {
      id: quark.id,
      deleted: false,
      name: quark.name,
      brand: 'Eigenmarke',
      barcode: '4006040000001',
      unit: 'g',
      nutrients: quark.per100,
      portions: [{ label: 'Becher', grams: 250 }],
    },
  });

  add({
    table: 'exerciseTypes',
    data: { id: refs.ownSportId, deleted: false, name: 'Stand-up-Paddling auf dem See', met: 6 },
  });

  // One of each in the trash.
  add({
    table: 'customFoods',
    data: {
      id: 'seed-food-deleted',
      deleted: true,
      name: 'Proteinriegel Schoko-Karamell mit Erdnüssen',
      brand: 'Eigenmarke',
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 385 },
      portions: [],
    },
  });
  add({
    table: 'exerciseTypes',
    data: { id: 'seed-sport-deleted', deleted: true, name: 'Bouldern', met: 5.8 },
  });

  const bowlItems = [
    item(apple, 150, 'bls'),
    item(quark, 250, 'custom', { label: 'Becher', grams: 250, quantity: 1 }),
  ];
  add({
    table: 'meals',
    data: {
      id: refs.mealId,
      deleted: false,
      name: 'Quark-Bowl mit Beeren, Honig und gerösteten Mandeln',
      items: bowlItems,
      photoId: 'seed-mp-2',
      cookedGrams: null,
      purgedAt: null,
    },
  });
  add({
    table: 'meals',
    data: {
      id: 'seed-meal-deleted',
      deleted: true,
      name: 'Alter Nudelsalat',
      items: [item(pasta, 200, 'bls')],
      photoId: null,
      cookedGrams: null,
      purgedAt: null,
    },
  });

  // Today: breakfast (saved meal as a group, a banana), lunch (a group with two photos, a quick entry).
  const t0 = await at(today, '08:00');
  const t1 = await at(today, '12:30');
  add({
    table: 'diaryMeals',
    data: {
      id: refs.breakfastId,
      deleted: false,
      date: today,
      name: 'Frühstück',
      eatenAt: t0,
      slot: 0,
      timeEdited: false,
      bolus: null,
    },
  });
  add({
    table: 'diaryMeals',
    data: {
      id: 'seed-dm-today-1',
      deleted: false,
      date: today,
      name: 'Mittagessen',
      eatenAt: t1,
      slot: 1,
      timeEdited: true,
      bolus: null,
    },
  });
  bowlItems.forEach((it, k) =>
    add({
      table: 'foodEntries',
      data: {
        ...entryBase,
        ...it,
        id: `seed-e-bowl-${k}`,
        deleted: false,
        date: today,
        meal: 0,
        loggedAt: t0 + k,
        mealId: refs.mealId,
        groupId: 'seed-g-bowl',
        photoId: 'seed-mp-2',
        photoIds: ['seed-mp-2'],
        diaryMealId: refs.breakfastId,
      },
    }),
  );
  add({
    table: 'foodEntries',
    data: {
      ...entryBase,
      ...item(banana, 120, 'bls', { label: 'Stück (120 g)', grams: 120, quantity: 1 }),
      id: refs.entryId,
      deleted: false,
      date: today,
      meal: 0,
      loggedAt: t0 + 60_000,
      diaryMealId: refs.breakfastId,
    },
  });
  [item(pasta, 250, 'bls'), item(sauce, 150, 'bls')].forEach((it, k) =>
    add({
      table: 'foodEntries',
      data: {
        ...entryBase,
        ...it,
        id: `seed-e-pasta-${k}`,
        deleted: false,
        date: today,
        meal: 1,
        loggedAt: t1 + k,
        groupId: refs.photoGroupId,
        groupName: 'Nudeln mit Tomatensoße',
        photoId: 'seed-mp-1',
        photoIds: ['seed-mp-1', 'seed-mp-2'],
        diaryMealId: 'seed-dm-today-1',
      },
    }),
  );
  add({
    table: 'foodEntries',
    data: {
      ...entryBase,
      foodId: null,
      source: 'quick',
      name: 'Cappuccino mit Hafermilch',
      brand: null,
      grams: null,
      portionLabel: null,
      portionGrams: null,
      quantity: 1,
      per100: null,
      nutrients: { ENERCC: 120, PROT625: 3, FAT: 5, CHO: 14 },
      note: 'Cappuccino mit Hafermilch\nund ein kleiner Keks',
      id: refs.quickEntryId,
      deleted: false,
      date: today,
      meal: 1,
      loggedAt: t1 + 30 * 60_000,
      diaryMealId: 'seed-dm-today-1',
    },
  });
  add({
    table: 'dayNotes',
    data: {
      id: `n:${today}`,
      deleted: false,
      date: today,
      note: 'Viel Wasser getrunken.',
      completedAt: null,
    },
  });

  // Yesterday: breakfast and dinner, closed.
  const y0 = await at(yesterday, '08:15');
  const y2 = await at(yesterday, '19:00');
  add({
    table: 'diaryMeals',
    data: {
      id: 'seed-dm-y-0',
      deleted: false,
      date: yesterday,
      name: 'Frühstück',
      eatenAt: y0,
      slot: 0,
      timeEdited: false,
      bolus: null,
    },
  });
  add({
    table: 'diaryMeals',
    data: {
      id: 'seed-dm-y-2',
      deleted: false,
      date: yesterday,
      name: 'Abendessen',
      eatenAt: y2,
      slot: 2,
      timeEdited: false,
      bolus: null,
    },
  });
  add({
    table: 'foodEntries',
    data: {
      ...entryBase,
      ...item(quark, 250, 'custom', { label: 'Becher', grams: 250, quantity: 1 }),
      id: 'seed-e-y-quark',
      deleted: false,
      date: yesterday,
      meal: 0,
      loggedAt: y0,
      diaryMealId: 'seed-dm-y-0',
    },
  });
  add({
    table: 'foodEntries',
    data: {
      ...entryBase,
      ...item(banana, 120, 'bls', { label: 'Stück (120 g)', grams: 120, quantity: 1 }),
      id: 'seed-e-y-banana',
      deleted: false,
      date: yesterday,
      meal: 0,
      loggedAt: y0 + 1,
      diaryMealId: 'seed-dm-y-0',
    },
  });
  add({
    table: 'foodEntries',
    data: {
      ...entryBase,
      foodId: null,
      source: 'quick',
      name: 'Pizza Margherita',
      brand: null,
      grams: null,
      portionLabel: null,
      portionGrams: null,
      quantity: 1,
      per100: null,
      nutrients: { ENERCC: 850, PROT625: 34, FAT: 28, CHO: 110 },
      note: 'Pizza Margherita',
      id: 'seed-e-y-pizza',
      deleted: false,
      date: yesterday,
      meal: 2,
      loggedAt: y2,
      diaryMealId: 'seed-dm-y-2',
    },
  });
  add({
    table: 'dayNotes',
    data: {
      id: `n:${yesterday}`,
      deleted: false,
      date: yesterday,
      note: '',
      completedAt: y2 + 3 * 3_600_000,
    },
  });

  // Trainings: a saved one (two activities) logged today as a package, a single run, steps.
  const kg = 84;
  const sport = (key: string, minutes: number, intensity: Intensity) => {
    const type = EXERCISE_TYPES.find((t) => t.key === key)!;
    const met = metFor(type, intensity);
    return {
      typeKey: key,
      name: type.name,
      minutes,
      intensity,
      met,
      weightKg: kg,
      kcal: trainingKcal(met, kg, minutes),
    };
  };
  add({
    table: 'exerciseTemplates',
    data: {
      id: refs.templateId,
      deleted: false,
      name: 'Oberkörper und Lauf im Park mit Intervallen',
      typeKey: 'strength',
      typeName: 'Krafttraining',
      minutes: 45,
      intensity: 'moderate',
      note: 'Bankdrücken 4×8, Rudern 4×10',
      extraItems: [
        { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
      ],
      pinned: true,
      photoId: null,
      purgedAt: null,
    },
  });
  add({
    table: 'exerciseTemplates',
    data: {
      id: 'seed-training-deleted',
      deleted: true,
      name: 'Beintag',
      typeKey: 'strength',
      typeName: 'Krafttraining',
      minutes: 60,
      intensity: 'vigorous',
      note: null,
      extraItems: null,
      pinned: null,
      photoId: null,
      purgedAt: null,
    },
  });
  const tx = await at(today, '17:30');
  const exBase = {
    note: null,
    templateId: null,
    groupId: null,
    groupName: null,
    photoIds: null,
    steps: null,
    distanceM: null,
    purgedAt: null,
    deleted: false,
    date: today,
  };
  add({
    table: 'exerciseEntries',
    data: {
      ...exBase,
      ...sport('strength', 45, 'moderate'),
      id: 'seed-x-g1',
      loggedAt: tx,
      templateId: refs.templateId,
      groupId: refs.trainingGroupId,
      photoIds: ['seed-mp-1', 'seed-mp-2'],
      note: 'Bankdrücken 4×8, Rudern 4×10',
    },
  });
  add({
    table: 'exerciseEntries',
    data: {
      ...exBase,
      ...sport('running', 20, 'light'),
      id: 'seed-x-g2',
      loggedAt: tx + 1,
      templateId: refs.templateId,
      groupId: refs.trainingGroupId,
      photoIds: ['seed-mp-1', 'seed-mp-2'],
    },
  });
  add({
    table: 'exerciseEntries',
    data: { ...exBase, ...sport('running', 30, 'moderate'), id: refs.exerciseEntryId, loggedAt: tx + 2 },
  });
  const stepsDay = (date: string, steps: number, distanceM: number, deleted: boolean, loggedAt: number) => {
    const v = stepsValues({ steps, distanceM, weightKg: kg });
    add({
      table: 'exerciseEntries',
      data: {
        ...exBase,
        id: `s:${date}`,
        deleted,
        date,
        typeKey: 'steps',
        name: 'Schritte',
        minutes: v.minutes,
        intensity: 'moderate',
        met: 3.5,
        weightKg: kg,
        kcal: v.kcal,
        loggedAt,
        steps,
        distanceM: v.distanceM,
      },
    });
  };
  stepsDay(today, 8432, 6100, false, await at(today, '21:00'));
  stepsDay(day(-2), 5120, 3700, true, await at(day(-2), '21:00'));

  // Progress photos: one kept, one in the trash.
  const photo = (id: string, n: number, deleted: boolean, date: string) =>
    add({
      table: 'progressPhotos',
      data: {
        id,
        deleted,
        takenAt: `${date}T07:30`,
        date,
        takenAtSource: 'exif',
        pose: 'Vorne',
        mediaId: `seed-pm-${n}`,
        thumbId: `seed-pt-${n}`,
        width: 900,
        height: 1200,
        bytes: photoBytes[`seed-pm-${n}`]!,
        purgedAt: null,
      },
    });
  photo(refs.progressPhotoId, 1, false, day(-2));
  photo('seed-pp-deleted', 2, true, day(-9));

  // Shopping lists: one with entries, one of them with two photos, a group and a ticked entry, an empty one, a deleted one.
  const list = (id: string, name: string, position: number, deleted = false) =>
    add({ table: 'shoppingLists', data: { id, deleted, name, position, purgedAt: null } });
  list(refs.shoppingListId, 'Wocheneinkauf', 1024);
  list('seed-sl-2', '', 2048);
  list('seed-sl-3', 'Alte Liste', 3072, true);
  add({
    table: 'shoppingGroups',
    data: { id: 'seed-sg-1', deleted: false, listId: refs.shoppingListId, name: 'Kühlregal', position: 1024 },
  });
  ['Vollkornbrot', 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist', 'Magerquark', 'Eier'].forEach(
    (text, i) =>
      add({
        table: 'shoppingItems',
        data: {
          id: `seed-si-${i}`,
          deleted: false,
          listId: refs.shoppingListId,
          groupId: i === 1 || i === 2 ? 'seed-sg-1' : null,
          text,
          autoNamed: null,
          origin: null,
          position: (i + 1) * 1024,
        },
      }),
  );
  ['seed-mp-1', 'seed-mp-2'].forEach((photoId, i) =>
    add({
      table: 'shoppingPhotos',
      data: { id: `seed-sp-${i}`, deleted: false, itemId: 'seed-si-1', photoId, position: (i + 1) * 1024 },
    }),
  );
  add({
    table: 'shoppingChecks',
    data: {
      id: 'sc:seed-si-3',
      deleted: false,
      itemId: 'seed-si-3',
      doneAt: Date.now(),
      hiddenAt: Date.now() + 1000,
    },
  });

  const now = Date.now();
  const wire = records.map((r) => {
    const data = { ...r.data, updatedAt: now };
    // Throws with the field when a record would be refused by the server.
    SYNC_SCHEMAS[r.table].parse(data);
    return { table: r.table, data };
  });
  await page.evaluate(async (records) => {
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
    const body = (await r.json()) as { rejected: unknown[] };
    if (body.rejected.length > 0) throw new Error(`rejected ${JSON.stringify(body.rejected)}`);
  }, wire);
  return refs;
}
