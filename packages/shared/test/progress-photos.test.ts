import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import {
  ALL_POSES,
  dateOfTakenAt,
  DEFAULT_POSES,
  downloadName,
  N,
  comparePhotoOn,
  nearestInSeries,
  offeredPoses,
  photoDays,
  photoSeries,
  posePhotos,
  posesHint,
  posesInUse,
  posesOf,
  progressPhotoSchema,
  samePose,
  settingsSchema,
  takenAtOf,
  weeklyKcal,
  dailyBudgets,
  dailyKcal,
  type DailyRow,
  type ProgressPhoto,
} from '../src/index.js';

let n = 0;
function photo(
  date: string,
  time: string,
  pose: string | null = null,
  extra: Partial<ProgressPhoto> = {},
): ProgressPhoto {
  n++;
  return {
    id: `p${n}`,
    updatedAt: 1,
    deleted: false,
    takenAt: `${date}T${time}`,
    date,
    takenAtSource: 'exif',
    pose,
    mediaId: `m${n}`,
    thumbId: `t${n}`,
    width: 1920,
    height: 2560,
    bytes: 1_000_000,
    purgedAt: null,
    ...extra,
  };
}

describe('poses', () => {
  it('posesOf falls back to the defaults, keeps an empty list', () => {
    expect(posesOf({ poses: null })).toEqual([...DEFAULT_POSES]);
    expect(posesOf({ poses: [] })).toEqual([]);
    expect(posesOf({ poses: ['Vorne', 'Pose X'] })).toEqual(['Vorne', 'Pose X']);
  });

  it('posesHint names a changed list only, a missing field (older records) counts as the defaults', () => {
    expect(posesHint(undefined)).toBeUndefined();
    expect(posesHint(null)).toBeUndefined();
    expect(posesHint([...DEFAULT_POSES])).toBeUndefined();
    expect(posesHint(['Vorne'])).toBe('1 Pose');
    expect(posesHint(['A', 'B'])).toBe('2 Posen');
  });

  it('samePose ignores case and outer spaces', () => {
    expect(samePose('hinten', ' Hinten ')).toBe(true);
    expect(samePose('Hinten', 'Vorne')).toBe(false);
  });

  it('posesInUse lists offered ones first, then the others alphabetically, deleted photos left out', () => {
    const photos = [
      photo('2026-12-01', '08:00', 'zebra'),
      photo('2026-12-01', '08:01', 'hinten'),
      photo('2026-12-02', '08:00', 'Vorne'),
      photo('2026-12-02', '08:01', 'Arme'),
      photo('2026-12-03', '08:00', 'Gelöscht', { deleted: true }),
      photo('2026-12-03', '08:01', null),
    ];
    expect(posesInUse(photos, ['Vorne', 'Seite', 'Hinten'])).toEqual(['Vorne', 'Hinten', 'Arme', 'zebra']);
    // "Hinten" no longer offered: it still shows in the filter
    expect(posesInUse(photos, ['Vorne'])).toEqual(['Vorne', 'Arme', 'hinten', 'zebra']);
  });

  it('offeredPoses keeps a deleted current pose at the end', () => {
    expect(offeredPoses(['Vorne', 'Seite'], 'Hinten')).toEqual(['Vorne', 'Seite', 'Hinten']);
    expect(offeredPoses(['Vorne', 'Seite'], 'seite')).toEqual(['Vorne', 'Seite']);
    expect(offeredPoses(['Vorne'], null)).toEqual(['Vorne']);
  });
});

