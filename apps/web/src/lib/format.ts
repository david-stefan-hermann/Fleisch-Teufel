import { diffDays, parseISODate, type ISODate } from '@ft/shared';

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

/**
 * A value that shows as zero with `digits` decimals is zero: `Intl` prints −0 and −0,004 as "-0".
 */
const noNegativeZero = (n: number, digits: number) => (Math.round(Math.abs(n) * 10 ** digits) === 0 ? 0 : n);

/** Whole number (kcal). */
export const fmt0 = (n: number) => nf0.format(noNegativeZero(Math.round(n), 0));
/** One decimal max (grams of macros). */
export const fmt1 = (n: number) => nf1.format(noNegativeZero(n, 1));
export const fmt2 = (n: number) => nf2.format(noNegativeZero(n, 2));
const fixed = [0, 1, 2].map(
  (d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }),
);
/** Exactly `digits` decimals (0 to 2): "84,50", "1,0". */
export const fmtFixed = (n: number, digits: 0 | 1 | 2) => fixed[digits]!.format(noNegativeZero(n, digits));

/** Grams with sensible precision: 0.4 g, 12.5 g, 230 g. */
export function fmtGrams(n: number, unit = 'g'): string {
  const v = Math.abs(n) >= 100 ? nf0.format(n) : Math.abs(n) >= 1 ? nf1.format(n) : nf2.format(n);
  return `${v}\u00a0${unit}`;
}

/** The weight of a food or portion: below 100 g with its decimals (2,35 g, 12,35 g), else whole grams. */
export const fmtWeight = (n: number, unit = 'g') =>
  Math.abs(n) < 100 ? `${fmt2(n)}\u00a0${unit}` : fmtGrams(n, unit);

export const fmtKcal = (n: number) => `${fmt0(n)}\u00a0kcal`;

/** Parses German or English decimal input ("1,5" / "1.5"); NaN for empty/invalid. */
export function parseDecimal(input: string): number {
  let s = input.trim().replace(/\s/g, '');
  // "1.000" is the German thousands grouping, not one point zero.
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  if (!s || !/^-?\d*\.?\d*$/.test(s)) return Number.NaN;
  return Number.parseFloat(s);
}

const dayLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const dayLongYear = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const dateNumeric = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const monthYear = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
const timeShort = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export const fmtDayLong = (d: ISODate) => dayLong.format(parseISODate(d));
const weekdayLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long' });
const dayMonth = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' });
/** "Dienstag". */
export const fmtWeekday = (d: ISODate) => weekdayLong.format(parseISODate(d));
/** "3. November". */
export const fmtDayMonth = (d: ISODate) => dayMonth.format(parseISODate(d));
const dayMonthShort = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
/** "6. Dez." */
export const fmtDayMonthShort = (d: ISODate) => dayMonthShort.format(parseISODate(d));
/** "Montag, 2. November 2026" (heading of the shared day image). */
export const fmtDayLongYear = (d: ISODate) => dayLongYear.format(parseISODate(d));
export const fmtDate = (d: ISODate) => dateNumeric.format(parseISODate(d));
/** Calendar date of a timestamp (e.g. when a record was deleted). */
export const fmtDateOf = (ms: number) => dateNumeric.format(new Date(ms));
export const fmtMonth = (d: ISODate) => monthYear.format(parseISODate(d));
const monthLong = new Intl.DateTimeFormat('de-DE', { month: 'long' });
/** "Dezember". */
export const fmtMonthName = (d: ISODate) => monthLong.format(parseISODate(d));
const monthShort = new Intl.DateTimeFormat('de-DE', { month: 'short' });
/** "Dez" (under a picture of the month). */
export const fmtMonthShort = (d: ISODate) => monthShort.format(parseISODate(d));
export const fmtTime = (ms: number) => timeShort.format(new Date(ms));

/** "Heute", "Gestern", "Morgen" or the long date. */
const rtf = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

const dayShort = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
/** "Do., 15. Okt." (narrow headers). */
export const fmtDayShort = (d: ISODate) => dayShort.format(parseISODate(d));
/** "Fr." (alone the weekday comes without its dot, so it is taken from the short date). */
export function fmtWeekdayShort(d: ISODate): string {
  const day = dayShort.formatToParts(parseISODate(d)).find((p) => p.type === 'weekday')?.value ?? '';
  return day.endsWith('.') ? day : `${day}.`;
}

/** "06.12." (photo tiles and lists). */
export const fmtDayDot = (d: ISODate) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

/** The days of a block: "24. bis 30.12.", over the end of a month "28.11. bis 04.12.". */
export const fmtDaySpan = (from: ISODate, to: ISODate) =>
  `${from.slice(0, 7) === to.slice(0, 7) ? `${from.slice(8, 10)}.` : fmtDayDot(from)} bis ${fmtDayDot(to)}`;

