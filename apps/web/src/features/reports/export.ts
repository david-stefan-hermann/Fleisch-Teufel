/** CSV export built on the device from IndexedDB (feature #11). */
import {
  earlierWeights,
  get,
  INTENSITY_LABELS_DE,
  isCountedDay,
  N,
  toCsv,
  type CsvDialect,
  type DailyRow,
  type DayMeal,
  type EntrySource,
  type ExerciseEntry,
  type FoodEntry,
  type PeriodOptions,
  type WeightEntry,
} from '@ft/shared';

/** True when the browser can hand this file to the share sheet (iOS: "In Dateien sichern", AirDrop). */
export function canShareFiles(file = new File(['x'], 'x.csv', { type: 'text/csv' })): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Hands the file to the share sheet where possible (a download link does nothing useful in a
 * home-screen app on iOS), else downloads it. Returns false when the person closed the sheet.
 */
export async function shareOrDownloadFile(file: File): Promise<boolean> {
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Sharing failed for another reason: the download is the fallback.
    }
  }
  downloadBlob(file.name, file);
  return true;
}

/** `shareOrDownloadFile` for text (CSV, JSON backup). */
export function shareOrDownloadText(
  filename: string,
  text: string,
  type = 'text/csv;charset=utf-8',
): Promise<boolean> {
  return shareOrDownloadFile(new File([text], filename, { type: type.split(';')[0] }));
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  downloadBlob(filename, new Blob([text], { type }));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const SOURCE_LABELS: Record<EntrySource, string> = {
  bls: 'BLS',
  off: 'Open Food Facts',
  custom: 'Eigenes',
  quick: 'Schnelleingabe',
  ai: 'KI-Analyse',
};

/** Column "Quelle": where the values come from; a food the AI estimated itself has no food id. */
export function sourceLabel(e: Pick<FoodEntry, 'source' | 'foodId'>): string {
  if (e.source === 'ai' && !e.foodId) return 'KI-Schätzung';
  return SOURCE_LABELS[e.source] ?? e.source;
}

/** The meal an entry stands in, as far as the CSV needs it (`mealsOfEntries`). */
export type CsvMeal = Pick<DayMeal, 'name' | 'eatenAt'>;

const clockTime = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * One row per entry, by day, the time of its meal (the night after a day at its end) and logging
 * order. "Mahlzeit" is the meal's name, "Uhrzeit" the time of the meal, not of the entry.
 */
export function entriesCsv(
  entries: FoodEntry[],
  mealOf: (e: FoodEntry) => CsvMeal | undefined,
  dialect: CsvDialect,
): string {
  const rows = entries.map((e) => ({ e, meal: mealOf(e) }));
  rows.sort(
    (a, b) =>
      a.e.date.localeCompare(b.e.date) ||
      (a.meal?.eatenAt ?? 0) - (b.meal?.eatenAt ?? 0) ||
      a.e.loggedAt - b.e.loggedAt,
  );
  return toCsv(
    rows,
    [
      { header: 'Datum', value: ({ e }) => e.date },
      { header: 'Mahlzeit', value: ({ meal }) => meal?.name ?? '' },
      { header: 'Lebensmittel', value: ({ e }) => e.name },
      { header: 'Marke', value: ({ e }) => e.brand },
      { header: 'Quelle', value: ({ e }) => sourceLabel(e) },
      { header: 'Menge (g)', value: ({ e }) => e.grams },
      { header: 'Portion', value: ({ e }) => e.portionLabel },
      { header: 'Anzahl', value: ({ e }) => e.quantity },
      { header: 'kcal', value: ({ e }) => get(e.nutrients, N.kcal) },
      { header: 'Protein (g)', value: ({ e }) => get(e.nutrients, N.protein) },
      { header: 'Kohlenhydrate (g)', value: ({ e }) => get(e.nutrients, N.carbs) },
      { header: 'Fett (g)', value: ({ e }) => get(e.nutrients, N.fat) },
      { header: 'Ballaststoffe (g)', value: ({ e }) => e.nutrients[N.fiber] },
      { header: 'Zucker (g)', value: ({ e }) => e.nutrients[N.sugar] },
      { header: 'Ges. Fettsäuren (g)', value: ({ e }) => e.nutrients[N.satFat] },
      { header: 'Salz (g)', value: ({ e }) => e.nutrients[N.salt] },
      // New columns go to the end, so existing sheets keep their columns. The text of a quick entry.
      { header: 'Notiz', value: ({ e }) => e.note ?? '' },
      // The time of the meal.
      { header: 'Uhrzeit', value: ({ meal }) => (meal ? clockTime(meal.eatenAt) : '') },
    ],
    dialect,
  );
}

/** Daily rows as CSV; "Vollständig" are the days that count in the reports (`isCountedDay`, with their `opts`). */
export function dailyCsv(rows: DailyRow[], dialect: CsvDialect, opts: PeriodOptions = {}): string {
  return toCsv(
    rows,
    [
      { header: 'Datum', value: (r) => r.date },
      { header: 'Erfasst', value: (r) => (r.logged ? 'ja' : 'nein') },
      { header: 'Vollständig', value: (r) => (isCountedDay(r, opts) ? 'ja' : 'nein') },
      { header: 'kcal', value: (r) => (r.logged ? get(r.nutrients, N.kcal) : null) },
      { header: 'Ziel kcal', value: (r) => r.targetKcal },
      { header: 'Training kcal', value: (r) => r.exerciseKcal - r.stepsKcal },
      { header: 'Protein (g)', value: (r) => (r.logged ? get(r.nutrients, N.protein) : null) },
      { header: 'Ziel Protein (g)', value: (r) => r.targetProteinG },
      { header: 'Kohlenhydrate (g)', value: (r) => (r.logged ? get(r.nutrients, N.carbs) : null) },
      { header: 'Ziel KH (g)', value: (r) => r.targetCarbsG },
      { header: 'Fett (g)', value: (r) => (r.logged ? get(r.nutrients, N.fat) : null) },
      { header: 'Ziel Fett (g)', value: (r) => r.targetFatG },
      { header: 'Ballaststoffe (g)', value: (r) => (r.logged ? get(r.nutrients, N.fiber) : null) },
      { header: 'Zucker (g)', value: (r) => (r.logged ? get(r.nutrients, N.sugar) : null) },
      { header: 'Ges. Fettsäuren (g)', value: (r) => (r.logged ? get(r.nutrients, N.satFat) : null) },
      { header: 'Salz (g)', value: (r) => (r.logged ? get(r.nutrients, N.salt) : null) },
      { header: 'Gewicht (kg)', value: (r) => r.weightKg },
      { header: 'Schritte', value: (r) => r.steps },
      { header: 'Distanz (m)', value: (r) => r.distanceM },
      // At the end, so existing sheets keep their columns: not part of "Training kcal", as in the reports.
      { header: 'Schritte kcal', value: (r) => r.stepsKcal },
    ],
    dialect,
  );
}

export function weightsCsv(weights: WeightEntry[], dialect: CsvDialect): string {
  return toCsv(
    [...weights].sort((a, b) => a.date.localeCompare(b.date)),
    [
      { header: 'Datum', value: (w) => w.date },
      { header: 'Gewicht (kg)', value: (w) => w.kg },
      {
        header: 'Frühere Werte (kg)',
        value: (w) =>
          earlierWeights(w)
            .map(({ kg }) => (dialect === 'excel-de' ? String(kg).replace('.', ',') : String(kg)))
            .join(' / '),
      },
    ],
    dialect,
  );
}

export function exerciseCsv(
  list: ExerciseEntry[],
  dialect: CsvDialect,
  /** Names of the saved trainings by id (column "Training"). */
  trainingNames: ReadonlyMap<string, string> = new Map(),
): string {
  return toCsv(
    [...list].sort((a, b) => a.date.localeCompare(b.date) || a.loggedAt - b.loggedAt),
    [
      { header: 'Datum', value: (e) => e.date },
      { header: 'Sportart', value: (e) => e.name },
      { header: 'Minuten', value: (e) => e.minutes },
      { header: 'Intensität', value: (e) => INTENSITY_LABELS_DE[e.intensity] ?? e.intensity },
      { header: 'MET', value: (e) => e.met },
      { header: 'Gewicht (kg)', value: (e) => e.weightKg },
      { header: 'kcal', value: (e) => e.kcal },
      { header: 'Notiz', value: (e) => e.note ?? '' },
      // At the end, so existing sheets keep their columns: the saved training the entry was logged from.
      { header: 'Training', value: (e) => (e.templateId && trainingNames.get(e.templateId)) || '' },
    ],
    dialect,
  );
}
