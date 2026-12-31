/** What the training page works out from the logged trainings (never the steps). */
import {
  addDays,
  groupTrainingEntries,
  metFor,
  shortSportName,
  trainingItemsOf,
  trainingKcal,
  type DailyRow,
  type ExerciseEntry,
  type ExerciseTemplate,
  type ISODate,
} from '@ft/shared';
import { packageName } from '@/db/trainingGroupDraft';
import { trainingTitle, type TypeOption } from '@/features/exercise/training';
import { fmtDate, fmtRelativeDay, fmtWeekdayDot } from '@/lib/format';
import { meanOf, sumOf } from '../shared/measures';

/** One training as the diary's card lists it: a package of activities or a single free entry. */
export interface LoggedTraining {
  key: string;
  date: ISODate;
  at: number;
  name: string;
  /** The package's id, null for a free entry. */
  groupId: string | null;
  templateId: string | null;
  parts: ExerciseEntry[];
  minutes: number;
  kcal: number;
}

/** Newest first. `names`: every saved training, also deleted ones. */
export function loggedTrainings(
  entries: readonly ExerciseEntry[],
  names: ReadonlyMap<string, string> | undefined,
): LoggedTraining[] {
  return groupTrainingEntries(entries)
    .map((row) => {
      const parts = row.kind === 'group' ? row.entries : [row.entry];
      const templateId = row.kind === 'group' ? row.templateId : null;
      const first = parts[0]!;
      return {
        key: row.kind === 'group' ? row.groupId : first.id,
        date: first.date,
        at: first.loggedAt,
        name:
          row.kind === 'group'
            ? packageName(templateId ? names?.get(templateId) : null, parts)
            : trainingTitle(first, names).title,
        groupId: row.kind === 'group' ? row.groupId : null,
        templateId,
        parts,
        minutes: sumOf(parts.map((p) => p.minutes)),
        kcal: sumOf(parts.map((p) => p.kcal)),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}

export interface Figures {
  minutes: number;
  /** Burned by training, without the steps. */
  kcal: number;
  trainings: number;
  trainingDays: number;
  /** Mean per day with steps; the running day does not count (unless it is the period). */
  steps: number | null;
  /** Walking distance in all and per day that has one. */
  km: number | null;
  kmPerDay: number | null;
}

export function figuresOf(rows: readonly DailyRow[], today: ISODate): Figures {
  const done = rows.filter((r) => rows.length === 1 || r.date !== today);
  const walked = rows.flatMap((r) => (r.distanceM === null ? [] : [r.distanceM / 1000]));
  return {
    minutes: sumOf(rows.map((r) => r.exerciseMinutes)),
    kcal: sumOf(rows.map((r) => r.exerciseKcal - r.stepsKcal)),
    trainings: sumOf(rows.map((r) => r.trainings)),
    trainingDays: rows.filter((r) => r.exerciseMinutes > 0).length,
    steps: meanOf(done.flatMap((r) => (r.steps === null ? [] : [r.steps]))),
    km: walked.length ? sumOf(walked) : null,
    kmPerDay: meanOf(done.flatMap((r) => (r.distanceM === null ? [] : [r.distanceM / 1000]))),
  };
}

export interface Sport {
  typeKey: string;
  /** The name of the newest entry. */
  name: string;
  minutes: number;
  kcal: number;
}

/** The sports of these entries, the one with the most time first. */
export function sportsOf(entries: readonly ExerciseEntry[]): Sport[] {
  const by = new Map<string, Sport & { at: number }>();
  for (const e of entries) {
    const s = by.get(e.typeKey) ?? { typeKey: e.typeKey, name: e.name, minutes: 0, kcal: 0, at: 0 };
    s.minutes += e.minutes;
    s.kcal += e.kcal;
    if (e.loggedAt >= s.at) {
      s.at = e.loggedAt;
      s.name = e.name;
    }
    by.set(e.typeKey, s);
  }
  return [...by.values()]
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'de'))
    .map(({ at: _, ...s }) => s);
}

const SHADES = [
  'var(--exercise)',
  'color-mix(in oklab, var(--exercise) 62%, var(--card))',
  'color-mix(in oklab, var(--exercise) 34%, var(--card))',
];
export const OTHER_COLOR = 'var(--bar-neutral)';

export interface SportSeries {
  key: string;
  label: string;
  color: string;
  keys: readonly string[];
}

/**
 * The series of the chart "by sport": the three sports with the most time over all days have their own colour, which
 * another period does not change; all others are one grey series.
 */
export function sportSeries(all: readonly ExerciseEntry[], shown: readonly ExerciseEntry[]): SportSeries[] {
  const order = sportsOf(all)
    .slice(0, SHADES.length)
    .map((s) => s.typeKey);
  const present = sportsOf(shown);
  const own = order.flatMap((key, i) => {
    const s = present.find((p) => p.typeKey === key);
    return s ? [{ key, label: shortSportName(s.name), color: SHADES[i]!, keys: [key] }] : [];
  });
  const rest = present.filter((p) => !order.includes(p.typeKey));
  if (!rest.length) return own;
  const label = rest.length === 1 ? shortSportName(rest[0]!.name) : 'Weitere';
  return [...own, { key: 'rest', label, color: OTHER_COLOR, keys: rest.map((r) => r.typeKey) }];
}

/** Duration and kcal of a saved training with this weight, as `/trainings` shows it on the phone. */
export function savedTotals(template: ExerciseTemplate, sports: readonly TypeOption[], weightKg: number) {
  const items = trainingItemsOf(template);
  return {
    minutes: sumOf(items.map((i) => i.minutes)),
    kcal: sumOf(
      items.map((i) => {
        const type = sports.find((s) => s.key === i.typeKey);
        return type ? trainingKcal(metFor(type, i.intensity), weightKg, i.minutes) : 0;
      }),
    ),
  };
}

export interface Use {
  count: number;
  last: ISODate | null;
}

/** How often and when last: per key, one for each item that names it. */
export function usesBy<T extends { date: ISODate }>(
  list: readonly T[],
  keyOf: (item: T) => string | null,
): ReadonlyMap<string, Use> {
  const out = new Map<string, Use>();
  for (const item of list) {
    const key = keyOf(item);
    if (key === null) continue;
    const use = out.get(key) ?? { count: 0, last: null };
    out.set(key, {
      count: use.count + 1,
      last: use.last && use.last > item.date ? use.last : item.date,
    });
  }
  return out;
}

/** "Heute", "Gestern", else "Mo. 12.10.", of another year the full date. */
export function dayText(date: ISODate, today: ISODate): string {
  if (date >= addDays(today, -1) && date <= today) return fmtRelativeDay(date, today);
  return date.slice(0, 4) === today.slice(0, 4) ? fmtWeekdayDot(date) : fmtDate(date);
}
