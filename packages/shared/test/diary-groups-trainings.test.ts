import { describe, expect, it } from 'vitest';
import { groupDiaryEntries, photoIdsOf } from '../src/diary.js';
import {
  groupTrainingEntries,
  isAutoTrainingKcal,
  packageIdOf,
  trainingItemsOf,
  trainingSummary,
} from '../src/exercise.js';
import { exerciseEntrySchema, exerciseTemplateSchema, foodEntrySchema } from '../src/schemas.js';

/** A training entry as an older app version wrote it (no `note`, `templateId`, `groupId`). */
const training = (id: string, loggedAt: number) => ({
  id,
  updatedAt: 1,
  deleted: false,
  date: '2026-10-07',
  typeKey: 'running',
  name: 'Laufen',
  minutes: 30,
  intensity: 'moderate' as const,
  met: 9.8,
  weightKg: 80,
  kcal: 300,
  loggedAt,
});

const entry = (id: string, loggedAt: number, kcal: number, groupId: string | null = null) => ({
  id,
  updatedAt: 1,
  deleted: false,
  date: '2026-10-07',
  meal: 1,
  loggedAt,
  foodId: null,
  source: 'quick' as const,
  name: id,
  brand: null,
  grams: null,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: null,
  nutrients: { ENERCC: kcal, PROT625: 1 },
  mealId: groupId ? 'meal-1' : null,
  aiAnalysisId: null,
  groupId,
  groupName: null as string | null,
  photoId: null as string | null,
  photoIds: null as string[] | null,
  note: null,
  diaryMealId: null,
});

describe('groupDiaryEntries', () => {
  it('collapses entries of one logging action into a group at the position of its first entry', () => {
    const rows = groupDiaryEntries([
      entry('apple', 1, 50),
      entry('pasta', 2, 400, 'g1'),
      entry('sauce', 3, 200, 'g1'),
      entry('cheese', 4, 80, 'g1'),
      entry('coffee', 5, 5),
    ]);
    expect(rows.map((r) => (r.kind === 'entry' ? r.entry.id : `group:${r.groupId}`))).toEqual([
      'apple',
      'group:g1',
      'coffee',
    ]);
    const group = rows[1]!;
    expect(group.kind === 'group' && group.entries.map((e) => e.id)).toEqual(['pasta', 'sauce', 'cheese']);
    expect(group.kind === 'group' && group.nutrients).toEqual({ ENERCC: 680, PROT625: 3 });
    expect(group.kind === 'group' && group.mealId).toBe('meal-1');
    expect(group.kind === 'group' && group.groupName).toBeNull();
  });

  it('carries the name of a group without a saved meal', () => {
    const named = (id: string, loggedAt: number) => ({
      ...entry(id, loggedAt, 100, 'g1'),
      mealId: null,
      groupName: 'Mittag vom Foto',
    });
    const [row] = groupDiaryEntries([named('rice', 1), named('chicken', 2)]);
    expect(row).toMatchObject({ kind: 'group', mealId: null, groupName: 'Mittag vom Foto' });
  });

  it('keeps two loggings of the same meal apart; a group with one entry left stays a group', () => {
    const rows = groupDiaryEntries([
      entry('a1', 1, 100, 'g1'),
      entry('b1', 2, 100, 'g1'),
      entry('a2', 3, 100, 'g2'),
      entry('b2', 4, 100, 'g2'),
      entry('only', 5, 100, 'g3'),
      entry('free', 6, 100),
    ]);
    expect(rows.map((r) => r.kind)).toEqual(['group', 'group', 'group', 'entry']);
  });

  it('keeps a saved meal with one ingredient a group (it opens the group page)', () => {
    const rows = groupDiaryEntries([entry('quark', 1, 100, 'g1')]);
    expect(rows).toMatchObject([
      { kind: 'group', groupId: 'g1', mealId: 'meal-1', entries: [{ id: 'quark' }] },
    ]);
  });

  it('keeps an analysed meal a group, also with a single ingredient', () => {
    const analysed = { ...entry('rice', 1, 100, 'g1'), mealId: null, groupName: 'Reis', aiAnalysisId: 'a1' };
    const rows = groupDiaryEntries([analysed, entry('only', 2, 100)]);
    expect(rows.map((r) => r.kind)).toEqual(['group', 'entry']);
    expect(rows[0]).toMatchObject({ groupName: 'Reis', entries: [{ id: 'rice' }] });
  });

  it('leaves entries from older app versions (no groupId) untouched', () => {
    const { groupId: _omit, ...old } = entry('old', 1, 10);
    const rows = groupDiaryEntries([old as never]);
    expect(rows).toEqual([{ kind: 'entry', entry: old }]);
  });
});

describe('schema defaults for older clients', () => {
  it('fills groupId, groupName, photoId, photoIds and note with null when missing', () => {
    const {
      groupId: _omit,
      groupName: _name,
      photoId: _photo,
      photoIds: _photos,
      ...old
    } = entry('x', 1, 10);
    expect(foodEntrySchema.parse(old).photoIds).toBeNull();
    expect(foodEntrySchema.parse({ ...old, photoIds: ['p1', 'p2'] }).photoIds).toEqual(['p1', 'p2']);
    expect(() =>
      foodEntrySchema.parse({ ...old, photoIds: Array.from({ length: 11 }, (_, i) => `p${i}`) }),
    ).toThrow();
    expect(foodEntrySchema.parse(old).groupId).toBeNull();
    expect(foodEntrySchema.parse(old).groupName).toBeNull();
    expect(foodEntrySchema.parse(old).photoId).toBeNull();
    expect(foodEntrySchema.parse({ ...old, groupName: '  Bowl ' }).groupName).toBe('Bowl');
    expect(() => foodEntrySchema.parse({ ...old, groupName: 'x'.repeat(121) })).toThrow();
    const ex = exerciseEntrySchema.parse({
      id: 'e',
      updatedAt: 1,
      deleted: false,
      date: '2026-10-07',
      typeKey: 'running',
      name: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      met: 9.8,
      weightKg: 80,
      kcal: 300,
      loggedAt: 1,
    });
    expect(ex.note).toBeNull();
  });
});

