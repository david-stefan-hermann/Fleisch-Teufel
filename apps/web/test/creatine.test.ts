import {
  addDays,
  dateRange,
  measuredExpenditure,
  SETTINGS_ID,
  uuidv7,
  type WaterPhase,
  type WeightPoint,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { putWaterPhase, removeWaterPhase, restoreWaterPhase } from '@/db/waterPhases';
import {
  creatineMoreHint,
  holdFooter,
  holdNote,
  formToPhase,
  newPhaseForm,
  phaseFormState,
  phaseRowDetail,
  phaseRowValue,
  phaseToForm,
  switchKind,
  waterSentence,
  weighInsNeeded,
} from '@/features/more/creatine';
import { suggestionWait } from '@/features/goals/suggestionWait';

const load: WaterPhase = {
  kind: 'creatine_load',
  start: '2026-12-05',
  days: 7,
  bufferDays: 3,
  offsetKg: null,
};
const stop: WaterPhase = {
  kind: 'creatine_stop',
  start: '2027-03-02',
  days: 28,
  bufferDays: 7,
  offsetKg: null,
};
/** Daily weigh-ins: −0.1 kg a day, 1.2 kg more after the phase of `load`. */
const series = (from: string, to: string, jump = 1.2): WeightPoint[] =>
  dateRange(from, to).map((date, i) => ({
    date,
    kg: 90 - 0.1 * i + [0.1, -0.1, 0.05, -0.05][i % 4]! + (date > '2026-12-14' ? jump : 0),
  }));
const before = series('2026-11-01', '2026-12-04');
const upTo = (to: string) =>
  series('2026-11-01', to).filter((w) => w.date < '2026-12-05' || w.date > '2026-12-14');

describe('creatine list', () => {
  const row = (p: WaterPhase, weights: WeightPoint[], today: string) =>
    phaseRowDetail(p, [p], weights, today);

  it('names the state of a phase after its days', () => {
    expect(row(load, before, '2026-12-01')).toBe('5. Dez. bis 11. Dez.');
    expect(row(load, before, '2026-12-06')).toBe('5. Dez. bis 11. Dez. · Tag 2 von 7');
    expect(row(load, before, '2026-12-12')).toBe('5. Dez. bis 11. Dez. · Puffer bis 14. Dez.');
    expect(row(load, upTo('2026-12-18'), '2026-12-18')).toBe('5. Dez. bis 11. Dez. · Vorschlag ab 22. Dez.');
    // From the earliest day: the weigh-ins still missing, at least today's.
    const gaps = upTo('2026-12-22').filter(
      (w) => !['2026-12-17', '2026-12-19', '2026-12-20'].includes(w.date),
    );
    expect(row(load, gaps, '2026-12-22')).toBe('5. Dez. bis 11. Dez. · noch 1 Wiegung');
    const fewer = gaps.filter((w) => w.date !== '2026-12-22' && w.date !== '2026-12-21');
    expect(row(load, fewer, '2026-12-22')).toBe('5. Dez. bis 11. Dez. · noch 3 Wiegungen');
    expect(row(load, upTo('2026-12-21'), '2026-12-22')).toBe('5. Dez. bis 11. Dez. · noch 1 Wiegung');
    expect(row(load, upTo('2026-12-22'), '2026-12-22')).toBe('5. Dez. bis 11. Dez. · 3 Tage Puffer');
    expect(row({ ...load, bufferDays: 1 }, upTo('2026-12-31'), '2026-12-31')).toBe(
      '5. Dez. bis 11. Dez. · 1 Tag Puffer',
    );
    expect(row({ ...load, bufferDays: 0 }, upTo('2026-12-31'), '2026-12-31')).toBe('5. Dez. bis 11. Dez.');
  });

  it('writes the dates of another year in full', () => {
    expect(row(load, before, '2027-01-10').startsWith('05.12.2026 bis 11.12.2026')).toBe(true);
  });

  it('shows the jump once done, the own one with "geändert"', () => {
    expect(phaseRowValue(load, [load], upTo('2026-12-18'), '2026-12-18')).toEqual({
      text: null,
      edited: false,
    });
    const done = phaseRowValue(load, [load], upTo('2026-12-31'), '2026-12-31');
    expect(done.text).toMatch(/^\+1,[0-4]$/);
    expect(done.edited).toBe(false);
    const own = { ...stop, offsetKg: -0.9 };
    expect(phaseRowValue(own, [own], [], '2027-03-05')).toEqual({ text: null, edited: true });
    const ownLoad = { ...load, offsetKg: 1.5 };
    expect(phaseRowValue(ownLoad, [ownLoad], upTo('2026-12-31'), '2026-12-31')).toEqual({
      text: '+1,5',
      edited: true,
    });
  });

  it('needs at least today’s weigh-in', () => {
    expect(weighInsNeeded({ settled: false, weighIns: 6, missing: 0, earliest: '2026-12-22' })).toBe(1);
    expect(weighInsNeeded({ settled: false, weighIns: 4, missing: 2, earliest: '2026-12-22' })).toBe(2);
  });

  it('says under Mehr what acts, by date only', () => {
    expect(creatineMoreHint([load], '2026-12-04', before)).toBeUndefined();
    expect(creatineMoreHint([load], '2026-12-05', before)).toBe('Ladephase bis 11. Dez.');
    expect(creatineMoreHint([load], '2026-12-12', before)).toBe('Vorschlag ab 22. Dez.');
    expect(creatineMoreHint([load], '2026-12-21', before)).toBe('Vorschlag ab 22. Dez.');
    expect(creatineMoreHint([load], '2026-12-22', before)).toBeUndefined();
    expect(creatineMoreHint([load, stop], '2027-03-10', before)).toBe('Abgesetzt seit 2. März');
  });
});

describe('creatine form', () => {
  const state = (
    form = newPhaseForm('2026-12-05'),
    weights: WeightPoint[] = before,
    phases: WaterPhase[] = [],
  ) => phaseFormState(form, phases, weights, '2026-12-06', null);

  it('starts today with the defaults and computes the days', () => {
    const s = state();
    expect(s.valid).toBe(true);
    expect(s.phase).toEqual(load);
    expect(s.hints).toEqual({ days: 'bis 11. Dez.', bufferDays: 'bis 14. Dez.' });
    expect(s.computed).toBeNull();
    expect(s.note).toBe('wird ab 22. Dez. berechnet');
    expect(state({ ...newPhaseForm('2026-12-05'), bufferDays: 0 }).hints.bufferDays).toBeUndefined();
  });

  it('switches the defaults with the kind until days are typed, keeps the own water', () => {
    const f = { ...newPhaseForm('2026-12-05'), own: 1.5 };
    expect(switchKind(f, 'creatine_stop')).toMatchObject({ days: 28, bufferDays: 7, own: 1.5 });
    expect(switchKind({ ...f, days: 5, daysTouched: true }, 'creatine_stop')).toMatchObject({
      days: 5,
      bufferDays: 3,
    });
  });

  it('stores the own water with the sign of the kind and reads it back without', () => {
    expect(formToPhase({ ...newPhaseForm('2026-12-05'), own: 1.5 })?.offsetKg).toBe(1.5);
    const s = formToPhase({ ...newPhaseForm('2027-03-02'), kind: 'creatine_stop', own: 0.9 })!;
    expect(s.offsetKg).toBe(-0.9);
    expect(phaseToForm(s).own).toBe(0.9);
    expect(formToPhase({ ...newPhaseForm('2026-12-05'), own: 0 })?.offsetKg).toBe(0);
  });

  it('refuses values out of range and overlaps', () => {
    expect(state({ ...newPhaseForm('2026-12-05'), own: 6 }).errors.own).toBe('0 bis 5 kg');
    expect(state({ ...newPhaseForm('2026-12-05'), own: Number.NaN }).valid).toBe(false);
    expect(state({ ...newPhaseForm('2026-12-05'), days: 0 }).errors.days).toBe('1 bis 60 Tage');
    expect(state({ ...newPhaseForm('2026-12-05'), bufferDays: 31 }).errors.bufferDays).toBe('0 bis 30 Tage');
    const s = state(newPhaseForm('2026-12-10'), before, [load]);
    expect(s.errors.start).toBe('Überschneidet sich mit der Phase vom 5. Dez.');
    expect(s.valid).toBe(false);
    // Editing the phase itself is no overlap.
    expect(phaseFormState(phaseToForm(load), [load], before, '2026-12-06', load.start).valid).toBe(true);
  });

  it('shows the computed water in the direction of the kind and where it comes from', () => {
    const later = (form = phaseToForm(load), weights = upTo('2026-12-31')) =>
      phaseFormState(form, [load], weights, '2026-12-31', load.start);
    const s = later();
    expect(s.computed).toBeGreaterThan(1);
    expect(s.note).toBe('aus den Wiegungen vor dem 5. Dez. und nach dem 14. Dez.');
    // Weight falling during a loading phase: the computed value is negative.
    const falling = series('2026-11-01', '2026-12-31', -1).filter(
      (w) => w.date < '2026-12-05' || w.date > '2026-12-14',
    );
    expect(later(phaseToForm(load), falling).computed).toBeLessThan(0);
    // As a stop phase the same weigh-ins read the other way.
    expect(later({ ...phaseToForm(load), kind: 'creatine_stop' }).computed).toBeLessThan(-1);
    const waiting = phaseFormState(phaseToForm(load), [load], upTo('2026-12-21'), '2026-12-22', load.start);
    expect(waiting.note).toBe('wird nach der nächsten Wiegung berechnet');
    const two = upTo('2026-12-22').filter(
      (w) => !['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-22'].includes(w.date),
    );
    expect(phaseFormState(phaseToForm(load), [load], two, '2026-12-22', load.start).note).toBe(
      'wird nach 2 weiteren Wiegungen berechnet',
    );
  });
});

describe('creatine phases in the settings', () => {
  it('saves sorted, replaces by start, removes, and writes an empty list as null', async () => {
    const db = new UserDb(`t-${uuidv7()}`);
    await putWaterPhase(db, stop);
    await putWaterPhase(db, load);
    expect((await db.settings.get(SETTINGS_ID))?.waterPhases).toEqual([load, stop]);
    const moved = { ...load, start: addDays(load.start, 1), offsetKg: 1.5 };
    await putWaterPhase(db, moved, load.start);
    expect((await db.settings.get(SETTINGS_ID))?.waterPhases).toEqual([moved, stop]);
    await removeWaterPhase(db, moved.start);
    await removeWaterPhase(db, stop.start);
    expect((await db.settings.get(SETTINGS_ID))?.waterPhases).toBeNull();
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });

  it('undoes a deletion only while no phase entered since overlaps it', async () => {
    const db = new UserDb(`t-${uuidv7()}`);
    await putWaterPhase(db, load);
    await removeWaterPhase(db, load.start);
    const overlapping = { ...load, start: addDays(load.start, 2) };
    await putWaterPhase(db, overlapping);
    expect(await restoreWaterPhase(db, load)).toBe(false);
    expect((await db.settings.get(SETTINGS_ID))?.waterPhases).toEqual([overlapping]);
    await removeWaterPhase(db, overlapping.start);
    expect(await restoreWaterPhase(db, load)).toBe(true);
    expect((await db.settings.get(SETTINGS_ID))?.waterPhases).toEqual([load]);
  });
});

describe('creatine on the progress card', () => {
  const hold = (weighIns: number, earliest = '2026-12-22', phase = load) => ({
    phase,
    settle: { settled: false, weighIns, missing: Math.max(0, 6 - weighIns), earliest },
  });

  it('says when a new suggestion comes, and the state in the footer row', () => {
    expect(holdNote(hold(0), '2026-12-06', null)).toBe('Neuer Vorschlag ab 22. Dez.');
    expect(holdFooter(hold(0), '2026-12-06')).toBe('Kreatin-Ladephase · Tag 2 von 7');
    expect(holdNote(hold(0), '2026-12-13', null)).toBe('Neuer Vorschlag ab 22. Dez.');
    expect(holdFooter(hold(0), '2026-12-13')).toBe('Kreatin-Ladephase · Puffer bis 14. Dez.');
    expect(holdNote(hold(4, '2026-12-23'), '2026-12-18', null)).toBe('Neuer Vorschlag ab 23. Dez.');
    expect(holdFooter(hold(4), '2026-12-18')).toBe('Kreatin-Ladephase · 4 von 6 Wiegungen');
    expect(holdNote(hold(4), '2026-12-22', null)).toBe('Neuer Vorschlag nach 2 weiteren Wiegungen');
    expect(holdFooter(hold(4), '2026-12-22')).toBe('Kreatin-Ladephase · 4 von 6 Wiegungen');
    expect(holdNote(hold(7), '2026-12-22', null)).toBe('Neuer Vorschlag nach der nächsten Wiegung');
    expect(holdFooter(hold(7), '2026-12-22')).toBe('Kreatin-Ladephase');
    expect(holdNote(hold(0, '2027-04-13', stop), '2027-03-10', null)).toBe('Neuer Vorschlag ab 13. Apr.');
    expect(holdFooter(hold(0, '2027-04-13', stop), '2027-03-10')).toBe('Kreatin abgesetzt · Tag 9 von 28');
  });

  it('a phase in the first 28 days: every line names the day a suggestion can really come', () => {
    // The first weigh-in on 1 December, one every day: the phase is through on 22 December, the 28 days on the 29th.
    const weights = series('2026-12-01', '2026-12-31');
    const known = (today: string) => weights.filter((w) => w.date <= today);
    const on = (today: string) =>
      measuredExpenditure({
        date: today,
        days: known(today).map((w) => ({ date: w.date, kg: w.kg, kcal: null })),
        model: null,
        weights: known(today),
        phases: [load],
      });
    expect(dateRange('2026-12-01', '2026-12-31').find((d) => on(d).maySuggest)).toBe('2026-12-29');
    for (const today of dateRange('2026-12-05', '2026-12-28'))
      expect(suggestionWait(on(today), today), today).toMatch(/ ab 29\. Dez\.$/);
    // The list of the phases and "Mehr" say the same day.
    expect(phaseRowDetail(load, [load], known('2026-12-18'), '2026-12-18')).toMatch(
      /Vorschlag ab 29\. Dez\.$/,
    );
    expect(creatineMoreHint([load], '2026-12-12', known('2026-12-12'))).toBe('Vorschlag ab 29. Dez.');
    // Weigh-ins are still missing on the phase's earliest day, but the 28 days are the later wait.
    expect(holdNote(hold(4), '2026-12-22', '2026-12-29')).toBe('Neuer Vorschlag ab 29. Dez.');
    expect(holdNote(hold(4), '2026-12-29', '2026-12-29')).toBe('Neuer Vorschlag nach 2 weiteren Wiegungen');
  });

  it('names the phases whose water the measured value knows, the kg only when set by hand', () => {
    expect(waterSentence([load, { ...stop, offsetKg: -1 }], '2027-04-20')).toBe(
      'Kreatin-Ladephase 05.12.2026 bis 11.12.2026: Wasser herausgerechnet. ' +
        'Kreatin abgesetzt 2. März bis 29. März: -1\u00a0kg Wasser herausgerechnet',
    );
    expect(waterSentence([], '2026-12-06')).toBe('');
  });
});
