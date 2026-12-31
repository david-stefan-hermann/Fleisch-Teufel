import { dailyRows, type ExerciseEntry, type Goal } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import {
  dayText,
  figuresOf,
  loggedTrainings,
  sportSeries,
  sportsOf,
  usesBy,
} from '@/features/desktop/training/logged';

let at = 0;
const entry = (patch: Partial<ExerciseEntry>): ExerciseEntry =>
  ({
    id: `e${++at}`,
    date: '2026-12-10',
    typeKey: 'running',
    name: 'Joggen',
    minutes: 30,
    intensity: 'moderate',
    met: 8,
    weightKg: 80,
    kcal: 320,
    note: null,
    loggedAt: at,
    templateId: null,
    groupId: null,
    groupName: null,
    steps: null,
    distanceM: null,
    deleted: false,
    ...patch,
  }) as ExerciseEntry;

describe('logged trainings', () => {
  it('lists a package as one training and a free entry as one, the newest day first', () => {
    const list = loggedTrainings(
      [
        entry({ date: '2026-12-09' }),
        entry({ groupId: 'g', templateId: 't' }),
        entry({ groupId: 'g', templateId: 't', name: 'Rudern', typeKey: 'rowing', kcal: 100, minutes: 10 }),
      ],
      new Map([['t', 'Beine']]),
    );
    expect(list.map((t) => [t.name, t.date, t.minutes, t.kcal, t.parts.length])).toEqual([
      ['Beine', '2026-12-10', 40, 420, 2],
      ['Joggen', '2026-12-09', 30, 320, 1],
    ]);
  });

  it('ranks the sports by time and keeps the colour of the three biggest across periods', () => {
    const all = [
      entry({ typeKey: 'a', name: 'A', minutes: 100 }),
      entry({ typeKey: 'b', name: 'B', minutes: 90 }),
      entry({ typeKey: 'c', name: 'C / x', minutes: 80 }),
      entry({ typeKey: 'd', name: 'D', minutes: 70 }),
      entry({ typeKey: 'e', name: 'E', minutes: 60 }),
    ];
    expect(sportsOf(all).map((s) => s.typeKey)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const full = sportSeries(all, all);
    expect(full.map((s) => s.label)).toEqual(['A', 'B', 'C', 'Weitere']);
    const some = sportSeries(all, all.slice(2, 4));
    expect(some.map((s) => s.label)).toEqual(['C', 'D']);
    expect(some[0]!.color).toBe(full[2]!.color);
  });

  it('counts steps apart from training, and no running day in their mean', () => {
    const rows = dailyRows({
      from: '2026-12-09',
      to: '2026-12-10',
      entries: [],
      diaryMeals: [],
      weights: [],
      goals: [] as Goal[],
      exercises: [
        entry({ date: '2026-12-09' }),
        entry({
          id: 's:2026-12-09',
          date: '2026-12-09',
          typeKey: 'steps',
          steps: 8000,
          distanceM: 6000,
          kcal: 200,
        }),
        entry({
          id: 's:2026-12-10',
          date: '2026-12-10',
          typeKey: 'steps',
          steps: 100,
          distanceM: 50,
          kcal: 4,
        }),
      ],
    });
    expect(figuresOf(rows, '2026-12-10')).toMatchObject({
      minutes: 30,
      kcal: 320,
      trainings: 1,
      trainingDays: 1,
      steps: 8000,
      km: 6.05,
      kmPerDay: 6,
    });
  });

  it('says how often and when last, and names a day', () => {
    const uses = usesBy([entry({ date: '2026-12-01' }), entry({ date: '2026-12-03' })], (e) => e.typeKey);
    expect(uses.get('running')).toEqual({ count: 2, last: '2026-12-03' });
    expect(dayText('2026-12-10', '2026-12-10')).toBe('Heute');
    expect(dayText('2026-12-09', '2026-12-10')).toBe('Gestern');
    expect(dayText('2025-12-09', '2026-12-10')).toContain('2025');
  });
});
