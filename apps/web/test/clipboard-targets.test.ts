import { uuidv7, type ExerciseTemplate, type MealItem } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import {
  mealPaste,
  mealSource,
  ownFoodSource,
  trainingClipboard,
  trainingPaste,
  type AnyClipboard,
  type Clipboard,
  type TrainingClipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { readMealDraft, saveMealDraft, startNewMeal } from '@/db/mealDraft';
import {
  isNewTrainingDirty,
  readTrainingDraft,
  saveTrainingDraft,
  startNewTraining,
} from '@/db/trainingDraft';
import { saveRecord } from '@/db/write';

/**
 * What the lists under "Mehr" take from the clipboard (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`,
 * A): Meals a copied group or diary meal, Eigene Lebensmittel one entry of a food with an id, Trainings
 * any training. A training never reaches the food lists, food never Trainings, a single ingredient never
 * becomes a meal. And the prefilled "new" drafts store nothing until "Speichern", then keep the photo.
 */

const db = () => new UserDb(`clip-${uuidv7()}`);

const item = (over: Partial<MealItem> = {}): MealItem => ({
  foodId: 'bls:E',
  source: 'bls',
  name: 'Ei',
  brand: null,
  grams: 60,
  portionLabel: '1 Stück',
  portionGrams: 60,
  quantity: 1,
  per100: { ENERCC: 150 },
  nutrients: { ENERCC: 90 },
  ...over,
});

const food = (kind: Clipboard['kind'], items: MealItem[], over: Partial<Clipboard> = {}): Clipboard => ({
  kind,
  name: kind === 'entry' ? items[0]!.name : 'Frühstück',
  items,
  mealId: null,
  groupName: null,
  aiAnalysisId: null,
  photoIds: [],
  copiedAt: Date.now(),
  ...over,
});

const part = (templateId: string | null, typeKey = 'strength'): TrainingClipboard['parts'][number] => ({
  typeKey,
  name: typeKey === 'strength' ? 'Krafttraining' : 'Laufen',
  minutes: 30,
  intensity: 'moderate' as const,
  met: 5,
  note: null,
  kcal: 200,
  auto: true,
  templateId,
  group: templateId,
});

const training = (parts: TrainingClipboard['parts']): TrainingClipboard => ({
  kind: 'training',
  name: 'Gym',
  parts,
  copiedAt: Date.now(),
});

const template = (id: string, photoId: string | null): ExerciseTemplate => ({
  id,
  name: 'Gym',
  typeKey: 'strength',
  typeName: 'Krafttraining',
  minutes: 30,
  intensity: 'moderate',
  note: null,
  extraItems: null,
  pinned: null,
  photoId,
  purgedAt: null,
  updatedAt: 1,
  deleted: false,
});

describe('which list takes what (type safety)', () => {
  const cases: [string, AnyClipboard, { meals: boolean; foods: boolean; trainings: boolean }][] = [
    [
      'a group',
      food('group', [item(), item({ name: 'Toast' })]),
      { meals: true, foods: false, trainings: false },
    ],
    ['a diary meal', food('meal', [item()], { parts: [] }), { meals: true, foods: false, trainings: false }],
    ['a BLS entry', food('entry', [item()]), { meals: false, foods: true, trainings: false }],
    [
      'an Open Food Facts entry',
      food('entry', [item({ foodId: 'off:4001', source: 'off' })]),
      { meals: false, foods: true, trainings: false },
    ],
    [
      'an own food entry',
      food('entry', [item({ foodId: uuidv7(), source: 'custom' })]),
      { meals: false, foods: true, trainings: false },
    ],
    [
      'a quick entry',
      food('entry', [item({ foodId: null, source: 'quick', per100: null })]),
      { meals: false, foods: false, trainings: false },
    ],
    [
      'an analysed item without a food',
      food('entry', [item({ foodId: null, source: 'ai' })]),
      { meals: false, foods: false, trainings: false },
    ],
    ['a training', training([part(null)]), { meals: false, foods: false, trainings: true }],
    ['a group without items', food('group', []), { meals: false, foods: false, trainings: false }],
  ];
  it.each(cases)('%s', (_, clip, takes) => {
    expect({
      meals: mealSource(clip) !== null,
      foods: ownFoodSource(clip) !== null,
      trainings: trainingClipboard(clip) !== null,
    }).toEqual(takes);
  });

  it('nothing copied: no list takes anything', () => {
    for (const clip of [null, undefined]) {
      expect([mealSource(clip), ownFoodSource(clip), trainingClipboard(clip)]).toEqual([null, null, null]);
    }
  });

  it('an own food is pasted by its food id and name', () => {
    expect(ownFoodSource(food('entry', [item({ name: 'Skyr', foodId: 'off:1', source: 'off' })]))).toEqual({
      name: 'Skyr',
      foodId: 'off:1',
    });
  });
});

describe('prefilled new meal (Mehr → Meals)', () => {
  it('starts with name, ingredients and the first photo, stores nothing until saved, then keeps the photo', async () => {
    const d = db();
    const clip = food('group', [item(), item({ name: 'Toast' })], {
      name: 'Frühstück',
      photoIds: ['p1', 'p2'],
    });
    const paste = mealPaste(clip);
    expect(paste).toMatchObject({ name: 'Frühstück', photoId: 'p1' });
    const id = await startNewMeal(d, paste);
    const draft = await readMealDraft(d, id);
    expect(draft).toMatchObject({ isNew: true, name: 'Frühstück', photo: 'keep', pasted: paste });
    expect(draft?.items.map((i) => i.name)).toEqual(['Ei', 'Toast']);
    expect(await d.meals.count()).toBe(0);
    expect(await d.outbox.count()).toBe(0);

    expect(await saveMealDraft(d, { ...draft!, name: 'Frühstück 2' })).toBeTruthy();
    const saved = await d.meals.get(id);
    expect(saved).toMatchObject({ name: 'Frühstück 2', photoId: 'p1' });
    expect(await readMealDraft(d, id)).toBeNull();
  });

  it('a removed photo stays removed', async () => {
    const d = db();
    const id = await startNewMeal(d, mealPaste(food('group', [item()], { photoIds: ['p1'] })));
    const draft = (await readMealDraft(d, id))!;
    await saveMealDraft(d, { ...draft, photo: 'remove' });
    expect((await d.meals.get(id))?.photoId).toBeNull();
  });
});

describe('prefilled new training (Mehr → Trainings)', () => {
  it('takes the activities and the photo of the saved training they came from', async () => {
    const d = db();
    const tid = uuidv7();
    await saveRecord(d, 'exerciseTemplates', template(tid, 'tp'));
    const paste = await trainingPaste(d, training([part(tid), part(tid, 'running')]));
    expect(paste).toEqual({
      name: 'Gym',
      photoId: 'tp',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
        { typeKey: 'running', typeName: 'Laufen', minutes: 30, intensity: 'moderate', note: null },
      ],
    });
    const id = await startNewTraining(d, paste);
    const draft = (await readTrainingDraft(d, id))!;
    expect(isNewTrainingDirty(draft)).toBe(false);
    expect(isNewTrainingDirty({ ...draft, name: 'Gym B' })).toBe(true);
    expect(await d.exerciseTemplates.count()).toBe(1);

    expect(await saveTrainingDraft(d, { ...draft, name: 'Gym B' })).toBeTruthy();
    const saved = await d.exerciseTemplates.get(id);
    expect(saved).toMatchObject({ name: 'Gym B', photoId: 'tp', typeKey: 'strength' });
    expect(saved?.extraItems).toHaveLength(1);
  });

  it('takes the first photo of any package, its own before its training, also of a deleted one', async () => {
    const d = db();
    const [gone, bare] = [uuidv7(), uuidv7()];
    await saveRecord(d, 'exerciseTemplates', { ...template(gone, 'tp'), deleted: true });
    await saveRecord(d, 'exerciseTemplates', template(bare, null));
    const photoOf = async (...parts: ReturnType<typeof part>[]) =>
      (await trainingPaste(d, training(parts))).photoId;
    expect(await photoOf(part(null))).toBeNull();
    expect(await photoOf(part(uuidv7()), part(uuidv7()))).toBeNull();
    expect(await photoOf(part(gone))).toBe('tp');
    expect(await photoOf(part(null), part(bare), part(gone))).toBe('tp');
    // The package's own list wins, also an empty one.
    expect(await photoOf({ ...part(gone), photoIds: ['own'] })).toBe('own');
    expect(await photoOf({ ...part(gone), photoIds: [] })).toBeNull();
  });
});
