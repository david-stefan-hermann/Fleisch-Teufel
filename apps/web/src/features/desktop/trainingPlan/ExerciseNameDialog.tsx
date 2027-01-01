/** Asks for the exercise to do instead of one, or to add for today: the search with 3D. */
import type { PlanExercise } from '@ft/shared';
import { ExercisePick } from './ExercisePick';
import { usePlanContext } from './planContext';
import { fromPlan } from './suggestions';

export function ExerciseNameDialog({
  title,
  replaces,
  onPick,
  onClose,
}: {
  title: string;
  /** The exercise of the plan that is replaced: its alternative comes first, itself not at all. */
  replaces?: PlanExercise;
  onPick: (picked: { name: string; clip: string | null }) => Promise<void> | void;
  onClose: () => void;
}) {
  const plan = usePlanContext()?.plan;
  const take = (picked: { name: string; clip: string | null }) => {
    void onPick(picked);
    onClose();
  };
  return (
    <ExercisePick
      title={title}
      suggestions={(query, catalog) =>
        fromPlan(
          plan,
          { without: replaces?.name, alternative: replaces?.alt },
          query,
          catalog,
          ({ name, clip }) => take({ name, clip }),
        )
      }
      onCatalog={(e) => take({ name: e.name, clip: e.id })}
      onClose={onClose}
    />
  );
}
