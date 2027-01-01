/** What the search of an exercise proposes from the plan, and what is typed as a new one. */
import type { PlanExercise, TrainingPlan } from '@ft/shared';
import { clipFor, matches, searchWords, type CatalogEntry } from '@/lib/exerciseCatalog';
import type { Suggestion } from './ExercisePick';

export function fromPlan(
  plan: TrainingPlan | undefined,
  { without, alternative }: { without?: string; alternative?: PlanExercise['alt'] },
  query: string,
  catalog: readonly CatalogEntry[] | null | undefined,
  pick: (by: { name: string; clip: string | null; exercise?: PlanExercise }) => void,
): Suggestion[] {
  const all = new Map<string, PlanExercise>();
  for (const e of plan?.units.flatMap((u) => u.exercises) ?? []) if (e.name !== without) all.set(e.name, e);
  const fits = (name: string) => !query || matches(searchWords(name), query);
  const item = (
    key: string,
    group: string,
    name: string,
    stored: string | null,
    exercise?: PlanExercise,
  ) => ({
    key,
    group,
    label: name,
    clip: clipFor(name, stored, catalog),
    onPick: () => pick({ name, clip: stored, exercise }),
  });
  const fresh = query && ![...all.keys()].some((n) => n.toLowerCase() === query.toLowerCase());
  return [
    ...(alternative && fits(alternative.name)
      ? [item('alternative', 'Alternative', alternative.name, alternative.clip)]
      : []),
    ...[...all.values()]
      .filter((e) => fits(e.name))
      .map((e) => item(`plan:${e.id}`, 'Aus dem Plan', e.name, e.clip, e)),
    ...(fresh ? [{ ...item('new', 'Neu', query, null), label: `„${query}“ verwenden` }] : []),
  ];
}
