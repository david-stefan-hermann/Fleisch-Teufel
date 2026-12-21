import { sumNutrients, targetsForDate } from '@ft/shared';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { IconAdd } from '@/components/icons';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { foodClipboard } from '@/db/clipboard';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import {
  useClipboard,
  useDayMeals,
  useDaySuggestions,
  useGoals,
  useMealChoice,
  useToday,
} from '@/hooks/data';
import { fmtRelativeDay } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { useRememberLogStart } from '@/lib/logFlow';
import { DiaryRows, PasteButton } from './MealCard';
import { SortableDndContext } from './DiarySortable';
import { DiaryMealMenu } from './DiaryMealMenu';
import { MealNameMenu } from './MealNameMenu';
import { MealSuggestions } from './MealSuggestions';
import { warmUpCamera } from '@/components/cameraWarmup';
import { BolusSyringeButton } from './bolus/BolusPanel';
import { BolusBlock } from './bolus/BolusRow';
import { useBolusAdvice } from './bolus/useBolusAdvice';

/**
 * One diary meal (Frühstück, Mittagessen, ...) of a day, opened from its card header: the nutrient
 * overview of the meal against the day's targets, then its entries (swipe to delete, tap to edit) and
 * "Zuletzt". The name in the title opens the name picker (`MealNameMenu`). Header like the diary card: the paste icon (when something is copied) logs the
 * clipboard into this meal, ⋯ (`DiaryMealMenu`) copies, saves, logs yesterday's or deletes it, "+" opens the camera
 * page (`/photo`).
 * A meal whose last entry goes while the page is open stays here, empty: undo brings it back.
 */
export function DiaryMealPage() {
  const { date, meal: slot, dm } = useSearch({ from: '/authed/diary-meal' });
  const meals = useDayMeals(date);
  const choice = useMealChoice(date, slot, dm);
  const [kept, setKept] = useState<DiaryDayMeal | null>(null);
  const found = choice && meals?.find((m) => m.id === choice.current.id);
  if (found && found !== kept) setKept(found);

  // Read from the device: nothing while it reads.
  if (!meals || !choice) return null;
  const emptied = kept && kept.date === date && (!dm || kept.id === dm);
  const meal = found ?? (emptied ? { ...kept, entries: [], pending: [] } : null);
  if (!meal) return <NotFoundPage title="Mahlzeit" what="Mahlzeit nicht gefunden" />;
  return <MealPageContent meal={meal} />;
}

function MealPageContent({ meal }: { meal: DiaryDayMeal }) {
  const { id, date, name, slot, entries } = meal;
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const today = useToday();
  const goals = useGoals();
  const clipboard = foodClipboard(useClipboard());
  const suggestions = useDaySuggestions(date);
  const rememberStart = useRememberLogStart();
  /** Not the diary: logging from here ends on the diary as a new page (no way back into the forms). */
  const startLogging = () => {
    warmUpCamera();
    rememberStart(date);
  };
  const totals = sumNutrients(entries.map((e) => e.nutrients));
  const target = { date, meal: slot, dm: id };
  const bolus = useBolusAdvice(meal);
  /** The meal is gone: never stay on its page. */
  const leave = () =>
    goBackOr(router.history, 1, () => void navigate({ to: '/', search: { date }, replace: true }));

  return (
    <Page
      title={
        // The name opens the name picker (a tap: also the keyboard's and screen readers' way); the day grey
        // behind it. Emptied or of waiting analyses only, the meal has no record to rename: the plain name.
        <span className="flex min-w-0 items-center gap-2">
          {entries.length > 0 ? (
            <MealNameMenu meal={meal} />
          ) : (
            <span className="min-w-0 truncate">{name}</span>
          )}
          <span className="shrink-0 text-sm font-normal text-muted-foreground">
            {fmtRelativeDay(date, today)}
          </span>
        </span>
      }
      docTitle={`${name}, ${fmtRelativeDay(date, today)}`}
      back="/"
      withTabBar={false}
      actions={
        <>
          {clipboard && (
            <PasteButton db={db} clipboard={clipboard} target={target} mealName={name} iconClassName="" />
          )}
          {bolus && entries.length > 0 && (
            <BolusSyringeButton state={bolus} mealId={id} mealName={name} iconClassName="" />
          )}
          <DiaryMealMenu
            target={target}
            mealName={name}
            entries={entries}
            yesterday={suggestions?.get(id)?.yesterday ?? null}
            iconClassName=""
            onDeleted={leave}
          />
          <Button variant="ghost" size="icon" asChild>
            <Link
              to="/photo"
              preload="intent"
              onClick={startLogging}
              search={target}
              aria-label={`Essen zu ${name} eintragen`}
            >
              <IconAdd className="text-primary" aria-hidden />
            </Link>
          </Button>
        </>
      }
    >
      {!goals ? null : (
        <>
          <Section>
            <SectionBody>
              <NutrientBreakdown title="Summe" nutrients={totals} targets={targetsForDate(goals, date)} />
            </SectionBody>
          </Section>
          <Section title="Einträge">
            {entries.length === 0 ? (
              <EmptyState compact title="Noch nichts eingetragen">
                <Button variant="outline" className="justify-self-start" asChild>
                  <Link to="/photo" preload="intent" onClick={startLogging} search={target}>
                    <IconAdd aria-hidden /> Essen eintragen
                  </Link>
                </Button>
              </EmptyState>
            ) : (
              <SortableDndContext>
                <DiaryRows entries={entries} date={date} meal={slot} mealId={id} />
              </SortableDndContext>
            )}
            {bolus && entries.length > 0 && <BolusBlock meal={meal} state={bolus} />}
            <MealSuggestions
              target={target}
              mealName={name}
              data={suggestions?.get(id)}
              empty={entries.length === 0}
            />
          </Section>
        </>
      )}
    </Page>
  );
}
