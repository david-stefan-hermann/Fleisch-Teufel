import { DraftPhoto } from '@/components/DraftPhoto';
import {
  uuidv7,
  mealPer100,
  mealRawGrams,
  N,
  get,
  sumNutrients,
  targetsForDate,
  type Meal,
  type MealItem,
} from '@ft/shared';
import { useBlocker, useNavigate, useRouter, type ShouldBlockFn } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { DashedAddButton } from '@/components/tappable';
import { useCallback, useRef, useState, useEffect } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { CardActions } from '@/components/CardActions';
import { NameDialog } from '@/components/NameDialog';
import { PinToggleButton } from '@/components/PinToggleButton';
import { NumberField } from '@/components/NumberField';
import { Footnote } from '@/components/Footnote';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section, SectionBody } from '@/components/Page';
import { ConflictBanner } from '@/components/ConflictBanner';
import { TotalAmount } from '@/components/TotalAmount';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/Field';
import {
  clearMealDraft,
  draftFromMeal,
  isMealDraftStale,
  patchMealDraft,
  isDirty,
  readMealDraft,
  readMealDraftPhoto,
  saveMealDraft,
  setMealDraftPhoto,
  writeMealDraft,
  type MealDraft,
  type MealDraftPhoto,
} from '@/db/mealDraft';
import { saveMealAsFood } from '@/db/entries';
import { mealPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useGoals, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtGrams } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { rememberIntoStart } from '@/lib/into';
import { MealItemCard, scaleItems } from './IngredientCard';

/**
 * Editor of a saved meal (Mehr → Meals): photo, name, ingredients with amount wheels,
 * total amount and nutrients. Nothing is logged here and nothing is written until "Speichern"; the
 * draft lives in `kv` (see `db/mealDraft.ts`) and leaving with changes asks first. A new meal
 * ("Neues Meal", `isNew` draft, `meal` is a placeholder) saves once it has a name and an ingredient.
 */
export function MealEditor({ meal, fromLog = false }: { meal: Meal; fromLog?: boolean }) {
  const db = useDb();
  const draft = useLiveQuery(() => readMealDraft(db, meal.id), [db, meal.id]);
  const photo = useLiveQuery(() => readMealDraftPhoto(db, meal.id), [db, meal.id]);
  // The meal changed since the draft started (another device). A draft that does not differ from the
  // new meal is just old and dropped; one with changes gets the conflict banner in the form.
  const stale = !!draft && isMealDraftStale(draft, meal);
  const conflict = stale && (isDirty(draft, meal) || photo !== null);
  useEffect(() => {
    if (stale && !conflict) void clearMealDraft(db, meal.id);
  }, [stale, conflict, db, meal.id]);
  // Mount only once both answered, or the form would start from the saved meal and miss the draft.
  // Read from the device: nothing while it reads.
  if (draft === undefined || photo === undefined || (stale && !conflict)) return null;
  return (
    <MealEditorForm
      // Without a draft the form follows the meal; with one it keeps its base until the person decides.
      key={`${meal.id}:${draft ? (draft.baseUpdatedAt ?? 'draft') : meal.updatedAt}`}
      meal={meal}
      initial={draft ?? draftFromMeal(meal)}
      photo={photo}
      fromLog={fromLog}
      conflict={
        conflict
          ? {
              reload: () => void clearMealDraft(db, meal.id),
              keep: () => void writeMealDraft(db, { ...draft, baseUpdatedAt: meal.updatedAt }),
            }
          : null
      }
    />
  );
}

/** An ingredient in the form, with its React key (kept in the device draft, dropped on saving). */
type KeyedItem = MealItem & { key?: string };