describe('days and series', () => {
  const a = photo('2026-12-01', '09:00', 'Vorne');
  const b = photo('2026-12-01', '08:00', 'Seite');
  const c = photo('2026-12-05', '07:30', 'Seite');
  const d = photo('2026-12-09', '07:30', 'Vorne');
  const gone = photo('2026-12-10', '07:30', 'Vorne', { deleted: true });
  const all = [a, b, c, d, gone];

  it('photoDays groups live photos, newest day first, by time within a day', () => {
    const days = photoDays(all);
    expect(days.map((x) => x.date)).toEqual(['2026-12-09', '2026-12-05', '2026-12-01']);
    expect(days[2]!.photos.map((p) => p.id)).toEqual([b.id, a.id]);
  });

  it('photoSeries takes the first photo per day for all, else every photo of the pose', () => {
    expect(photoSeries(all, ALL_POSES).map((p) => p.id)).toEqual([b.id, c.id, d.id]);
    expect(photoSeries(all, 'vorne').map((p) => p.id)).toEqual([a.id, d.id]);
  });

  it('posePhotos keeps every photo of a day, also for all', () => {
    expect(posePhotos(all, ALL_POSES).map((p) => p.id)).toEqual([b.id, a.id, c.id, d.id]);
    expect(posePhotos(all, 'vorne').map((p) => p.id)).toEqual([a.id, d.id]);
  });

  it('comparePhotoOn takes the pose of the other photo, else the first of the day', () => {
    const s = posePhotos(all, ALL_POSES);
    expect(comparePhotoOn(s, '2026-12-01', d)!.id).toBe(a.id);
    expect(comparePhotoOn(s, '2026-12-01', c)!.id).toBe(b.id);
    expect(comparePhotoOn(s, '2026-12-05', d)!.id).toBe(c.id);
    expect(comparePhotoOn(s, '2026-12-01', photo('2026-12-09', '08:00', null))!.id).toBe(b.id);
    expect(comparePhotoOn(s, '2026-12-02', d)).toBeNull();
  });

  it('nearestInSeries prefers the earlier one on a tie', () => {
    const s = photoSeries(all, ALL_POSES);
    expect(nearestInSeries(s, '2026-12-03')!.id).toBe(b.id);
    expect(nearestInSeries(s, '2026-12-04')!.id).toBe(c.id);
    expect(nearestInSeries(s, '2026-12-07')!.id).toBe(c.id);
    expect(nearestInSeries([], '2026-12-07')).toBeNull();
  });
});

describe('times and names', () => {
  it('takenAtOf formats the local clock', () => {
    expect(takenAtOf(new Date(2026, 11, 3, 7, 5))).toBe('2026-12-03T07:05');
  });

  it('dateOfTakenAt follows the day start', () => {
    expect(dateOfTakenAt('2026-12-03T01:30', 0)).toBe('2026-12-03');
    expect(dateOfTakenAt('2026-12-03T01:30', 5)).toBe('2026-12-02');
    expect(dateOfTakenAt('2026-12-03T05:00', 5)).toBe('2026-12-03');
    expect(dateOfTakenAt('2026-12-03T04:59', null)).toBe('2026-12-02');
  });

  it('downloadName spells out umlauts and folds the rest', () => {
    expect(downloadName({ date: '2026-12-03', takenAt: '2026-12-03T07:05', pose: 'Rücken' })).toBe(
      'fleisch-teufel_2026-12-03_0705_ruecken.jpg',
    );
    expect(downloadName({ date: '2026-12-02', takenAt: '2026-12-03T01:30', pose: null })).toBe(
      'fleisch-teufel_2026-12-02_0130.jpg',
    );
    expect(downloadName({ date: '2026-12-02', takenAt: '2026-12-03T01:30', pose: 'Bizeps (links) é' })).toBe(
      'fleisch-teufel_2026-12-02_0130_bizeps-links-e.jpg',
    );
  });
});

describe('schemas', () => {
  it('progress photo: takenAt format and pose default', () => {
    const p = photo('2026-12-03', '07:05');
    const { pose: _pose, ...noPose } = p;
    expect(progressPhotoSchema.parse(noPose).pose).toBeNull();
    expect(progressPhotoSchema.safeParse({ ...p, takenAt: '2026-12-03 07:05' }).success).toBe(false);
    expect(progressPhotoSchema.safeParse({ ...p, takenAt: '2026-12-03T07:05:00' }).success).toBe(false);
    expect(progressPhotoSchema.safeParse({ ...p, pose: '' }).success).toBe(false);
  });

  it('settings.poses defaults to null and accepts an empty list', () => {
    const shape = settingsSchema.shape.poses;
    expect(shape.parse(undefined)).toBeNull();
    expect(shape.parse([])).toEqual([]);
    expect(shape.safeParse(new Array(31).fill('x')).success).toBe(false);
  });
});

