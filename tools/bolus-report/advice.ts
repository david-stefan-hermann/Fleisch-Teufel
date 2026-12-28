/**
 * Helper of report.py: the diary meals of a period with the advice the app gives, computed by the
 * app's own code (`buildDayMeals`, `bolusAdvice` with the rules valid on each day), so a rule never
 * exists in two versions. Reads the pulled records as JSON on stdin, writes JSON to stdout.
 *
 *   pnpm --filter @ft/api exec tsx ../../tools/bolus-report/advice.ts < records.json
 *   pnpm --filter @ft/api exec tsx ../../tools/bolus-report/advice.ts --rules   (glucose rows per version, from
 *     version 8 with the rules of the suggested row as `vorwahl`)
 *   pnpm --filter @ft/api exec tsx ../../tools/bolus-report/advice.ts --preselect < queries.json
 *     (`[{ id, rules, now, readings: [{ at, mgdl }] }]`, epoch ms, to `{ [id]: row or null }`)
 */
import {
  addDays,
  BOLUS_RULES,
  bolusAdvice,
  bolusPreselect,
  bolusRulesVersion,
  buildDayMeals,
  currentBolusRules,
  DEFAULT_MEAL_NAMES,
  type DiaryMeal,
  type FoodEntry,
  type GlucoseSample,
  type ISODate,
  type Settings,
} from '../../packages/shared/src/index.js';

interface Input {
  since: ISODate;
  until: ISODate;
  diaryMeals: DiaryMeal[];
  foodEntries: FoodEntry[];
  settings: Settings | null;
}

if (process.argv.includes('--rules')) {
  const rows = BOLUS_RULES.map((r) => [
    r.version,
    { ...r.glucose, ...(r.vorwahl && { vorwahl: r.vorwahl }) },
  ]);
  process.stdout.write(JSON.stringify(Object.fromEntries(rows)));
  process.exit(0);
}

const chunks: Buffer[] = [];
for await (const c of process.stdin) chunks.push(c as Buffer);
const stdin: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));

if (process.argv.includes('--preselect')) {
  const queries = stdin as { id: string; rules: number; now: number; readings: GlucoseSample[] }[];
  const rowOf = (q: (typeof queries)[number]) =>
    bolusPreselect(q.readings, q.now, bolusRulesVersion(q.rules)!).row;
  process.stdout.write(JSON.stringify(Object.fromEntries(queries.map((q) => [q.id, rowOf(q)]))));
  process.exit(0);
}

const input = stdin as Input;
const names = input.settings?.legacyMealNames ?? input.settings?.mealNames ?? DEFAULT_MEAL_NAMES;
const dayStartHour = input.settings?.dayStartHour ?? null;

const out = [];
for (let date = input.since; date <= input.until; date = addDays(date, 1)) {
  const meals = buildDayMeals({
    date,
    // Tombstones too: they keep the time of a meal without a record.
    entries: input.foodEntries.filter((e) => e.date === date),
    records: input.diaryMeals,
    names,
    dayStartHour,
  });
  const rules = currentBolusRules(date);
  for (const meal of meals) {
    if (meal.entries.length === 0) continue;
    const advice = bolusAdvice(
      meal.entries.map((e) => ({
        name: e.name,
        source: e.source,
        foodId: e.foodId,
        portionLabel: e.portionLabel,
        nutrients: e.nutrients,
      })),
      rules,
    );
    if (!advice && !meal.bolus) continue;
    out.push({
      id: meal.id,
      date,
      name: meal.name,
      eatenAt: meal.eatenAt,
      entries: meal.entries.length,
      rulesOfDay: rules.version,
      advice: advice && { ...advice, trigger: undefined },
      frozen: meal.bolus,
    });
  }
}
process.stdout.write(JSON.stringify(out));