function MealEditorForm({
  meal,
  initial,
  photo,
  fromLog,
  conflict,
}: {
  meal: Meal;
  initial: MealDraft;
  photo: MealDraftPhoto | null;
  fromLog: boolean;
  conflict: { reload: () => void; keep: () => void } | null;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const goals = useGoals();
  // Every ingredient gets a stable key when the form loads (also the ones added through the search,
  // which arrive in the draft while the editor is closed): removing one keeps the state of the others.
  const [draft, setDraft] = useState<MealDraft>(() => ({
    ...initial,
    items: initial.items.map((it: KeyedItem) => ({ ...it, key: it.key ?? uuidv7() })),
  }));
  /**
   * Write-through: local state for smooth typing, the `kv` draft for surviving navigation. Only the
   * changed fields go in, on top of the current state and the stored draft: a handler that finishes
   * late (a photo pick) must not bring back what another change replaced meanwhile.
   */
  const commit = (patch: Partial<Omit<MealDraft, 'mealId'>>) => {
    setDraft((d) => ({ ...d, ...patch }));
    void patchMealDraft(db, draft, patch);
  };
  // "Gesamtmenge" scales the amounts of the last manual change (`scaleBase`), like the AI review.
  const [scale, setScale] = useState(1);
  const [scaleBase, setScaleBase] = useState<MealItem[]>(draft.items);
  const commitItems = (items: MealItem[]) => {
    commit({ items });
    setScale(1);
    setScaleBase(items);
  };
  // The trash of an ingredient: gone at once, "Rückgängig" puts it back at its place.
  const ingredients = useRemoveWithUndo<MealItem>(draft.items, commitItems);
  // Each ingredient's head copies it and pins its food. The head pin pins the saved meal at once (a
  // record of `pins`, never the draft, so "Verwerfen" keeps it), only once it is stored (plan G).
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);
  const isNew = draft.isNew === true;
  const headPin = usePinAction(pinIndex)(isNew ? null : mealPin(meal));
  const dirty = isDirty(draft, meal);
  // A meal needs an ingredient (the schema wants at least one), a new one also a name. The last ingredient
  // can be removed (a photo may wait in the draft while the person goes on); saving waits for a new one.
  // A new meal saves without a change too: a pasted copy is stored as it came.
  const hasItems = draft.items.length > 0;
  const canSave = (isNew || dirty) && hasItems && (!isNew || draft.name.trim().length > 0);
  const into = `meal:${meal.id}`;
  // Set right before leaving after a save or delete: the meal prop still shows the old state then.
  const leaving = useRef(false);
  // The way through the ingredient search keeps the draft, so it does not count as leaving.
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ next }) => {
      const toSearch = next.pathname === '/add' && (next.search as { into?: string }).into === into;
      // A new meal left without any input leaves nothing behind.
      if (isNew && !dirty && !toSearch && !leaving.current) void clearMealDraft(db, meal.id);
      return !leaving.current && dirty && !toSearch;
    },
    [dirty, into, isNew, db, meal.id],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });

  const name = draft.name.trim() || meal.name || 'Neues Meal';
  const totals = sumNutrients(draft.items.map((i) => i.nutrients));
  const today = useToday();
  const targets = targetsForDate(goals ?? [], today);
  // Recipe mode: the raw sum of the ingredients, the weight after cooking, and the kcal per 100 g.
  const rawGrams = mealRawGrams(draft.items);
  const cooked = draft.cookedGrams ?? null;
  // Without an ingredient there is nothing per 100 g, also with a cooked weight (no food of 0 kcal).
  const per100 = hasItems ? mealPer100({ items: draft.items, cookedGrams: cooked }) : null;
  const [foodOpen, setFoodOpen] = useState(false);

  async function saveAsFood(foodName: string) {
    const id = await saveMealAsFood(db, { name, items: draft.items, cookedGrams: cooked }, foodName);
    if (!id)
      return void notify.error(
        'Das Meal hat kein Gewicht: trage Mengen oder das Gewicht nach dem Kochen ein',
      );
    notify.success(`„${foodName}“ als Lebensmittel gespeichert`);
  }

  async function save(): Promise<boolean> {
    if (!canSave) return false;
    const ok = await saveMealDraft(db, draft);
    if (!ok) {
      notify.error('Das Meal gibt es nicht mehr');
      return false;
    }
    setDraft((d) => ({ ...d, photo: 'keep' }));
    notify.success(`„${name}“ gespeichert`);
    return true;
  }

  /** Saving closes the editor: back to the page that opened it ("Meal eintragen" or the list). */
  const { busy: saving, run, active } = useSubmitting();
  async function saveAndClose() {
    if (!(await save())) return;
    leaving.current = true;
    ingredients.dismiss();
    goBackOr(router.history, 1, () => void navigate({ to: '/meals', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'meals', meal.id);
    await clearMealDraft(db, meal.id);
    ingredients.dismiss();
    notify.undo(`„${meal.name}“ gelöscht`, () => void restoreRecord(db, 'meals', meal.id));
    leaving.current = true;
    // From "Meal eintragen" back past that page (it would show a deleted meal), else to the list.
    goBackOr(router.history, fromLog ? 2 : 1, () => void navigate({ to: '/meals', ignoreBlocker: true }));
  }

  function addIngredient() {
    rememberIntoStart(router.history);
    void navigate({ to: '/add', search: { date: today, meal: 0, into } });
  }

  return (
    <Page
      title={name}
      back="/meals"
      withTabBar={false}
      actions={
        !isNew && (
          <>
            {headPin && <PinToggleButton pin={headPin} />}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Meal löschen"
              disabled={saving}
              busy={active === 'delete'}
              onClick={() => void run(remove, 'delete')}
            >
              <IconDelete className="text-destructive" aria-hidden />
            </Button>
          </>
        )
      }
      footer={
        <Button
          size="lg"
          disabled={!canSave || saving}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Speichern
        </Button>
      }
    >
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <DraftPhoto
        name={name}
        draftKey={`mealDraft:${meal.id}`}
        savedPhotoId={meal.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => setMealDraftPhoto(db, meal.id, p)}
        onChange={(photo) => commit({ photo })}
      />
      <Section>
        <SectionBody>
          <TextField
            id="meal-name"
            label="Name"
            maxLength={120}
            value={draft.name}
            placeholder={isNew ? 'z. B. Overnight Oats' : undefined}
            onChange={(name) => commit({ name })}
          />
        </SectionBody>
      </Section>
      {draft.items.map((item: KeyedItem, i) => (
        <MealItemCard
          key={item.key ?? i}
          item={item}
          targets={targets}
          onChange={(next) =>
            setDraft((d) => ({
              ...d,
              items: d.items.map((it, j) => (j === i ? { ...next, key: item.key } : it)),
            }))
          }
          onCommit={(next) =>
            commitItems(draft.items.map((it, j) => (j === i ? { ...next, key: item.key } : it)))
          }
          onRemove={() => ingredients.remove(i, item.name)}
          swipe={swipe.item(item)}
        />
      ))}
      <DashedAddButton className="mb-4" onClick={addIngredient}>
        Zutat hinzufügen
      </DashedAddButton>
      {/* The sums of the ingredients go with the last one (as the training editor's "Verbrauch"). */}
      {hasItems && (
        <Section>
          <SectionBody>
            <TotalAmount
              id="meal-scale"
              scale={scale}
              baseGrams={mealRawGrams(scaleBase)}
              label="Menge gesamt"
              onCommit={(f) => {
                setScale(f);
                commit({ items: scaleItems(scaleBase, f) });
              }}
            />
            <NutrientBreakdown title="Summe" nutrients={totals} targets={targets} />
          </SectionBody>
        </Section>
      )}
      <Section title="Rezept">
        <SectionBody>
          <NumberField
            label="Gewicht nach dem Kochen (optional)"
            unit="g"
            integer
            value={cooked}
            onValueChange={(v) => commit({ cookedGrams: v && v > 0 ? Math.round(v) : null })}
            hint={rawGrams > 0 ? `Zutaten roh ${fmtGrams(rawGrams)}` : undefined}
          />
          {per100 && (
            <Footnote size="sm" className="tabular">
              Pro 100 g {cooked ? 'gekocht' : 'roh'}: {fmt0(get(per100, N.kcal))} kcal · P{' '}
              {fmt0(get(per100, N.protein))} · K {fmt0(get(per100, N.carbs))} · F {fmt0(get(per100, N.fat))}
            </Footnote>
          )}
        </SectionBody>
        {/* A meal as an own food per 100 g: a worded action of this card, waits for an ingredient. */}
        <CardActions>
          <Button variant="outline" disabled={saving || !per100} onClick={() => setFoodOpen(true)}>
            Als Lebensmittel speichern
          </Button>
        </CardActions>
      </Section>
      <NameDialog
        open={foodOpen}
        onOpenChange={setFoodOpen}
        title="Als Lebensmittel speichern"
        description={`Erscheint unter „Eigene Lebensmittel“, pro 100 g${cooked ? ' gekocht' : ''} mit der Portion „Ganzes Rezept“. Das Meal bleibt erhalten.`}
        confirmLabel="Lebensmittel speichern"
        defaultName={name}
        maxLength={200}
        onConfirm={saveAsFood}
      />
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={name}
        onKeepEditing={() => blocker.reset?.()}
        canSave={canSave}
        onDiscard={async () => {
          await clearMealDraft(db, meal.id);
          ingredients.dismiss();
          blocker.proceed?.();
        }}
        onSave={async () => {
          if (await save()) {
            ingredients.dismiss();
            blocker.proceed?.();
          } else blocker.reset?.();
        }}
      />
    </Page>
  );
}
