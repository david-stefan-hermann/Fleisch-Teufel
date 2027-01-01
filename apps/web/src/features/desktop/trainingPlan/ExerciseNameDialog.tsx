/** Asks for the exercise to do instead of one, or to add for today: the search with 3D. */
import { ExercisePick } from './ExercisePick';
import { usePlanContext } from './planContext';
import { fromPlan } from './suggestions';

export function ExerciseNameDialog({
  title,
  onPick,
  onClose,
}: {
  title: string;
  confirmLabel: string;
  onPick: (picked: { name: string; clip: string | null }) => Promise<void> | void;
  onClose: () => void;
}) {
  const plan = usePlanContext()?.plan;
  // The exercise that is replaced, by the title the sheet gives.
  const replaced = plan?.units.flatMap((u) => u.exercises).find((e) => title === `„${e.name}“ ersetzen`);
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
          { without: replaced?.name, alternative: replaced?.alt },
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
