import {
  addDays,
  diffDays,
  MAX_PHASE_OFFSET_KG,
  PHASE_SETTLE_WEIGH_INS,
  phaseConflict,
  phaseJump,
  phaseSettle,
  phaseSpan,
  phaseStage,
  suggestFromDay,
  WATER_PHASE_DEFAULTS,
  type ExpenditureHold,
  type ISODate,
  type PhaseSettle,
  type WaterPhase,
  type WeightPoint,
} from '@ft/shared';
import { fmt0, fmt1, fmtDate, fmtDayMonthShort } from '@/lib/format';

/**
 * Texts and form logic of the creatine page (pure). "Kreatin" in the UI, `waterPhases` in code.
 */

export type PhaseKind = WaterPhase['kind'];

export const PHASE_TITLE: Record<PhaseKind, string> = {
  creatine_load: 'Ladephase',
  creatine_stop: 'Abgesetzt',
};
/** The name in sentences of the progress card ("Kreatin-Ladephase 5. Dez. bis 11. Dez.: Wasser herausgerechnet"). */
export const PHASE_NAME: Record<PhaseKind, string> = {
  creatine_load: 'Kreatin-Ladephase',
  creatine_stop: 'Kreatin abgesetzt',
};

/** Days after the span until a new suggestion at the earliest (`PHASE_SETTLE_SPAN_DAYS` after the first weigh-in). */
export const earliestSuggestion = (p: WaterPhase): ISODate => addDays(phaseSpan(p).to, 8);

/** The later of the two waits: `day` of the phase, or the end of the model's first 28 days. */
const notBefore = (day: ISODate, suggestFrom: ISODate | null): ISODate =>
  suggestFrom !== null && suggestFrom > day ? suggestFrom : day;

/** Weigh-ins still needed once the earliest day is reached: at least the one of today. */
export const weighInsNeeded = (settle: PhaseSettle): number => Math.max(settle.missing, 1);

/** Signed kg of a jump ("+1,2 kg", "-0,9 kg"). */
/** A signed jump without its unit ("+1,2"), for a row whose value carries "kg" itself. */
export const fmtSignedKg = (kg: number): string => `${kg > 0 ? '+' : ''}${fmt1(kg)}`;
export const fmtJump = (kg: number): string => `${fmtSignedKg(kg)}\u00a0kg`;

/** "5. Dez. bis 11. Dez.", with full dates for a phase that does not start in the running year. */
export function phaseDates(p: WaterPhase, today: ISODate): string {
  const { lastDay } = phaseSpan(p);
  const fmt = p.start.slice(0, 4) === today.slice(0, 4) ? fmtDayMonthShort : fmtDate;
  return `${fmt(p.start)} bis ${fmt(lastDay)}`;
}

const days = (n: number, one: string, many: string) => `${fmt0(n)} ${n === 1 ? one : many}`;

/** The subline of a phase in the list: its days, then its state. */
export function phaseRowDetail(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  today: ISODate,
): string {
  const span = phaseSpan(p);
  const stage = phaseStage(p, phases, weights, today);
  let state: string | null = null;
  if (stage === 'running') state = `Tag ${fmt0(diffDays(p.start, today) + 1)} von ${fmt0(p.days)}`;
  else if (stage === 'buffer') state = `Puffer bis ${fmtDayMonthShort(span.to)}`;
  else if (stage === 'settling') {
    const settle = phaseSettle(p, phases, weights, today);
    const earliest = notBefore(settle.earliest, suggestFromDay(weights, today));
    if (today < earliest) state = `Vorschlag ab ${fmtDayMonthShort(earliest)}`;
    else {
      const n = weighInsNeeded(settle);
      state = `noch ${days(n, 'Wiegung', 'Wiegungen')}`;
    }
  } else if (stage === 'done' && p.bufferDays > 0) state = `${days(p.bufferDays, 'Tag', 'Tage')} Puffer`;
  const dates = phaseDates(p, today);
  return state ? `${dates} · ${state}` : dates;
}

/** The value at the right of a row: the jump once the phase is done and there is one. */
export function phaseRowValue(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  today: ISODate,
): { text: string | null; edited: boolean } {
  // `text` is the signed number; the row shows "kg" behind it.
  const jump = phaseJump(p, phases, weights, today);
  const done = phaseStage(p, phases, weights, today) === 'done';
  return { text: done && jump.kg !== null ? fmtSignedKg(jump.kg) : null, edited: jump.edited };
}

