import { notify } from '@/lib/notify';
import { notifyNewSaved } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { HeadMenu, type HeadMenuGroup } from '@/components/HeadMenu';
import { IconClipboardClear, IconShare } from '@/components/icons';
import {
  clearClipboard,
  clipboardKcal,
  CLIPBOARD_KEY,
  foodClipboard,
  trainingClipboard,
  trainingPaste,
  type AnyClipboard,
  type TrainingClipboard,
} from '@/db/clipboard';
import { describe } from '@/features/exercise/training';
import type { UserDb } from '@/db/dexie';
import { MAX_TRAINING_ITEMS, saveMealFromItems, saveTraining } from '@/db/entries';
import { deleteRecord } from '@/db/write';
import { fmt0, fmtActivities, fmtIngredients } from '@/lib/format';
import { entryAmountLabel } from './MealCard';

/**
 * The one ⋯ of the diary's page head (plan 2026-12-koepfe-ein-menue, H1), beside the sync cloud: always
 * shown (H1-a), with "Tag teilen" (disabled until the day is read), and while something is copied the
 * clipboard as a group under it: "Kopiert", the name and its detail, "Als Meal speichern" for a copied group
 * (a scanned meal) or diary meal, "Als Training speichern" for a copied package or several trainings, and the
 * red "Zwischenablage leeren" (with undo) last.
 */
export function DiaryHeadMenu({
  clipboard,
  canShare,
  onShare,
}: {
  clipboard: AnyClipboard | null;
  /** The day is read: sharing can draw it. */
  canShare: boolean;
  /** Opens the dialog "Tag teilen" of the page. */
  onShare: () => void;
}) {
  const db = useDb();
  return (
    <HeadMenu
      label="Aktionen für den Tag"
      size="page"
      group={clipboard && clipboardGroup(db, clipboard)}
      items={[{ kind: 'view', label: 'Tag teilen', icon: IconShare, disabled: !canShare, onSelect: onShare }]}
    />
  );
}

/**
 * The detail of copied trainings: kcal, then "N Trainings" when they are several rows of the card (packages
 * and single ones), else "N Aktivitäten" of one package or what the single training was.
 */
export function trainingClipboardDetail(clip: TrainingClipboard): string {
  const kcal = clip.parts.reduce((s, p) => s + p.kcal, 0);
  const n = clip.parts.length;
  const rows = new Set(clip.parts.map((p, i) => p.group ?? `single:${i}`)).size;
  return [
    `${fmt0(kcal)} kcal`,
    rows > 1
      ? `${fmt0(rows)} Trainings`
      : n === 1
        ? describe(null, clip.parts[0]!.minutes, clip.parts[0]!.intensity, null)
        : fmtActivities(n),
  ].join(' · ');
}

/** The line under the copied name: kcal and how many entries, ingredients, activities or the amount. */
function clipboardDetail(clip: AnyClipboard): string {
  if (clip.kind === 'training') return trainingClipboardDetail(clip);
  const first = clip.items[0];
  const rows = clip.parts?.length ?? 0;
  return [
    `${fmt0(clipboardKcal(clip))} kcal`,
    clip.kind === 'meal'
      ? `${fmt0(rows)} ${rows === 1 ? 'Eintrag' : 'Einträge'}`
      : clip.kind === 'group'
        ? fmtIngredients(clip.items.length)
        : first
          ? entryAmountLabel(first)
          : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * What was copied, as a group of a menu: name and detail, saving it, and emptying the clipboard with undo. In the diary's ⋯ on
 * the phone and above the table of the desktop's.
 */
export function clipboardGroup(db: UserDb, clipboard: AnyClipboard): HeadMenuGroup {
  const food = foodClipboard(clipboard);
  const training = trainingClipboard(clipboard);
  return {
    overline: 'Kopiert',
    title: clipboard.name,
    subtitle: clipboardDetail(clipboard),
    items: [
      food &&
        food.kind !== 'entry' && {
          kind: 'save',
          save: {
            thing: 'Meal',
            defaultName: food.name,
            onSaveNew: async (name) => {
              const id = await saveMealFromItems(db, name, food.items, food.photoIds?.[0] ?? null);
              notifyNewSaved(db, name, () => deleteRecord(db, 'meals', id));
            },
          },
        },
      // Copied trainings that are more than one free entry (a package, several rows), as copied food.
      training &&
        !(training.parts.length === 1 && !training.parts[0]!.group) && {
          kind: 'save',
          save: {
            thing: 'Training',
            defaultName: training.name,
            maxLength: 80,
            disabled: training.parts.length > MAX_TRAINING_ITEMS,
            onSaveNew: async (name) => {
              const paste = await trainingPaste(db, training);
              const id = await saveTraining(db, { name, items: paste.items, photoId: paste.photoId });
              notifyNewSaved(db, name, () => deleteRecord(db, 'exerciseTemplates', id));
            },
          },
        },
      {
        kind: 'destructive',
        label: 'Zwischenablage leeren',
        icon: IconClipboardClear,
        onSelect: async () => {
          await clearClipboard(db);
          notify.undo(
            'Zwischenablage geleert',
            () => void db.kv.put({ key: CLIPBOARD_KEY, value: clipboard }),
          );
        },
      },
    ],
  };
}
