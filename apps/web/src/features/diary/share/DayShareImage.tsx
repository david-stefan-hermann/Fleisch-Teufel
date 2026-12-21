import {
  get,
  groupDiaryEntries,
  groupTrainingEntries,
  isStepsEntry,
  stepsEntryOf,
  N,
  groupPicture,
  sumNutrients,
  type DayMeal,
  type DaySummary,
  type ExerciseEntry,
  type GroupPhotoFields,
  type ISODate,
} from '@ft/shared';
import { AppLogo } from '@/components/AppLogo';
import { GroupRowBody } from '@/components/GroupRow';
import { Section, SectionBody } from '@/components/Page';
import { SavedPicture } from '@/components/SavedPicture';
import { diaryRowClass } from '@/components/tappable';
import { fmt0, fmtDayLongYear, fmtIngredients } from '@/lib/format';
import { CalorieOverview } from '../CalorieCard';
import { trainingTitle } from '@/features/exercise/training';
import { MarqueeText } from '@/components/MarqueeText';
import { StepsRowBody } from '@/features/steps/StepsRow';
import { activitiesLabel, ExerciseRowBody, TrainingGroupKcal, trainingGroupTitle } from '../ExerciseCard';
import { EntryRowBody, MealGroupIcon, MealStamp, NutrientSummary } from '../MealCard';

export interface ShareParts {
  food: boolean;
  training: boolean;
  note: boolean;
}

/** What the image needs of a saved meal or training. */
export interface SharedSaved {
  name: string;
  photoId: string | null;
  deleted?: boolean;
}

export interface DayShareData {
  date: ISODate;
  summary: DaySummary;
  exerciseCredited: boolean;
  /** The meals of the day as the diary shows them (names, times, entries). */
  meals: DayMeal[];
  exercises: ExerciseEntry[];
  note: string;
  /** Name and photo of the saved meals the groups come from (`deleted`: no placeholder without a photo). */
  savedMeals: Map<string, SharedSaved>;
  /** The same of the saved trainings the packages come from. */
  savedTrainings: Map<string, SharedSaved>;
  /** Image sources (data URLs) by photo id; a missing one shows the placeholder. */
  photos: Map<string, string>;
  parts: ShareParts;
}

/** A diary row as the diary draws it (the image has no pointer, so its hover never shows). */
const ROW = diaryRowClass;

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
  const trainingNames = new Map([...data.savedTrainings].map(([id, t]) => [id, t.name]));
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
                <StepsRowBody entry={steps} />
              </li>
            )}
            {groupTrainingEntries(trainings).map((row) =>
              row.kind === 'entry' ? (
                <li key={row.entry.id} className={ROW}>
                  <ExerciseRowBody entry={row.entry} still {...trainingTitle(row.entry, trainingNames)} />
                </li>
              ) : (
                <li key={row.groupId} className={ROW}>
                  <GroupRowBody
                    leading={groupLeading(
                      'training',
                      row.entries[0],
                      row.templateId ? data.savedTrainings.get(row.templateId) : undefined,
                      data.photos,
                    )}
                    title={trainingGroupTitle(row.templateId, row.entries, trainingNames)}
                    still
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
      // No running name in a picture: a long name is cut off (as the row names, `RowTitle still`).
      title={<MarqueeText text={meal.name} still />}
      meta={kcal > 0 && `${fmt0(kcal)} kcal`}
    >
      <ul className="divide-y divide-border/70">
        {groupDiaryEntries(meal.entries).map((row) => {
          if (row.kind === 'entry') {
            return (
              <li key={row.entry.id} className={ROW}>
                <EntryRowBody entry={row.entry} still />
              </li>
            );
          }
          const saved = row.mealId ? data.savedMeals.get(row.mealId) : undefined;
          return (
            <li key={row.groupId} className={ROW}>
              <GroupRowBody
                leading={groupLeading('meal', row.entries[0], saved, data.photos)}
                titleIcon={<MealGroupIcon fromPhoto={row.entries.some((e) => e.source === 'ai')} />}
                title={row.groupName || saved?.name || 'Meal'}
                still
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
 * The picture of a meal group or training package as the diary shows it (`groupPicture`): the photo, or the
 * placeholder of a saved meal or training that still exists; else null (no component: `GroupRowBody` shows
 * its sign before the title only without a `leading`).
 */
function groupLeading(
  kind: 'meal' | 'training',
  first: GroupPhotoFields | undefined,
  saved: SharedSaved | undefined,
  photos: ReadonlyMap<string, string>,
) {
  const { ids } = groupPicture(first, saved);
  if (!ids[0] && (!saved || saved.deleted)) return null;
  return (
    <SavedPicture
      kind={kind}
      photoId={null}
      src={(ids[0] && photos.get(ids[0])) || null}
      alt=""
      count={ids.length}
    />
  );
}