/**
 * The subline of "Kreatin" under Mehr, by date only: while a phase acts, else nothing. The weigh-ins only say when
 * the model began (`suggestFromDay`).
 */
export function creatineMoreHint(
  phases: readonly WaterPhase[],
  today: ISODate,
  weights: readonly WeightPoint[],
): string | undefined {
  for (const p of [...phases].sort((a, b) => b.start.localeCompare(a.start))) {
    const span = phaseSpan(p);
    if (today < p.start) continue;
    if (today <= span.lastDay)
      return p.kind === 'creatine_load'
        ? `Ladephase bis ${fmtDayMonthShort(span.lastDay)}`
        : `Abgesetzt seit ${fmtDayMonthShort(p.start)}`;
    if (today <= addDays(span.to, 7))
      return `Vorschlag ab ${fmtDayMonthShort(notBefore(earliestSuggestion(p), suggestFromDay(weights, today)))}`;
    return undefined;
  }
  return undefined;
}

// ---- Form -------------------------------------------------------------------------------------

export interface PhaseForm {
  kind: PhaseKind;
  start: ISODate;
  days: number | null;
  bufferDays: number | null;
  /** Days or buffer typed by hand: a switch of the kind keeps them. */
  daysTouched: boolean;
  /** The own water without sign; null = computed, NaN = emptied. */
  own: number | null;
}

/** The direction of the water: up while loading, down after stopping. */
export const waterDir = (kind: PhaseKind): 1 | -1 => (kind === 'creatine_load' ? 1 : -1);

export function newPhaseForm(today: ISODate): PhaseForm {
  const d = WATER_PHASE_DEFAULTS.creatine_load;
  return {
    kind: 'creatine_load',
    start: today,
    days: d.days,
    bufferDays: d.bufferDays,
    daysTouched: false,
    own: null,
  };
}

export function phaseToForm(p: WaterPhase): PhaseForm {
  return {
    kind: p.kind,
    start: p.start,
    days: p.days,
    bufferDays: p.bufferDays,
    daysTouched: true,
    own: p.offsetKg === null ? null : Math.abs(p.offsetKg),
  };
}

/** A switch of the kind: defaults of the kind while days and buffer are untouched, the own water stays. */
export function switchKind(form: PhaseForm, kind: PhaseKind): PhaseForm {
  if (form.daysTouched) return { ...form, kind };
  const d = WATER_PHASE_DEFAULTS[kind];
  return { ...form, kind, days: d.days, bufferDays: d.bufferDays };
}

const validDays = (n: number | null) => n !== null && Number.isInteger(n) && n >= 1 && n <= 60;
const validBuffer = (n: number | null) => n !== null && Number.isInteger(n) && n >= 0 && n <= 30;
const validOwn = (n: number | null) =>
  n === null || (Number.isFinite(n) && n >= 0 && n <= MAX_PHASE_OFFSET_KG);

/** The phase the form describes, or null while a field is invalid (the date conflict aside). */
export function formToPhase(form: PhaseForm): WaterPhase | null {
  if (!validDays(form.days) || !validBuffer(form.bufferDays) || !validOwn(form.own)) return null;
  return {
    kind: form.kind,
    start: form.start,
    days: form.days!,
    bufferDays: form.bufferDays!,
    offsetKg: form.own === null ? null : Math.round(waterDir(form.kind) * form.own * 10) / 10 || 0,
  };
}

export interface PhaseFormState {
  phase: WaterPhase | null;
  errors: { start: string | null; days: string | null; bufferDays: string | null; own: string | null };
  /** `hint` of the two number fields: the computed day. */
  hints: { days: string | undefined; bufferDays: string | undefined };
  /** The computed water in the direction of the kind (negative when the weigh-ins run against it). */
  computed: number | null;
  /** The grey line under the water field. */
  note: string;
  valid: boolean;
}

