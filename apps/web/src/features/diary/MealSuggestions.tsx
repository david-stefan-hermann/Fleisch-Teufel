import { get, N, sameMealName } from '@ft/shared';
import { IconHistory } from '@/components/icons';
import type { ReactNode } from 'react';
import { notify } from '@/lib/notify';
import { SavedPicture } from '@/components/SavedPicture';
import { SuggestionRow, SuggestionTile } from '@/components/SuggestionTile';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import { prepareMealTarget, type MealRef } from '@/db/diaryMeals';
import {
  copyMealFromDay,
  logSuggestion,
  type MealSuggestion,
  type MealSuggestions as MealSuggestionsData,
  type YesterdayMeal,
} from '@/db/suggestions';
import { deleteRecord } from '@/db/write';
import { useSubmitting } from '@/hooks/useSubmitting';
import { cn } from '@/lib/utils';
import { fmt0, fmtIngredients, fmtTime } from '@/lib/format';
import { entryAmountLabel } from './MealCard';

const undo = (db: UserDb, ids: string[]) => () =>
  void Promise.all(ids.map((id) => deleteRecord(db, 'foodEntries', id)));

/** "Wie gestern": logs the whole meal of the day before (`from`) into this meal, with undo. */
export async function copyYesterdayWithToast(
  db: UserDb,
  from: YesterdayMeal,
  into: MealRef,
  mealName: string,
): Promise<void> {
  const ids = await copyMealFromDay(db, from, await prepareMealTarget(db, into));
  if (ids.length === 0) return;
  const message = sameMealName(from.name, mealName)
    ? `„${mealName}“ von gestern eingetragen`
    : `„${from.name}“ von gestern in ${mealName} eingetragen`;
  notify.undo(message, undo(db, ids));
}

/**
 * "Zuletzt" of a diary meal: what this meal usually gets (foods and groups, with the last amount)
 * without what it already has, below its entries. While the meal is `empty` "Wie gestern" (the whole
 * meal of the day before with the same name, else the nearest in time) comes first; with entries it is in the ⋯ menu. One tap logs it, with undo.
 */
export function MealSuggestions({
  target,
  mealName,
  data,
  empty,
  variant = 'card',
}: {
  /** The meal the chips log into (`dm: 'new'` for the card of a day without meals). */
  target: MealRef;
  mealName: string;
  /** This meal's part of `useDaySuggestions` (undefined while loading). */
  data: MealSuggestionsData | undefined;
  /** No entries and no waiting analysis: offer "Wie gestern", no divider above. */
  empty: boolean;
  /** `card`: inside a meal card; `bare`: below "Mahlzeit hinzufügen", headed by the meal's name. */
  variant?: 'card' | 'bare';
}) {
  const db = useDb();
  const { busy, run } = useSubmitting();
  const yesterday = empty ? (data?.yesterday ?? null) : null;
  if (!data || (data.suggestions.length === 0 && !yesterday)) return null;

  const logOne = (s: MealSuggestion) =>
    run(async () => {
      const ids = await logSuggestion(db, s, await prepareMealTarget(db, target));
      notify.undo(`„${s.name}“ in ${mealName} eingetragen`, undo(db, ids));
    });

  return (
    <div
      className={variant === 'bare' ? 'mt-2.5' : cn('px-4 pb-4', !empty && 'border-t border-border/70 pt-3')}
    >
      <SuggestionRow
        // One wording for every suggestion row: "Zuletzt", plus the meal outside its card.
        caption={variant === 'bare' ? `Zuletzt · ${mealName}` : 'Zuletzt'}
        label={`Zuletzt in ${mealName}`}
      >
        {yesterday && (
          <li className="shrink-0">
            <Chip
              title="Wie gestern"
              detail={`${yesterday.name} ${fmtTime(yesterday.eatenAt)} · ${fmt0(yesterday.kcal)} kcal`}
              icon={<IconHistory className="size-4 shrink-0" aria-hidden />}
              disabled={busy}
              onClick={() => void run(() => copyYesterdayWithToast(db, yesterday, target, mealName))}
            />
          </li>
        )}
        {data.suggestions.map((s) => {
          const kcal = s.items.reduce((sum, i) => sum + get(i.nutrients, N.kcal), 0);
          const amount =
            s.kind === 'food' && s.items[0] ? entryAmountLabel(s.items[0]) : fmtIngredients(s.items.length);
          return (
            <li key={s.key} className="shrink-0">
              <Chip
                title={s.name}
                detail={`${amount} · ${fmt0(kcal)} kcal`}
                photoId={s.photoId}
                disabled={busy}
                onClick={() => void logOne(s)}
              />
            </li>
          );
        })}
      </SuggestionRow>
    </div>
  );
}

function Chip({
  title,
  detail,
  icon,
  photoId = null,
  disabled,
  onClick,
}: {
  title: string;
  detail: string;
  icon?: ReactNode;
  /** The photo a tap would log; null: the tile has no picture. */
  photoId?: string | null;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <SuggestionTile
      title={title}
      detail={detail}
      icon={icon}
      picture={photoId ? <SavedPicture kind="meal" size="tile" photoId={photoId} alt="" /> : null}
      disabled={disabled}
      onClick={onClick}
      ariaLabel={`${title}, ${detail}, eintragen`}
    />
  );
}
