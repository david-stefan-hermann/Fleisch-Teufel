import { sumNutrients, type Meal, type ResolvedTargets } from '@ft/shared';
import type { ReactNode } from 'react';
import { useDb } from '@/app/session';
import { DraftPhoto } from '@/components/DraftPhoto';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Section, SectionBody } from '@/components/Page';
import { DashedAddButton } from '@/components/tappable';
import type { DraftPhoto as PickedPhoto } from '@/db/draftPhotos';
import type { DraftStore, EditorDraftBase } from '@/db/editorDraft';
import type { MealDraft } from '@/db/mealDraft';
import { portioned, unportioned, type KeyedItem } from '@/db/mealLogDraft';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { MealItemCard } from './IngredientCard';

/**
 * What both modes of the meal editor show and change, "Meal bearbeiten" (`MealEditor`) and "Eintragen"
 * (`MealLogEditor`): the photo, the ingredients with their amounts, "Zutat hinzufügen", and in one card the total
 * amount (`amount`) with the sum. The page owns the draft, its head and its footer.
 *
 * `factor`: the portion eaten while logging. The cards show and take the amounts eaten (what gets logged), the
 * draft keeps those of the whole meal.
 */
export function MealParts<D extends EditorDraftBase>({
  meal,
  name,
  draft,
  drafts,
  slot,
  photo,
  onPhoto,
  targets,
  factor = 1,
  onTurn,
  onItems,
  onRemove,
  onAdd,
  amount,
}: {
  meal: Meal;
  name: string;
  draft: MealDraft;
  /** Where the draft lies: a picked photo waits beside it. */
  drafts: DraftStore<D>;
  slot: string;
  photo: PickedPhoto | null;
  onPhoto: (photo: MealDraft['photo']) => void;
  targets: ResolvedTargets;
  factor?: number;
  /** An amount wheel turns: shown, not stored yet. */
  onTurn: (change: (items: KeyedItem[]) => KeyedItem[]) => void;
  onItems: (items: KeyedItem[]) => void;
  onRemove: (index: number, name: string) => void;
  onAdd: () => void;
  amount: ReactNode;
}) {
  const db = useDb();
  // Each ingredient's head copies it (at the amount shown) and pins its food.
  const swipe = useRowSwipe(usePinIndex());
  const items: KeyedItem[] = draft.items;
  const shown = items.map((it) => portioned(it, factor));
  return (
    <>
      <DraftPhoto
        name={name}
        draftKey={drafts.key(slot)}
        savedPhotoId={meal.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => drafts.setPhoto(db, slot, p)}
        onChange={onPhoto}
      />
      {shown.map((item, i) => {
        const put = (next: KeyedItem) => (list: KeyedItem[]) =>
          list.map((it, j) => (j === i ? { ...unportioned(next, factor), key: item.key } : it));
        return (
          <MealItemCard
            key={item.key ?? i}
            item={item}
            targets={targets}
            onChange={(next) => onTurn(put(next))}
            onCommit={(next) => onItems(put(next)(items))}
            onRemove={() => onRemove(i, item.name)}
            swipe={swipe.item(item)}
          />
        );
      })}
      <DashedAddButton className="mb-4" onClick={onAdd}>
        Zutat hinzufügen
      </DashedAddButton>
      {/* The sums of the ingredients go with the last one (as the training editor's "Verbrauch"). */}
      {shown.length > 0 && (
        <Section>
          <SectionBody>
            {amount}
            <NutrientBreakdown
              title="Summe"
              nutrients={sumNutrients(shown.map((i) => i.nutrients))}
              targets={targets}
            />
          </SectionBody>
        </Section>
      )}
    </>
  );
}