/** Everything the dialog shows for a form, against the stored phases (`editing` = start of the edited one). */
export function phaseFormState(
  form: PhaseForm,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  today: ISODate,
  editing: ISODate | null,
): PhaseFormState {
  const errors = {
    start: null as string | null,
    days: validDays(form.days) ? null : '1 bis 60 Tage',
    bufferDays: validBuffer(form.bufferDays) ? null : '0 bis 30 Tage',
    own: validOwn(form.own) ? null : `0 bis ${fmt0(MAX_PHASE_OFFSET_KG)} kg`,
  };
  // The span and the computed value do not depend on the own water.
  const shape = formToPhase({ ...form, own: null });
  const phase = formToPhase(form);
  let computed: number | null = null;
  let note = '';
  const hints: PhaseFormState['hints'] = { days: undefined, bufferDays: undefined };
  if (shape) {
    const span = phaseSpan(shape);
    hints.days = `bis ${fmtDayMonthShort(span.lastDay)}`;
    if (shape.bufferDays > 0) hints.bufferDays = `bis ${fmtDayMonthShort(span.to)}`;
    const conflict = phaseConflict(phases, shape, editing ?? undefined);
    if (conflict) errors.start = `Überschneidet sich mit der Phase vom ${fmtDayMonthShort(conflict.start)}`;
    const others = phases.filter((p) => p.start !== editing);
    const all = conflict ? others : [...others, shape];
    const jump = phaseJump(shape, all, weights, today);
    computed = jump.computedKg === null ? null : waterDir(form.kind) * jump.computedKg || 0;
    if (computed !== null)
      note = `aus den Wiegungen vor dem ${fmtDayMonthShort(span.from)} und nach dem ${fmtDayMonthShort(span.to)}`;
    else {
      const settle = phaseSettle(shape, all, weights, today);
      if (settle.settled) note = `zu wenige Wiegungen vor dem ${fmtDayMonthShort(span.from)}`;
      else if (today < settle.earliest) note = `wird ab ${fmtDayMonthShort(settle.earliest)} berechnet`;
      else {
        const n = weighInsNeeded(settle);
        note =
          n === 1
            ? 'wird nach der nächsten Wiegung berechnet'
            : `wird nach ${fmt0(n)} weiteren Wiegungen berechnet`;
      }
    }
  }
  const valid = phase !== null && !errors.start;
  return { phase, errors, hints, computed, note, valid };
}

// ---- Progress card ----------------------------------------------------------------------------

/**
 * The line where the suggestion would be while a phase holds it back: the day it can really come, never before
 * the first 28 days are over (`Expenditure.suggestFrom`).
 */
export function holdNote(hold: ExpenditureHold, today: ISODate, suggestFrom: ISODate | null): string {
  const settled = today <= phaseSpan(hold.phase).to ? earliestSuggestion(hold.phase) : hold.settle.earliest;
  const earliest = notBefore(settled, suggestFrom);
  if (today < earliest) return `Neuer Vorschlag ab ${fmtDayMonthShort(earliest)}`;
  const n = weighInsNeeded(hold.settle);
  return n === 1
    ? 'Neuer Vorschlag nach der nächsten Wiegung'
    : `Neuer Vorschlag nach ${fmt0(n)} weiteren Wiegungen`;
}

/** The running phase in one short line: the footer row of the card, the line under a new goal. */
export function holdFooter(hold: ExpenditureHold, today: ISODate): string {
  const p = hold.phase;
  const span = phaseSpan(p);
  const name = PHASE_NAME[p.kind];
  if (today <= span.lastDay) return `${name} · Tag ${fmt0(diffDays(p.start, today) + 1)} von ${fmt0(p.days)}`;
  if (today <= span.to) return `${name} · Puffer bis ${fmtDayMonthShort(span.to)}`;
  const { weighIns, earliest } = hold.settle;
  if (weighIns >= PHASE_SETTLE_WEIGH_INS && today >= earliest) return name;
  return `${name} · ${fmt0(Math.min(weighIns, PHASE_SETTLE_WEIGH_INS))} von ${fmt0(PHASE_SETTLE_WEIGH_INS)} Wiegungen`;
}

/**
 * The phases whose water the measured value knows, one sentence each, the last without its period (a footnote
 * ends without one). The kg only when set by hand: otherwise the model finds them out itself.
 */
export function waterSentence(phases: readonly WaterPhase[], today: ISODate): string {
  return phases
    .map((p) => {
      const water = p.offsetKg === null ? 'Wasser' : `${fmtJump(p.offsetKg)} Wasser`;
      return `${PHASE_NAME[p.kind]} ${phaseDates(p, today)}: ${water} herausgerechnet`;
    })
    .join('. ');
}
