import {
  get,
  groupDiaryEntries,
  groupTrainingEntries,
  isStepsEntry,
  stepsEntryOf,
  N,
  photoIdsOf,
  sumNutrients,
  type DayMeal,
  type DaySummary,
  type ExerciseEntry,
  type ISODate,
} from '@ft/shared';
import { AppLogo } from '@/components/AppLogo';
import { GroupRowBody } from '@/components/GroupRow';
import { Section, SectionBody } from '@/components/Page';
import { SavedPicture } from '@/components/SavedPicture';
import { rowClass } from '@/components/tappable';
import { fmt0, fmtDayLongYear, fmtIngredients } from '@/lib/format';
import { CalorieOverview } from '../CalorieCard';
import { trainingTitle } from '@/features/exercise/training';
import { StepsRowBody } from '@/features/steps/StepsRow';
import { activitiesLabel, ExerciseRowBody, TrainingGroupKcal, trainingGroupTitle } from '../ExerciseCard';
import { EntryRowBody, MealGroupIcon, MealStamp, NutrientSummary } from '../MealCard';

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
  /** Name and photo of the saved meals the groups come from (`deleted`: no picture without an own photo). */
  savedMeals: Map<string, { name: string; photoId: string | null; deleted?: boolean }>;
  /** Names of the saved trainings the trainings were logged from. */
  savedTrainings: Map<string, string>;
  /** Photo ids of the saved trainings that still exist (null: the placeholder), for their pictures. */
  trainingPictures?: Map<string, string | null>;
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
                  <ExerciseRowBody
                    entry={row.entry}
                    {...trainingTitle(row.entry, data.savedTrainings)}
                    leading={<TrainingPicture templateId={row.entry.templateId} data={data} />}
                  />
                </li>
              ) : (
                <li key={row.groupId} className={ROW}>
                  <GroupRowBody
                    leading={<TrainingPicture templateId={row.templateId} data={data} />}
                    title={
                      <span className="truncate">
                        {trainingGroupTitle(row.templateId, row.entries, data.savedTrainings)}
                      </span>
                    }
                    parts={
                      <div className="text-xs text-muted-foreground">{activitiesLabel(row.entries)}</div>
                    }
                    value={<TrainingGroupKcal entries={row.entries} />}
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
          return (
            <li key={row.groupId} className={ROW}>
              <GroupRowBody
                // As in the diary: the photo, or the placeholder of a saved meal that still exists.
                leading={
                  (photoId || (saved && !saved.deleted)) && (
                    <SavedPicture
                      kind="meal"
                      photoId={null}
                      src={(photoId && data.photos.get(photoId)) || null}
                      alt=""
                      count={row.entries[0] ? photoIdsOf(row.entries[0]).length : 0}
                    />
                  )
                }
                titleIcon={<MealGroupIcon fromPhoto={row.entries.some((e) => e.source === 'ai')} />}
                title={<span className="truncate">{row.groupName || saved?.name || 'Meal'}</span>}
                parts={
                  <div className="text-xs text-muted-foreground">{fmtIngredients(row.entries.length)}</div>
                }
                value={<NutrientSummary nutrients={row.nutrients} />}
              />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/**
 * The picture of the saved training a row was logged from, as the diary shows it (photo or dumbbell),
 * while that training exists; nothing for a training without one.
 */
function TrainingPicture({
  templateId,
  data,
}: {
  templateId: string | null | undefined;
  data: DayShareData;
}) {
  if (!templateId || !data.trainingPictures?.has(templateId)) return null;
  const photoId = data.trainingPictures.get(templateId) ?? null;
  return (
    <SavedPicture kind="training" photoId={null} src={(photoId && data.photos.get(photoId)) || null} alt="" />
  );
}
