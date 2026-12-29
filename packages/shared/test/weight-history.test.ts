import { describe, expect, it } from 'vitest';
import {
  absorbedCount,
  absorbedShown,
  absorbWeight,
  earlierWeights,
  historyAfter,
  historyUndone,
  MAX_WEIGHT_HISTORY,
  weightEntrySchema,
  type WeightEntry,
} from '../src/index.js';

const rec = (kg: number, updatedAt: number, over: Partial<WeightEntry> = {}): WeightEntry => ({
  id: 'w:2026-12-01',
  date: '2026-12-01',
  updatedAt,
  deleted: false,
  purgedAt: null,
  kg,
  history: null,
  ...over,
});
/** `prev` changed to `kg` at `at`, as `writeWeight` does it. */
const change = (prev: WeightEntry, kg: number, at: number) =>
  rec(kg, at, { history: historyAfter(prev, kg, at) });
const undo = (prev: WeightEntry, now: WeightEntry, at: number): WeightEntry => ({
  ...prev,
  history: historyUndone(prev, now),
  updatedAt: at,
});
const seen = (w: WeightEntry) => earlierWeights(w).map((e) => e.kg);
/** What was taken over has the time of the winner, like what the winner itself replaced: any order. */
const seenSorted = (w: WeightEntry) => seen(w).sort();

describe('the history of a weight', () => {
  it('keeps what is replaced with its time, newest first for the person', () => {
    const c = change(change(rec(82, 1), 81, 2), 80, 3);
    expect(c.history).toEqual([
      { kg: 82, replacedAt: 2 },
      { kg: 81, replacedAt: 3 },
    ]);
    expect(seen(c)).toEqual([81, 82]);
    expect(historyAfter(undefined, 80, 1)).toBeNull();
  });

  it('holds each value once: not for the same value again, not the one of the day', () => {
    const a = change(rec(82, 1), 81, 2);
    expect(change(a, 81, 3).history).toEqual(a.history);
    const back = change(a, 82, 4);
    expect(back.history).toEqual([{ kg: 81, replacedAt: 4 }]);
    expect(change(back, 81, 5).history).toEqual([{ kg: 82, replacedAt: 5 }]);
  });

  it('is cut to the newest', () => {
    let w = rec(60, 1);
    for (let i = 1; i <= MAX_WEIGHT_HISTORY + 5; i++) w = change(w, 60 + i, i + 1);
    expect(w.history).toHaveLength(MAX_WEIGHT_HISTORY);
    expect(seen(w)[0]).toBe(60 + MAX_WEIGHT_HISTORY + 4);
    // A record of the time before the cut brings nothing back.
    expect(absorbWeight(w, rec(61, 2, { history: [{ kg: 60, replacedAt: 2 }] }))).toBe(w);
  });

  it('shows nothing of a change that was undone, also of several and of a value typed again', () => {
    const p = rec(82, 1);
    const a = change(p, 81, 2);
    const b = change(a, 80, 3);
    const a2 = undo(a, b, 4);
    expect(seen(a2)).toEqual([82]);
    const p2 = undo(p, a2, 5);
    expect(seen(p2)).toEqual([]);
    const again = change(p2, 81, 6);
    const p3 = undo(p2, again, 7);
    expect(seen(p3)).toEqual([]);
    // None of the versions on the way counts as lost.
    for (const v of [a, b, a2, p2, again]) expect(absorbWeight(p3, v)).toBe(p3);
    // Used for real afterwards it shows again.
    expect(seen(change(change(p3, 81, 8), 79, 9))).toEqual([81, 82]);
  });

  it('keeps what another device had when a change is undone, and forgets the undone value', () => {
    const p = rec(82, 1);
    const written = change(p, 81, 3);
    // The server added 80, which this device never saw.
    const now = absorbWeight(written, rec(80, 2));
    expect([absorbedCount(written, now), absorbedShown(written, now).map((e) => e.kg)]).toEqual([1, [80]]);
    const back = { ...p, history: historyUndone(p, now, written), updatedAt: 5 };
    expect(seen(back)).toEqual([80]);
    for (const v of [p, written, now]) expect(absorbWeight(back, v)).toBe(back);
  });

  it('does not bring back what was removed from the trash for good', () => {
    const purged = rec(81, 3, { deleted: true, purgedAt: 3, history: [{ kg: 82, replacedAt: 2 }] });
    const fresh = change(purged, 80, 4);
    expect(seen(fresh)).toEqual([]);
    expect(absorbWeight(fresh, purged)).toBe(fresh);
    // A device that slept through the purge.
    expect(absorbWeight(fresh, { ...purged, purgedAt: null, updatedAt: 2 })).toBe(fresh);
    // A weight still in the trash is one of the earlier ones.
    expect(seen(change({ ...purged, purgedAt: null }, 80, 4))).toEqual([81, 82]);
  });
});

describe('absorbWeight', () => {
  const base = rec(82, 1);

  it('leaves a winner alone that knew the other one, by change, undo or restore', () => {
    const a = change(base, 81, 2);
    expect(absorbWeight(a, base)).toBe(a);
    const u = undo(base, a, 3);
    expect(absorbWeight(u, a)).toBe(u);
    const r = change(a, 82, 3);
    expect(absorbWeight(r, a)).toBe(r);
  });

  it('takes over the change of another device, one version newer, the same on every device', () => {
    const a = change(base, 81, 2);
    const b = change(base, 80, 3);
    const merged = absorbWeight(b, a);
    expect(merged).toMatchObject({ kg: 80, updatedAt: 4 });
    expect(seenSorted(merged)).toEqual([81, 82]);
    expect(absorbWeight(merged, a)).toBe(merged);
    expect(absorbWeight(merged, b)).toBe(merged);
  });

  it('does so for the same value confirmed or deleted without having seen the change', () => {
    const a = change(base, 81, 2);
    expect(seen(absorbWeight(change(base, 82, 3), a))).toEqual([81]);
    expect(absorbWeight({ ...base, deleted: true, updatedAt: 3 }, a)).toMatchObject({
      deleted: true,
      history: [{ kg: 81, replacedAt: 3 }],
    });
  });

  it('fills in what an app version without the field did not write down', () => {
    const { history: _, ...old } = rec(80, 5);
    expect(seen(absorbWeight(old, change(base, 81, 2)))).toEqual([81, 82]);
  });

  it('a value undone before the other device used it again is not lost', () => {
    const u = undo(base, change(base, 81, 2), 3);
    const later = change(u, 81, 5);
    expect(seenSorted(absorbWeight(change(u, 79, 6), later))).toEqual([81, 82]);
  });

  it('passes nothing to or from a record removed for good', () => {
    const purged = rec(81, 9, { deleted: true, purgedAt: 9 });
    expect(absorbWeight(purged, base)).toBe(purged);
    const winner = rec(80, 10);
    expect(absorbWeight(winner, purged)).toBe(winner);
  });
});

it('a weight without the field is valid', () => {
  const { history: _, ...old } = rec(80, 5);
  expect(weightEntrySchema.parse(old)).toEqual(old);
});
