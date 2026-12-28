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
import { useNavigate, useRouter } from '@tanstack/react-router';
import { DashedAddButton } from '@/components/tappable';
import { useCallback, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { CardActions } from '@/components/CardActions';
import { NameDialog } from '@/components/NameDialog';
import { HeadMenu } from '@/components/HeadMenu';
import { NumberField } from '@/components/NumberField';
import { Footnote } from '@/components/Footnote';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section, SectionBody } from '@/components/Page';
import { ConflictBanner } from '@/components/ConflictBanner';
import { TotalAmount } from '@/components/TotalAmount';
import { Button } from '@/components/ui/button';
import { NameTitle } from '@/components/NameTitle';
import { draftFromMeal, isDirty, mealDrafts, saveMealDraft, type MealDraft } from '@/db/mealDraft';
import { saveMealAsFood } from '@/db/entries';
import { currentItems, currentMeals } from '@/db/currentFood';
import { mealPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useGoals, useToday } from '@/hooks/data';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useNameAsk } from '@/hooks/useNameAsk';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtGrams } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { rememberIntoStart } from '@/lib/into';
import { MealItemCard, scaleItems } from './IngredientCard';

/** The meal editor for the shared draft hooks. */
const mealEditor: EditorKind<Meal, MealDraft> = {
  drafts: mealDrafts,
  tables: (db) => [db.meals, db.customFoods, db.foodCache],
  stored: async (db, id) => {
    const meal = await db.meals.get(id);
    return meal && (await currentMeals(db, [meal]))[0];
  },
  // The stored draft copied its foods when it was written: they come as they are now, like the meal's.
  current: async (db, draft) => ({ ...draft, items: await currentItems(db, draft.items) }),
  start: draftFromMeal,
  isDirty,
  version: (meal) => String(meal.updatedAt),
};
const isIngredientSearch = (pathname: string) => pathname === '/add';

/**
 * Editor of a saved meal (Mehr → Meals): photo, name, ingredients with amount wheels,
 * total amount and nutrients. Nothing is logged here and nothing is written until "Speichern"; the
 * draft lives in `kv` (see `db/mealDraft.ts`) and leaving with changes asks first. The name is the
 * page title (`NameTitle`: a tap renames the draft). A new meal ("Neues Meal", `isNew` draft, `meal` is a
 * placeholder) saves once it has an ingredient; "Speichern" without a name asks for it first.
 */
export function MealEditor({ meal, fromLog = false }: { meal: Meal; fromLog?: boolean }) {
  const editor = useEditorDraft(mealEditor, meal.id, meal);
  if (!editor) return null;
  const { key, ...form } = editor;
  return <MealEditorForm key={key} {...form} fromLog={fromLog} />;
}

/** An ingredient in the form, with its React key (kept in the device draft, dropped on saving). */
type KeyedItem = MealItem & { key?: string };

function MealEditorForm({
  record: meal,
  initial,
  photo,
  fromLog,
  conflict,
}: EditorFormProps<Meal, MealDraft> & { fromLog: boolean }) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const goals = useGoals();
  // Every ingredient gets a stable key when the form loads (also the ones added through the search,
  // which arrive in the draft while the editor is closed): removing one keeps the state of the others.
  const { draft, setDraft, commit } = useDraftForm(
    mealEditor,
    () => ({
      ...initial,
      items: initial.items.map((it: KeyedItem) => ({ ...it, key: it.key ?? uuidv7() })),
    }),
    meal,
  );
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
  // A meal needs an ingredient (the schema wants at least one), a new one also a name: "Speichern" asks
  // for it (`useNameAsk`), the leave dialog cannot. The last ingredient can be removed (a photo may wait in
  // the draft while the person goes on); saving waits for a new one. A new meal saves without a change
  // too: a pasted copy is stored as it came.
  const hasItems = draft.items.length > 0;
  const named = !isNew || draft.name.trim().length > 0;
  const canSubmit = (isNew || dirty) && hasItems;
  const canSave = canSubmit && named;
  const nameAsk = useNameAsk('Meal speichern');
  const into = `meal:${meal.id}`;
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

  /** `d`: the draft with a name just given in the dialog (the state follows a render later). */
  async function save(d: MealDraft = draft): Promise<boolean> {
    if (!canSubmit || (isNew && !d.name.trim())) return false;
    const ok = await saveMealDraft(db, d);
    if (!ok) {
      notify.error('Das Meal gibt es nicht mehr');
      return false;
    }
    setDraft((now) => ({ ...now, photo: 'keep' }));
    notify.success(`„${d.name.trim() || name}“ gespeichert`);
    return true;
  }

  const clear = useCallback(() => mealDrafts.clear(db, meal.id), [db, meal.id]);
  const { leave, dialog } = useDraftLeave({
    dirty,
    isNew,
    into,
    searches: isIngredientSearch,
    clear,
    save,
    onLeave: ingredients.dismiss,
  });

  /** Saving closes the editor: back to the page that opened it ("Meal eintragen" or the list). */
  const { busy: saving, run, active } = useSubmitting();
  async function saveAndClose(d: MealDraft = draft) {
    if (!(await save(d))) return;
    leave();
    ingredients.dismiss();
    goBackOr(router.history, 1, () => void navigate({ to: '/meals', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'meals', meal.id);
    await clear();
    ingredients.dismiss();
    notify.undo(`„${meal.name}“ gelöscht`, () => void restoreRecord(db, 'meals', meal.id));
    leave();
    // From "Meal eintragen" back past that page (it would show a deleted meal), else to the list.
    goBackOr(router.history, fromLog ? 2 : 1, () => void navigate({ to: '/meals', ignoreBlocker: true }));
  }

  function addIngredient() {
    rememberIntoStart(router.history);
    void navigate({ to: '/add', search: { date: today, meal: 0, into } });
  }

  return (
    <Page
      title="Meal"
      docTitle={name}
      back="/meals"
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${name}`}
          size="page"
          items={[
            !isNew && headPin && { kind: 'pin', pin: headPin },
            !isNew && {
              kind: 'destructive',
              label: 'Meal löschen',
              disabled: saving,
              onSelect: remove,
            },
          ]}
        />
      }
      footer={
        <Button
          size="lg"
          disabled={!canSubmit || saving}
          busy={active === 'save'}
          onClick={() => (named ? void run(() => saveAndClose(), 'save') : nameAsk.ask())}
        >
          Speichern
        </Button>
      }
    >
      <NameTitle
        name={draft.name.trim() || meal.name}
        empty="Neues Meal"
        maxLength={120}
        placeholder="z. B. Overnight Oats"
        {...nameAsk.title}
        onRename={async (next) => {
          commit({ name: next });
          // "Speichern" asked for the name: it saves now, with the name just given.
          if (nameAsk.asking) await run(() => saveAndClose({ ...draft, name: next }), 'save');
        }}
      />

      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <DraftPhoto
        name={name}
        draftKey={mealDrafts.key(meal.id)}
        savedPhotoId={meal.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => mealDrafts.setPhoto(db, meal.id, p)}
        onChange={(photo) => commit({ photo })}
      />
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
      <DiscardDialog {...dialog} name={name} canSave={canSave} />
    </Page>
  );
}
