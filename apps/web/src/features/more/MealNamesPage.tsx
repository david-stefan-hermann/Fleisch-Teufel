import { MAX_CUSTOM_MEAL_NAMES } from '@ft/shared';
import { useDb } from '@/app/session';
import { EditableNamesPage } from '@/components/EditableNameList';
import {
  addOwnMealName,
  isDefaultMealNames,
  ownMealNames,
  removeOwnMealName,
  renameOwnMealName,
  renameStandardMealNameWithUndo,
  resetStandardMealNames,
  restoreOwnMealName,
  undoRenameOwnMealName,
  undoRenameStandardMealName,
  undoResetStandardMealNames,
} from '@/db/diaryMeals';
import { useSettings } from '@/hooks/data';
import { errorMessage } from '@/lib/api';
import { notify } from '@/lib/notify';

const FULL = `Höchstens ${MAX_CUSTOM_MEAL_NAMES} eigene Namen`;

/** "Standard-Namen wiederherstellen" with undo; the names it replaces are read in its transaction. */
async function resetNames(db: Parameters<typeof resetStandardMealNames>[0]) {
  try {
    const before = await resetStandardMealNames(db);
    if (!before) return;
    notify.undo('Standard-Namen wiederhergestellt', () => {
      undoResetStandardMealNames(db, before).catch((e: unknown) => notify.error(errorMessage(e)));
    });
  } catch (e) {
    notify.error(errorMessage(e));
  }
}

/**
 * Mehr → Mahlzeiten-Namen: the same page as Mehr → Posen (`EditableNamesPage`), one list. The four
 * standard names for meals to come come first and are renamed (never deleted); the own names for the
 * name picker follow, added, renamed and deleted at once. Renaming and deleting have an undo, like on
 * Mehr → Posen; an undo leaves a name alone that changed again since. Meals keep the name they carry
 * either way.
 */
export function MealNamesPage() {
  const db = useDb();
  const settings = useSettings();
  if (!settings) return null;
  const standard = settings.mealNames;
  const own = ownMealNames(settings);
  return (
    <EditableNamesPage
      title="Mahlzeiten-Namen"
      noun="Name"
      addTitle="Neuer Name"
      names={[...standard, ...own]}
      fixed={standard.length}
      maxLength={40}
      full={own.length >= MAX_CUSTOM_MEAL_NAMES}
      empty="Keine Namen"
      onRename={async (index, name) => {
        if (index < standard.length) {
          const rename = await renameStandardMealNameWithUndo(db, index, name);
          return rename && (async () => void (await undoRenameStandardMealName(db, rename)));
        }
        const from = own[index - standard.length]!;
        const result = await renameOwnMealName(db, from, name);
        if (result === 'known') return `„${name}“ gibt es schon`;
        if (result === 'missing') return null;
        return async () => void (await undoRenameOwnMealName(db, { from, to: name.trim() }));
      }}
      onRemove={async (name) => {
        // Meals keep the name, so it goes at once and "Rückgängig" puts it back at its place.
        const index = await removeOwnMealName(db, name);
        if (index < 0) return null;
        return async () => ((await restoreOwnMealName(db, name, index)) === 'full' ? FULL : null);
      }}
      onAdd={async (name) => {
        const result = await addOwnMealName(db, name);
        if (result === 'full') return FULL;
        if (result === 'known') return `„${name}“ gibt es schon`;
        return null;
      }}
      reset={
        isDefaultMealNames(standard)
          ? undefined
          : { label: 'Standard-Namen wiederherstellen', onReset: () => void resetNames(db) }
      }
    />
  );
}
