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
import {
  IconCamera,
  IconLibrary,
  IconClose,
  IconDelete,
  IconPhotoAdd,
  IconSaveAsFood,
} from '@/components/icons';
import { DashedAddButton } from '@/components/tappable';
import { useCallback, useRef, useState, useEffect } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ActionTile } from '@/components/ActionTile';
import { DiscardDialog } from '@/components/DiscardDialog';
import { MealPhoto } from '@/components/MealPhoto';
import { NameDialog } from '@/components/NameDialog';
import { NumberField } from '@/components/NumberField';
import { Footnote } from '@/components/Footnote';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section, SectionBody } from '@/components/Page';
import { ConflictBanner } from '@/components/ConflictBanner';
import { TotalAmount } from '@/components/TotalAmount';
import { FileInput } from '@/components/FileInput';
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
import { deleteRecord, restoreRecord } from '@/db/write';
import { compressImage, IMAGE_PRESETS } from '@/features/ai/image';
import { useGoals, useToday } from '@/hooks/data';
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
  // While the slider is dragged only the screen follows; the draft is written when it is let go.
  const isNew = draft.isNew === true;
  const dirty = isDirty(draft, meal);
  // A new meal needs a name and an ingredient (the schema wants at least one).
  const canSave = dirty && (!isNew || (draft.name.trim().length > 0 && draft.items.length > 0));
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
  const per100 = mealPer100({ items: draft.items, cookedGrams: cooked });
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
    if (!canSave) {
      notify.error('Ein neues Meal braucht einen Namen und mindestens eine Zutat');
      return false;
    }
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
  const { busy: saving, run } = useSubmitting();
  async function saveAndClose() {
    if (!(await save())) return;
    leaving.current = true;
    goBackOr(router.history, 1, () => void navigate({ to: '/meals', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'meals', meal.id);
    await clearMealDraft(db, meal.id);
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
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Als Lebensmittel speichern"
            disabled={saving || !per100}
            onClick={() => setFoodOpen(true)}
          >
            <IconSaveAsFood aria-hidden />
          </Button>
          {!isNew && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Meal löschen"
              disabled={saving}
              onClick={() => void run(remove)}
            >
              <IconDelete className="text-destructive" aria-hidden />
            </Button>
          )}
        </>
      }
      footer={
        <Button size="lg" disabled={!canSave || saving} onClick={() => void run(saveAndClose)}>
          Speichern
        </Button>
      }
    >
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <PhotoSection meal={meal} draft={draft} photo={photo} name={name} onChange={commit} />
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
          removable={draft.items.length > 1}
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
          onRemove={() => commitItems(draft.items.filter((_, j) => j !== i))}
        />
      ))}
      <DashedAddButton className="mb-4" onClick={addIngredient}>
        Zutat hinzufügen
      </DashedAddButton>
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
        onDiscard={async () => {
          await clearMealDraft(db, meal.id);
          blocker.proceed?.();
        }}
        onSave={async () => {
          if (await save()) blocker.proceed?.();
          else blocker.reset?.();
        }}
      />
    </Page>
  );
}

/** Photo of the draft: the saved one, a newly picked one (bytes in `kv`), or none. */
function PhotoSection({
  meal,
  draft,
  photo,
  name,
  onChange,
}: {
  meal: Meal;
  draft: MealDraft;
  photo: MealDraftPhoto | null;
  name: string;
  /** Patches the draft: only the photo field, never a copy of the draft from this render. */
  onChange: (patch: Pick<MealDraft, 'photo'>) => void;
}) {
  const db = useDb();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pending = draft.photo === 'pending' && photo ? photo : null;
  const savedId = draft.photo === 'keep' ? meal.photoId : null;

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await compressImage(file, IMAGE_PRESETS.mealPhoto);
      await setMealDraftPhoto(db, meal.id, {
        bytes: await blob.arrayBuffer(),
        type: blob.type || 'image/jpeg',
        at: Date.now(),
      });
      onChange({ photo: 'pending' });
    } catch {
      notify.error('Das Bild konnte nicht gelesen werden. Versuche ein anderes Foto');
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    await setMealDraftPhoto(db, meal.id, null);
    onChange({ photo: meal.photoId ? 'remove' : 'keep' });
  }

  const input = (ref: typeof camera, capture: boolean) => (
    <FileInput
      ref={ref}
      accept="image/*"
      capture={capture ? 'environment' : undefined}
      onFiles={([file]) => void pick(file)}
    />
  );

  return (
    <Section>
      {input(camera, true)}
      {input(gallery, false)}
      {pending || savedId ? (
        <div className="relative">
          {pending ? (
            <MealPhoto
              blob={new Blob([pending.bytes], { type: pending.type })}
              blobKey={`mealDraft:${meal.id}:${pending.at}`}
              alt={`Foto von ${name}`}
              className="aspect-[4/3] w-full"
            />
          ) : (
            <MealPhoto photoId={savedId} alt={`Foto von ${name}`} className="aspect-[4/3] w-full" />
          )}
          <div className="absolute right-2 bottom-2 flex gap-2">
            <Button
              variant="on-photo"
              size="sm"
              disabled={busy}
              onClick={() => gallery.current?.click()}
              aria-label="Foto ändern"
            >
              <IconPhotoAdd aria-hidden /> Ändern
            </Button>
            <Button
              variant="on-photo"
              size="icon-sm"
              disabled={busy}
              aria-label="Foto entfernen"
              onClick={() => void removePhoto()}
            >
              <IconClose aria-hidden />
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 p-4">
          <ActionTile
            icon={<IconCamera aria-hidden />}
            label="Foto aufnehmen"
            disabled={busy}
            onClick={() => camera.current?.click()}
          />
          <ActionTile
            icon={<IconLibrary aria-hidden />}
            label="Aus Mediathek"
            disabled={busy}
            onClick={() => gallery.current?.click()}
          />
        </div>
      )}
    </Section>
  );
}
