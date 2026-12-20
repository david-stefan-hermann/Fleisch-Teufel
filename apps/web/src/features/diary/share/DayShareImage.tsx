import {
  get,
  groupDiaryEntries,
  groupTrainingEntries,
  isStepsEntry,
  stepsEntryOf,
  N,
  sumNutrients,
  type DayMeal,
  type DaySummary,
  type ExerciseEntry,
  type ISODate,
} from '@ft/shared';
import { MealPhoto } from '@/components/MealPhoto';
import { AppLogo } from '@/components/AppLogo';
import { Section, SectionBody } from '@/components/Page';
import { rowClass } from '@/components/tappable';
import { fmt0, fmtDayLongYear, fmtIngredients } from '@/lib/format';
import { CalorieOverview } from '../CalorieCard';
import { trainingTitle } from '@/features/exercise/training';
import { StepsRowBody } from '@/features/steps/StepsRow';
import { ExerciseRowBody, TrainingGroupRowBody, trainingGroupTitle } from '../ExerciseCard';
import { EntryRowBody, GroupRowBody, MealStamp } from '../MealCard';

export interface ShareParts {
  food: boolean;
  training: boolean;
  note: boolean;
}

export interface DayShareData {
  date: ISODate;
  summary: DaySummary;
  exerciseCredited: boolean;
  stepsCredited?: boolean;
  /** The meals of the day as the diary shows them (names, times, entries). */
  meals: DayMeal[];
  exercises: ExerciseEntry[];
  note: string;
  /** Name and photo of the saved meals the groups come from. */
  savedMeals: Map<string, { name: string; photoId: string | null }>;
  /** Names of the saved trainings the trainings were logged from. */
  savedTrainings: Map<string, string>;
  /** Image sources (data URLs) by photo id; a missing one shows the placeholder. */
  photos: Map<string, string>;
  parts: ShareParts;
}

/** A diary row as the diary draws it (the image has no pointer, so its hover never shows). */
const ROW = rowClass;

/**
 * The shared day as one long picture, like a screenshot of the diary without what only matters in
 * the app: the date instead of header and calendar, the calorie overview (closed, no button), the
 * meals with entries (their times above them, groups closed), trainings and the note when chosen, a
 * small footer. Only props,
 * no router, no live queries: it is rendered into its own root and rasterized (`renderDayImage`).
 */
export function DayShareImage({ data }: { data: DayShareData }) {
  const { date, summary, meals, exercises, note, parts } = data;
  const trainingKcal = exercises.reduce((s, e) => s + e.kcal, 0);
  const steps = stepsEntryOf(exercises, date);
  const trainings = exercises.filter((e) => !isStepsEntry(e));
  return (
    <div className="w-97.5 bg-background p-4 text-foreground">
      <h1 className="mt-1 mb-3.5 text-title font-semibold tracking-tight">{fmtDayLongYear(date)}</h1>
      {parts.food && (
        <>
          <Section>
            <SectionBody className="block">
              <CalorieOverview summary={summary} exerciseCredited={data.exerciseCredited} />
            </SectionBody>
          </Section>
          {meals
            .filter((m) => m.entries.length > 0)
            .map((m) => (
              <div key={m.id} className="mb-4.5">
                <MealStamp meal={m} />
                <MealSection meal={m} data={data} />
              </div>
            ))}
        </>
      )}
      {parts.training && exercises.length > 0 && (
        <Section title="Training" meta={trainingKcal > 0 && `${fmt0(trainingKcal)} kcal`}>
          <ul className="divide-y divide-border/70">
            {steps && (
              <li className={ROW}>
                <StepsRowBody entry={steps} credited={data.stepsCredited !== false} />
              </li>
            )}
            {groupTrainingEntries(trainings).map((row) =>
              row.kind === 'entry' ? (
                <li key={row.entry.id} className={ROW}>
                  <ExerciseRowBody entry={row.entry} {...trainingTitle(row.entry, data.savedTrainings)} />
                </li>
              ) : (
                <li key={row.groupId} className={ROW}>
                  <TrainingGroupRowBody
                    title={trainingGroupTitle(row.templateId, row.entries, data.savedTrainings)}
                    entries={row.entries}
                  />
                </li>
              ),
            )}
          </ul>
        </Section>
      )}
      {parts.note && note.trim() && (
        <Section title="Notiz">
          <SectionBody>
            <p className="text-base whitespace-pre-wrap">{note.trim()}</p>
          </SectionBody>
        </Section>
      )}
      <div className="flex items-center justify-center gap-1.5 pb-0.5 text-xs text-muted-foreground">
        <AppLogo size={20} />
        Fleisch-Teufel
      </div>
    </div>
  );
}

function MealSection({ meal, data }: { meal: DayMeal; data: DayShareData }) {
  const kcal = get(sumNutrients(meal.entries.map((e) => e.nutrients)), N.kcal);
  return (
    <Section
      className="mb-0"
      titleClassName="min-w-0"
      // No marquee in a picture: a long name is cut off.
      title={<span className="block truncate">{meal.name}</span>}
      meta={kcal > 0 && `${fmt0(kcal)} kcal`}
    >
      <ul className="divide-y divide-border/70">
        {groupDiaryEntries(meal.entries).map((row) => {
          if (row.kind === 'entry') {
            return (
              <li key={row.entry.id} className={ROW}>
                <EntryRowBody entry={row.entry} />
              </li>
            );
          }
          const saved = row.mealId ? data.savedMeals.get(row.mealId) : undefined;
          const photoId = row.entries[0]?.photoId || saved?.photoId || null;
          const src = photoId ? data.photos.get(photoId) : undefined;
          return (
            <li key={row.groupId} className={ROW}>
              <GroupRowBody
                photo={
                  photoId &&
                  (src ? (
                    <img src={src} alt="" className="size-12 shrink-0 rounded-md object-cover" />
                  ) : (
                    // No data URL: the placeholder of `MealPhoto` (it has nothing to load).
                    <MealPhoto alt="" className="size-12 shrink-0 rounded-md" />
                  ))
                }
                fromPhoto={row.entries.some((e) => e.source === 'ai')}
                name={<span className="truncate">{row.groupName || saved?.name || 'Meal'}</span>}
                detail={
                  <div className="text-xs text-muted-foreground">{fmtIngredients(row.entries.length)}</div>
                }
                nutrients={row.nutrients}
              />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
