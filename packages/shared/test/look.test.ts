import { describe, expect, it } from 'vitest';
import {
  absorbLook,
  fitsLook,
  MAX_LOOK_ENTRIES,
  MAX_LOOK_VIEWS,
  MAX_VIEW_NAME,
  mergeLook,
  settingsSchema,
  tidyLook,
  type Look,
  type Settings,
} from '../src/index.js';

const settings = (updatedAt: number, look: unknown, extra: Partial<Settings> = {}) =>
  ({
    id: 'profile',
    updatedAt,
    deleted: false,
    sex: null,
    birthDate: null,
    heightCm: null,
    activityLevel: 'light',
    targetWeightKg: null,
    weeklyRateKg: 0,
    mealNames: ['a', 'b', 'c', 'd'],
    addExerciseCalories: true,
    onboardedAt: null,
    ...extra,
    ...(look !== undefined && { look }),
  }) as Settings;
const dark: Look = { 'app.theme': { v: 'dark', at: 10 } };

describe('look: what is kept', () => {
  it('never refuses the settings, whatever stands in the field', () => {
    for (const look of [
      undefined,
      null,
      5,
      'x',
      [],
      [1],
      { a: 1 },
      { 'app.theme': null },
      { '': { v: 1, at: 1 } },
    ]) {
      const read = settingsSchema.safeParse(settings(1, look));
      expect(read.success).toBe(true);
      expect(read.data!.look).toBeNull();
    }
  });

  it('keeps choices it does not know, leaves out broken ones', () => {
    const future = { v: { deep: [1, null, 'x'] }, at: 3 };
    const raw = {
      ...dark,
      'app.future': future,
      'app.icon': { v: 'neon', at: 4 },
      bad: { v: 1, at: 'now' },
      'no value': { v: 1, at: 1 },
      gone: { at: 1 },
    };
    expect(settingsSchema.parse(settings(1, raw)).look).toEqual({
      ...dark,
      'app.future': future,
      'app.icon': { v: 'neon', at: 4 },
    });
    expect(fitsLook('app.icon', 'neon')).toBe(false);
    expect(fitsLook('app.future', future.v)).toBe(true);
  });

  it('takes out what PostgreSQL refuses in jsonb: NUL and half an emoji', () => {
    const cut = '🍖🍖'.slice(0, 3);
    expect(tidyLook({ 'desk.x': { v: [`a\0b${cut}`], at: 1 } })).toEqual({
      'desk.x': { v: ['ab🍖'], at: 1 },
    });
  });

  it('is limited: the latest choices stay', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_LOOK_ENTRIES + 5 }, (_, i) => [`k${i}`, { v: i, at: i + 1 }]),
    );
    const kept = tidyLook(many)!;
    expect(Object.keys(kept)).toHaveLength(MAX_LOOK_ENTRIES);
    expect(kept.k0).toBeUndefined();
    expect(tidyLook({ big: { v: 'x'.repeat(30_000), at: 1 } })).toBeNull();
  });

  it('has room for the most views the form allows', () => {
    const views = Array.from({ length: MAX_LOOK_VIEWS }, () => ({
      name: 'ä'.repeat(MAX_VIEW_NAME),
      keys: Array.from({ length: 30 }, (_, i) => `measure${i}`),
    }));
    expect(fitsLook('desk.analysis.sets', views)).toBe(true);
    expect(tidyLook({ 'desk.analysis.sets': { v: views, at: 1 } })).not.toBeNull();
    expect(fitsLook('desk.analysis.sets', [...views, views[0]])).toBe(false);
    expect(fitsLook('desk.analysis.sets', [{ name: 'x' }])).toBe(false);
  });
});

describe('look: two devices', () => {
  const icon: Look = { 'app.icon': { v: 'dark', at: 3 } };

  it('merges choice by choice, in any order the same', () => {
    const b: Look = { ...icon, 'app.theme': { v: 'light', at: 11 } };
    expect(mergeLook(dark, b)).toEqual(b);
    expect(mergeLook(b, dark)).toEqual(b);
    const tie: Look = { 'app.theme': { v: 'light', at: 10 } };
    expect(mergeLook(dark, tie)).toEqual(mergeLook(tie, dark));
    expect(mergeLook(null, undefined)).toBeNull();
  });

  it('the losing settings hand over their later choices, the winner else stays as it is', () => {
    const winner = settings(100, icon, { heightCm: 180 });
    const loser = settings(50, dark, { heightCm: 170 });
    expect(absorbLook(winner, loser)).toEqual({ ...winner, look: { ...icon, ...dark }, updatedAt: 101 });
    const knows = settings(100, { ...icon, ...dark });
    expect(absorbLook(knows, loser)).toBe(knows);
    // An app version from before the field.
    expect(absorbLook(settings(100, undefined), loser)).toMatchObject({ look: dark, updatedAt: 101 });
  });
});