describe('photoIdsOf', () => {
  it('reads photoIds, else the single photoId of an older record', () => {
    expect(photoIdsOf({ photoId: 'a', photoIds: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(photoIdsOf({ photoId: 'a', photoIds: null })).toEqual(['a']);
    expect(photoIdsOf({ photoId: 'a' })).toEqual(['a']);
    expect(photoIdsOf({ photoId: null, photoIds: null })).toEqual([]);
  });
});

describe('saved trainings with several activities (packages)', () => {
  const oldTemplate = {
    id: '0193a000-0000-7000-8000-000000000001',
    updatedAt: 1,
    deleted: false,
    name: 'Gym',
    typeKey: 'strength',
    typeName: 'Krafttraining',
    minutes: 60,
    intensity: 'vigorous' as const,
    note: null,
  };
  const stretch = {
    typeKey: 'stretching',
    typeName: 'Dehnen / Mobility',
    minutes: 15,
    intensity: 'light' as const,
    note: null,
  };

  it('reads records of older app versions with defaults', () => {
    const t = exerciseTemplateSchema.parse(oldTemplate);
    expect(t).toMatchObject({ extraItems: null, pinned: null });
    expect(trainingItemsOf(t)).toEqual([
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 60, intensity: 'vigorous', note: null },
    ]);
    const e = exerciseEntrySchema.parse(training('a', 1));
    expect(e.groupId).toBeNull();
  });

  it('keeps the extra activities when an older app version edits activity 1', () => {
    const t = exerciseTemplateSchema.parse({ ...oldTemplate, extraItems: [stretch], pinned: true });
    // An older version writes only the flat fields; unknown fields stay (patchRecord).
    const edited = { ...t, typeKey: 'running', typeName: 'Laufen', minutes: 40 };
    expect(trainingItemsOf(edited).map((i) => `${i.typeKey} ${i.minutes}`)).toEqual([
      'running 40',
      'stretching 15',
    ]);
  });

  it('groups the entries of one logging; a package of one activity stays a package', () => {
    const rows = groupTrainingEntries([
      { ...training('b', 2), groupId: 'g1', templateId: 't' },
      { ...training('a', 1), groupId: null },
      { ...training('c', 3), groupId: 'g1', templateId: 't' },
      { ...training('d', 4), groupId: 'g2', templateId: 't' },
    ]);
    expect(
      rows.map((r) => (r.kind === 'entry' ? r.entry.id : `${r.groupId}:${r.entries.map((e) => e.id)}`)),
    ).toEqual(['a', 'g1:b,c', 'g2:d']);
    expect(rows[1]).toMatchObject({ kind: 'group', templateId: 't' });
  });

  it('shows an entry of a saved training without groupId (older logs) as a package of its own', () => {
    const rows = groupTrainingEntries([
      { ...training('old', 1), groupId: null, templateId: 't' },
      { ...training('free', 2), groupId: null, templateId: null },
    ]);
    expect(rows).toMatchObject([
      { kind: 'group', groupId: 'old', templateId: 't', entries: [{ id: 'old' }] },
      { kind: 'entry', entry: { id: 'free' } },
    ]);
    expect(packageIdOf({ id: 'old', groupId: null, templateId: 't' })).toBe('old');
    expect(packageIdOf({ id: 'x', groupId: 'g', templateId: 't' })).toBe('g');
    expect(packageIdOf({ id: 'free', groupId: null, templateId: null })).toBeNull();
  });

  it('keeps the same saved training twice on a day as two groups', () => {
    const rows = groupTrainingEntries([
      { ...training('a', 1), groupId: 'g1' },
      { ...training('b', 2), groupId: 'g1' },
      { ...training('c', 3), groupId: 'g2' },
      { ...training('d', 4), groupId: 'g2' },
    ]);
    expect(rows.map((r) => r.kind)).toEqual(['group', 'group']);
  });

  it('tells computed kcal from typed ones', () => {
    const e = { met: 6.8, weightKg: 80, minutes: 45 };
    expect(isAutoTrainingKcal({ ...e, kcal: 348 })).toBe(true);
    expect(isAutoTrainingKcal({ ...e, kcal: 347 })).toBe(true);
    expect(isAutoTrainingKcal({ ...e, kcal: 350 })).toBe(false);
    expect(isAutoTrainingKcal({ ...e, kcal: 520 })).toBe(false);
  });

  it('summarizes activities with short sport names and the total duration', () => {
    expect(
      trainingSummary([
        { typeName: 'Krafttraining', minutes: 60 },
        { typeName: 'Dehnen / Mobility', minutes: 15 },
      ]),
    ).toBe('Krafttraining · Dehnen · 1 Std. 15 Min.');
  });
});
