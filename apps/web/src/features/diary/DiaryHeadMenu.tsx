import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import { IconClipboardClear, IconShare } from '@/components/icons';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import {
  clearClipboard,
  clipboardKcal,
  CLIPBOARD_KEY,
  foodClipboard,
  type AnyClipboard,
  type TrainingClipboard,
} from '@/db/clipboard';
import { describe } from '@/features/exercise/training';
import { saveMealFromItems } from '@/db/entries';
import { fmt0, fmtIngredients } from '@/lib/format';
import { entryAmountLabel } from './MealCard';

/**
 * The one ⋯ of the diary's page head (plan 2026-12-koepfe-ein-menue, H1), beside the sync cloud: always
 * shown (H1-a), with "Tag teilen" (disabled until the day is read), and while something is copied the
 * clipboard as a group on top: "Kopiert", the name and its detail, "Als Meal speichern" for a copied group
 * (a scanned meal) or diary meal, and "Zwischenablage leeren" (with undo).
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
  const food = clipboard && foodClipboard(clipboard);
  return (
    <HeadMenu
      label="Aktionen für den Tag"
      size="page"
      group={
        clipboard && {
          overline: 'Kopiert',
          title: clipboard.name,
          subtitle: clipboardDetail(clipboard),
          items: [
            food &&
              food.kind !== 'entry' && {
                kind: 'save',
                label: 'Als Meal speichern',
                dialog: (state) => (
                  <SaveMealDialog
                    {...state}
                    count={food.items.length}
                    defaultName={food.name}
                    onConfirm={async (name) => {
                      await saveMealFromItems(db, name, food.items, food.photoIds[0] ?? null);
                      notify.success(`„${name}“ gespeichert`);
                    }}
                  />
                ),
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
        }
      }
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
        : `${fmt0(n)} Aktivitäten`,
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