/** "06.12.", a day of another year than `today` as "06.12.2025". */
export const fmtDayDotYear = (d: ISODate, today: ISODate) =>
  d.slice(0, 4) === today.slice(0, 4) ? fmtDayDot(d) : fmtDate(d);

/** "So. 06.12." */
export const fmtWeekdayDot = (d: ISODate) => `${fmtWeekdayShort(d)} ${fmtDayDot(d)}`;

/** "So. 06.12. · 07:16": day and time of a progress photo (its day may differ from the clock's). */
export const fmtPhotoWhen = (p: { date: ISODate; takenAt: string }) =>
  `${fmtWeekdayDot(p.date)} · ${p.takenAt.slice(11, 16)}`;

/** "Heute", "Gestern", "Morgen", else the long date (or the short one with `short`). */
export function fmtRelativeDay(d: ISODate, today: ISODate, short = false): string {
  const diff = Math.round((parseISODate(d).getTime() - parseISODate(today).getTime()) / 86_400_000);
  if (Math.abs(diff) <= 1) {
    const s = rtf.format(diff, 'day');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return short ? fmtDayShort(d) : fmtDayLong(d);
}

export function fmtAgo(ms: number, now = Date.now()): string {
  const s = Math.round((ms - now) / 1000);
  if (Math.abs(s) < 60) return 'gerade eben';
  const m = Math.round(s / 60);
  if (Math.abs(m) < 60) return rtf.format(m, 'minute');
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rtf.format(h, 'hour');
  return rtf.format(Math.round(h / 24), 'day');
}

const rtfShort = new Intl.RelativeTimeFormat('de-DE', { style: 'short' });
/** "gerade eben", "vor 2 Min." (no line break inside): the age of a reading in whole minutes. */
export const fmtMinutesAgo = (minutes: number) =>
  minutes < 1 ? 'gerade eben' : rtfShort.format(-minutes, 'minute').replace(/ /g, '\u00a0');

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;
/** A size in bytes: "830 KB", "4,2 MB", "1,3 GB". */
export function fmtBytes(bytes: number): string {
  if (bytes < MB) return `${fmt0(bytes / KB)}\u00a0KB`;
  if (bytes < GB) return `${fmt1(bytes / MB)}\u00a0MB`;
  return `${fmt1(bytes / GB)}\u00a0GB`;
}

/** "1 Zutat", "3 Zutaten". */
export const fmtIngredients = (n: number) => `${fmt0(n)}\u00a0${n === 1 ? 'Zutat' : 'Zutaten'}`;

/** "1 Aktivität", "3 Aktivitäten" (the twin of `fmtIngredients`). */
export const fmtActivities = (n: number) => `${fmt0(n)}\u00a0${n === 1 ? 'Aktivität' : 'Aktivitäten'}`;

/** "9 offen · 3 erledigt", "3 erledigt", "Leer": what a shopping list holds. */
export function fmtShoppingCounts(counts: { open: number; done: number } | undefined): string {
  const parts = [
    counts?.open ? `${fmt0(counts.open)}\u00a0offen` : '',
    counts?.done ? `${fmt0(counts.done)}\u00a0erledigt` : '',
  ];
  return parts.filter(Boolean).join(' · ') || 'Leer';
}

/** What a message about entries of a shopping list names: one by its (shortened) text, several by their number. */
export const fmtShoppingEntries = (texts: readonly string[]) =>
  texts.length === 1 ? `„${shorten(texts[0]!)}“` : `${fmt0(texts.length)} Einträge`;

/** "1 Foto", "3 Fotos". */
export const fmtPhotos = (n: number) => (n === 1 ? '1 Foto' : `${fmt0(n)} Fotos`);

/** A free text as a name in a message: at most 60 characters. */
export const shorten = (text: string) => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);

/** Placeholder for a missing value in tables, stats and chart legends (the only dash the UI uses). */
export const NO_VALUE = '–';

const pct0 = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 });
/** Share as percent: 1.2 → "120 %". */
export const fmtPercent = (share: number) => pct0.format(share);

/** "Zuletzt heute", "Zuletzt gestern", "Zuletzt am Dienstag" (within a week), "Zuletzt am 3. Oktober". */
export function lastLoggedLabel(lastDate: ISODate, today: ISODate): string {
  const days = diffDays(lastDate, today);
  if (days <= 0) return 'Zuletzt heute';
  if (days === 1) return 'Zuletzt gestern';
  if (days < 7) return `Zuletzt am ${fmtWeekday(lastDate)}`;
  return `Zuletzt am ${fmtDayMonth(lastDate)}`;
}

/** Says the activities whose sport was deleted. */
export const missingSportsText = (missing: readonly string[]) =>
  missing.length ? `${missing.join(', ')} gibt es nicht mehr` : '';

/** Orders saved things by name the German way ("Äpfel" next to "Apfel", case ignored). */
export const compareByName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'de', { sensitivity: 'base' });