describe('weeklyKcal', () => {
  function row(date: string, kcal: number | null, meals = 2): DailyRow {
    return {
      date,
      logged: kcal !== null,
      mealsLogged: kcal === null ? 0 : meals,
      completed: false,
      nutrients: kcal === null ? {} : { [N.kcal]: kcal },
      targetKcal: 2000,
      targetProteinG: 150,
      targetFatG: 70,
      targetCarbsG: 200,
      exerciseKcal: 0,
      stepsKcal: 0,
      exerciseMinutes: 0,
      trainings: 0,
      hasGoal: true,
      steps: null,
      distanceM: null,
      weightKg: null,
    };
  }

  const days = (from: string, kcal: (number | null)[]) => kcal.map((k, i) => row(addDays(from, i), k));

  it('counts blocks of seven days back from the last day; what is left before them is in none', () => {
    // 16 days: two whole blocks, the first two days in none.
    const blocks = weeklyKcal(days('2026-11-30', Array(16).fill(2000)));
    expect(blocks.map((w) => [w.from, w.to])).toEqual([
      ['2026-12-02', '2026-12-08'],
      ['2026-12-09', '2026-12-15'],
    ]);
    expect(weeklyKcal(days('2026-11-30', Array(6).fill(2000)))).toEqual([]);
    // Whole weeks: nothing is left.
    expect(weeklyKcal(days('2026-11-30', Array(91).fill(2000)))).toHaveLength(13);
  });

  it('averages the complete days of a block, else the logged ones', () => {
    const rows = [
      ...days('2026-11-30', [1800, 2200, null, null, null, null, null]),
      ...days('2026-12-07', [null, 2500, null, null, null, null, null]),
      ...days('2026-12-14', [null, null, null, null, null, null, null]),
    ];
    rows[2] = row('2026-12-02', 500, 1); // half day: left out while complete days exist
    rows[8] = { ...rows[8]!, targetKcal: 2400, exerciseKcal: 200 };
    expect(weeklyKcal(rows)).toEqual([
      { from: '2026-11-30', to: '2026-12-06', avgKcal: 2000, budget: 2000, complete: 2, verdict: 'ok' },
      { from: '2026-12-07', to: '2026-12-13', avgKcal: 2500, budget: 2600, complete: 1, verdict: 'ok' },
      // Nothing logged: no bar, but the budget line goes on.
      { from: '2026-12-14', to: '2026-12-20', avgKcal: null, budget: 2000, complete: 0, verdict: null },
    ]);
    // Without complete days the logged ones count, without a verdict.
    const half = days('2026-12-07', [null, null, null, null, null, null, null]);
    half[0] = row('2026-12-07', 900, 1);
    half[1] = row('2026-12-08', 1100, 1);
    expect(weeklyKcal(half)[0]).toMatchObject({ avgKcal: 1000, complete: 0, verdict: null });
    // The running day counts only once closed.
    const running = days('2026-12-07', [null, null, null, null, null, null, 900]);
    expect(weeklyKcal(running, { today: '2026-12-13' })[0]!.complete).toBe(0);
  });

  it('dailyKcal: every logged day with its budget and completeness', () => {
    const rows = [
      row('2026-11-30', 1800.4),
      row('2026-12-01', null),
      { ...row('2026-12-02', 500, 1), exerciseKcal: 300 },
    ];
    expect(dailyKcal(rows)).toEqual([
      { date: '2026-11-30', kcal: 1800, budget: 2000, complete: true, verdict: 'under' },
      { date: '2026-12-02', kcal: 500, budget: 2300, complete: false, verdict: null },
    ]);
    expect(dailyKcal(rows, { creditExercise: false })[1]!.budget).toBe(2000);
    // The budget line has every day.
    expect(dailyBudgets(rows).map((d) => d.budget)).toEqual([2000, 2000, 2300]);
  });
});
