import type { KcalVerdict, StripMark } from '@ft/shared';
import type { WeekMarksPref } from '@/lib/appearance';
import { cn } from '@/lib/utils';

/**
 * One day of the week strip and of the calendar (`MonthGrid`) as it is drawn: the diary's strip renders
 * its links with it, the calendar its days (without the weekday, which stands above the months), Mehr → Aussehen
 * its example weeks. `dots` is the look before the verdict: a red
 * dot for food, a blue one for training. The others say how the day stands against its budget
 * (`kcalVerdict`): a ring around the number (`ring`, `ringArc`) or the tint of the cell (`field`, `fieldFrame`,
 * `fieldFoot`), green within, grey under it. Over the target the ring turns light red and carries an arc from 12 o'clock as long as
 * the excess; the fields show three reds (`overLevel`).
 * Training is a blue dot, an outer arc, a frame or a foot.
 */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const share = (part: number, whole: number) => (whole > 0 ? part / whole : 1);

/** Part of the ring filled by what was eaten (not over the target). */
export const ringShare = (eatenKcal: number, budgetKcal: number) =>
  clamp(share(eatenKcal, budgetKcal), 0.04, 1);
/** Excess arc of a day over its budget (ring looks): the excess against the budget. */
export const excessShare = (eatenKcal: number, budgetKcal: number) =>
  clamp(share(eatenKcal - budgetKcal, budgetKcal), 0.07, 1);
/** Training arc of `ringArc`: the day's training kcal against its budget, credited or not. */
export const trainingShare = (trainingKcal: number, budgetKcal: number) =>
  clamp(share(trainingKcal, budgetKcal), 0.08, 1);

const hasVerdict = (variant: WeekMarksPref) => variant !== 'dots';
const isField = (variant: WeekMarksPref) =>
  variant === 'field' || variant === 'fieldFrame' || variant === 'fieldFoot';

/** The verdict the day shows in this look (none in `dots`). */
const verdictOf = (mark: StripMark | undefined, variant: WeekMarksPref) =>
  hasVerdict(variant) ? (mark?.verdict ?? null) : null;

const FIELD = { ok: 'bg-strip-ok', under: 'bg-strip-under' } as const;
const VERDICT_WORD = { under: 'unter dem Ziel', ok: 'im Ziel', over: 'über dem Ziel' } as const;
/** The filled part of the ring, on the ground and on the selected day. */
const RING = {
  under: ['stroke-muted-foreground', 'stroke-primary-foreground/55'],
  ok: ['stroke-good', 'stroke-primary-foreground'],
  over: ['stroke-strip-over-ring-1', 'stroke-primary-foreground/55'],
} as const;

const FIELD_OVER = {
  1: 'bg-strip-over-1',
  2: 'bg-strip-over-2',
  3: 'bg-strip-over-3',
} as const;

/** Classes of the cell itself (link or example): shape, selection, today and the tinted field. */
export function stripDayClass({
  mark,
  selected,
  today,
  variant,
  inCell = false,
}: {
  mark: StripMark | undefined;
  selected: boolean;
  today: boolean;
  variant: WeekMarksPref;
  /** A day of the calendar: the drawing lies inside its cell, which is the control, and leaves room for its focus ring. */
  inCell?: boolean;
}): string {
  const verdict = verdictOf(mark, variant);
  const field = isField(variant) && !selected && verdict;
  return cn(
    'flex flex-col items-center justify-center overflow-hidden rounded-lg text-xs',
    inCell ? 'absolute inset-px group-focus-visible:inset-0.75' : 'relative h-14',
    selected && 'bg-primary text-primary-foreground',
    !selected && today && 'font-semibold',
    // Red today text reads on the ground only: on a tinted field today stays bold in the text colour.
    !selected && today && !field && 'text-primary',
    field && (verdict === 'over' ? FIELD_OVER[mark!.level ?? 1] : FIELD[verdict]),
  );
}

/** Whether the cell carries a tint (hover must not cover it). */
export function stripDayTinted(mark: StripMark | undefined, selected: boolean, variant: WeekMarksPref) {
  return selected || (isField(variant) && !!verdictOf(mark, variant));
}

/** Data attributes of the cell (tests and checks). */
export function stripDayData(mark: StripMark | undefined, variant: WeekMarksPref) {
  const verdict = verdictOf(mark, variant);
  return {
    'data-verdict': verdict ?? undefined,
    'data-level': verdict === 'over' ? (mark!.level ?? undefined) : undefined,
    'data-training': mark?.training ? '' : undefined,
  };
}

/** The text of the day for screen readers (the link's name). */
export function stripDayLabel(dayName: string, mark: StripMark | undefined, variant: WeekMarksPref): string {
  const verdict = verdictOf(mark, variant);
  return [
    dayName,
    mark?.food && 'Essen eingetragen',
    verdict && VERDICT_WORD[verdict],
    mark?.training && 'Training eingetragen',
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * The content of a day cell: weekday, number, ring, dots, frame and foot. All of it is a picture. Without
 * `weekday` (the calendar) nothing but the number is left to mark `today` on a tinted field, where red text
 * would not read: a circle around it does.
 */
export function StripDay({
  weekday,
  day,
  mark,
  selected,
  today = false,
  variant,
}: {
  weekday?: string;
  day: number;
  mark: StripMark | undefined;
  selected: boolean;
  /** Only read without a `weekday`. */
  today?: boolean;
  variant: WeekMarksPref;
}) {
  const verdict = verdictOf(mark, variant);
  const circled = !weekday && today && !selected && isField(variant) && !!verdict;
  const ringed = variant === 'ring' || variant === 'ringArc';
  const food = !!mark?.food;
  const training = !!mark?.training;
  // Without a verdict (no goal, an incomplete day, the running day) a dot still says that food was
  // logged: grey, because red would read as a verdict. In `dots` and `field` food is the red dot on every day.
  const everyDay = variant === 'dots' || variant === 'field';
  const foodDot = food && (everyDay || !verdict);
  const trainingDot = training && (variant === 'dots' || variant === 'ring' || variant === 'field');
  return (
    <>
      {weekday && (
        <span aria-hidden className={cn(ringed && 'leading-3')}>
          {weekday}
        </span>
      )}
      {ringed ? (
        <DayRing day={day} mark={mark} selected={selected} arc={variant === 'ringArc'} verdict={verdict} />
      ) : (
        <span
          aria-hidden
          className={cn(
            'tabular text-base font-semibold',
            circled && 'grid size-7 place-items-center rounded-full border-2 border-current leading-none',
            // The darkest red field (`--strip-over-3`) keeps the text colour: the red number would not read.
            variant === 'field' &&
              verdict === 'over' &&
              !selected &&
              (mark?.level ?? 1) < 3 &&
              'text-strip-over-num',
          )}
        >
          {day}
        </span>
      )}
      <span aria-hidden className="mt-0.5 flex h-1 gap-0.75">
        {foodDot && (
          <span
            data-dot="food"
            className={cn(
              'size-1 rounded-full',
              selected ? 'bg-primary-foreground' : everyDay ? 'bg-primary' : 'bg-muted-foreground',
            )}
          />
        )}
        {trainingDot && <span data-dot="training" className="size-1 rounded-full bg-exercise" />}
      </span>
      {variant === 'fieldFrame' && training && (
        <span
          aria-hidden
          data-mark="frame"
          className={cn(
            'pointer-events-none absolute border-2',
            selected
              ? 'inset-0.5 rounded-md border-primary-foreground'
              : 'inset-0 rounded-lg border-exercise',
          )}
        />
      )}
      {variant === 'fieldFoot' && training && (
        <span
          aria-hidden
          data-mark="foot"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1.25 bg-exercise"
        />
      )}
    </>
  );
}

/** The number inside its ring (`ring`: 30 px, `ringArc`: 32 px with the training arc outside). */
function DayRing({
  day,
  mark,
  selected,
  arc,
  verdict,
}: {
  day: number;
  mark: StripMark | undefined;
  selected: boolean;
  arc: boolean;
  verdict: KcalVerdict | null;
}) {
  const size = arc ? 32 : 30;
  const c = size / 2;
  const r = arc ? 11.25 : 13;
  const C = 2 * Math.PI * r;
  const at = { cx: c, cy: c, r };
  const fill = verdict && mark ? (verdict === 'over' ? 1 : ringShare(mark.eatenKcal, mark.budgetKcal)) : 0;
  const excess = verdict === 'over' && mark ? excessShare(mark.eatenKcal, mark.budgetKcal) : 0;
  const outer = 2 * Math.PI * 15;
  const trainingLen = arc && mark?.training ? trainingShare(mark.trainingKcal, mark.budgetKcal) * outer : 0;
  return (
    <span aria-hidden className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full fill-none">
        <g transform={`rotate(-90 ${c} ${c})`}>
          {verdict && (
            <>
              <circle
                {...at}
                data-mark="ring"
                strokeWidth={2.5}
                className={selected ? 'stroke-primary-foreground/30' : 'stroke-strip-track'}
              />
              <circle
                {...at}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={`${fill * C} ${C}`}
                className={RING[verdict][selected ? 1 : 0]}
              />
              {excess > 0 && (
                <circle
                  {...at}
                  data-mark="excess"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeDasharray={`${excess * C} ${C}`}
                  className={selected ? 'stroke-primary-foreground' : 'stroke-strip-over-ring-3'}
                />
              )}
            </>
          )}
          {trainingLen > 0 && (
            // Ends at 12 o'clock, so it grows counterclockwise from there.
            <circle
              cx={c}
              cy={c}
              r={15}
              data-mark="arc"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeDasharray={`${trainingLen} ${outer}`}
              strokeDashoffset={trainingLen - outer}
              className={selected ? 'stroke-primary-foreground' : 'stroke-exercise'}
            />
          )}
        </g>
      </svg>
      <span className={cn('tabular relative leading-none font-semibold', arc ? 'text-caption' : 'text-sm')}>
        {day}
      </span>
    </span>
  );
}
