import { useHasCamera } from '@/hooks/useHasCamera';
import { Callout } from '@/components/Callout';
import {
  computeItem,
  get,
  MAX_ANALYSIS_PHOTOS,
  N,
  portionsFor,
  scaleNutrients,
  sumNutrients,
  type AiAnalysisResult,
  type Meal,
  type ResolvedTargets,
} from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconAi, IconCamera, IconEdit, IconLibrary } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyNewSaved, notifySaved } from '@/lib/notifyChanged';
import { notifyLogged } from '@/lib/notifyLogged';
import { DashedAddButton, TextLink } from '@/components/tappable';
import { useDb } from '@/app/session';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { warmUpCamera } from '@/components/cameraWarmup';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { HeadMenu } from '@/components/HeadMenu';
import { NameTitle } from '@/components/NameTitle';
import { Footnote } from '@/components/Footnote';
import { HintField } from '@/components/HintField';
import { ReanalyzeDialog } from '@/components/ReanalyzeDialog';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { NutrientsDisclosure } from '@/components/NutrientsDisclosure';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { IngredientCard } from '@/components/IngredientCard';
import { PhotoStrip } from '@/components/PhotoStrip';
import { TotalAmount } from '@/components/TotalAmount';
import { Badge } from '@/components/ui/badge';
import { ActionChips } from '@/components/ChoiceChips';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/Field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  currentDraft,
  draftChanged,
  draftChoices,
  patchRow,
  rowGrams,
  scaleDraft,
  userRow,
  type AiItem,
  type RowGrams,
} from '@/db/aiDraft';
import { changing } from '@/db/change';
import { itemsMatchSaved } from '@/db/groupDraft';
import type { AiDraft, AiDraftRow, AiQueueItem } from '@/db/dexie';
import { mealIdOf } from '@/db/diaryMeals';
import { runPhotoJob } from '@/db/photoJobs';
import { aiMealItems, createAiMeal } from '@/db/entries';
import { deleteRecord, patchRecord } from '@/db/write';
import { getFood, recentAndFrequent, rememberFood, userPortions, type FoodUsage } from '@/foods/foodService';
import { entryAmountLabel } from '@/features/diary/MealCard';
import { useDayTargets, useToday } from '@/hooks/data';
import { useAfterPhoto } from '@/hooks/useAfterPhoto';
import { usePhotoUndo } from '@/hooks/usePhotoUndo';
import { usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe, type RowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { basePortion, editorPortions, isBasePortion } from '@/lib/amounts';
import { endpoints, errorMessage } from '@/lib/api';
import { fmt0 } from '@/lib/format';
import { rememberIntoStart } from '@/lib/into';
import { useReturnToDiary } from '@/lib/logFlow';
import { cn } from '@/lib/utils';
import { useAmountCheck } from '@/features/meals/useAmountCheck';
import { FAT_OPTIONS, isFatFood, type FatOption } from './fatSuggestion';
import { IMAGE_PRESETS } from './image';
import {
  addQueuePhotos,
  loadQueueImages,
  logReview,
  queuePhotosKey,
  reanalyze,
  removeQueuePhoto,
  restoreQueuePhoto,
} from './queue';
import { addLabel, BUSY, CONFIDENCE } from './types';
import { useAiImages } from './useAiImage';

/**
 * Review of a finished analysis. The working state is kept in component state for smooth typing and
 * written through to the queue item (`draft`), so adding an ingredient via the food search (or
 * closing the app) does not lose any edits. The hint stays editable; ↻ sends the photo again with it
 * (asking first when the ingredients were changed). While that runs (`busy`) the review is greyed
 * out under the analysis overlay; the back arrow still leaves (`onClose`).
 */
export function ResultEditor({
  item,
  busy,
  onClose,
}: {
  item: AiQueueItem;
  busy: boolean;
  onClose: () => void;
}) {
  const hasCamera = useHasCamera();
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const result = item.result as AiAnalysisResult;
  const photos = useAiImages(item);
  // Photos added after the analysis ("Neu") or removed since: only ↻ takes them into account. Items of
  // older app versions have no record, then nothing counts as changed.
  const analyzed = item.analyzedPhotoIds;
  const photoIds = (photos ?? []).map((p) => p.id);
  const fresh = analyzed ? photoIds.filter((id) => !analyzed.includes(id)) : [];
  const dropped = analyzed ? analyzed.filter((id) => !photoIds.includes(id)) : [];
  const photosChanged = photos !== undefined && (fresh.length > 0 || dropped.length > 0);
  const photoUndo = usePhotoUndo(photoIds.length >= MAX_ANALYSIS_PHOTOS);
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<AiDraft>(() => currentDraft(item));
  // Pinning an estimated row saves an own food and puts it in place of the row's candidate in the stored
  // draft (`pinCreating`, "Rückgängig" puts it back). The form takes such a change of a row's candidates
  // over from the live item; amounts and everything else stay as they are in the form.
  const [seenDraft, setSeenDraft] = useState(item.draft);
  if (item.draft !== seenDraft) {
    setSeenDraft(item.draft);
    const swapped = item.draft && takeCandidates(draft, item.draft);
    if (swapped) setDraft(swapped);
  }
  const { rows, meal, mealName } = draft;
  // The meal picked here, else the one the analysis was queued for.
  const dm = draft.diaryMealId ?? item.diaryMealId ?? undefined;
  const commit = (next: AiDraft) => {
    setDraft(next);
    void db.aiQueue.update(item.localId!, { draft: next });
  };
  // "Gesamtmenge": factor applied to the grams of the last manual change (`scaleBase`). Not persisted:
  // after a reload the grams are what was saved and the slider starts at 100 % again.
  const [scale, setScale] = useState(1);
  const [scaleBase, setScaleBase] = useState<RowGrams>(() => rowGrams(draft));
  /** Commits a manual change of the rows; it becomes the new reference of the scale slider. */
  const commitRows = (next: AiDraft) => {
    commit(next);
    setScale(1);
    setScaleBase(rowGrams(next));
  };
  // The trash of an ingredient: gone at once, "Rückgängig" puts it back at its place.
  const ingredients = useRemoveWithUndo<AiDraftRow>(rows, (next) => commitRows({ ...draft, rows: next }));
  const update = (key: string, patch: Partial<AiDraftRow>) => commitRows(patchRow(draft, key, patch));
  /** Live change while a wheel turns: only the screen follows, saved when it stops. */
  const preview = (key: string, patch: Partial<AiDraftRow>) => setDraft(patchRow(draft, key, patch));
  const resolved = rows
    .map((r) => {
      const food = r.candidates.find((c) => c.id === r.foodId);
      if (!food || !r.grams || r.grams <= 0) return null;
      return {
        row: r,
        food,
        portion: r.portion ?? null,
        ...computeItem({ per100: food.nutrients, portionLabel: '1 g', portionGrams: 1, quantity: r.grams }),
      };
    })
    .filter((x) => x !== null);
  const totals = sumNutrients(resolved.map((r) => r.nutrients));
  const targets = useDayTargets(item.date);
  // "N× eingetragen" next to the candidates: a food logged before is the safer pick.
  const today = useToday();
  const usage = useLiveQuery(async () => (await recentAndFrequent(db, today)).usage, [db, today]);
  // Fat is what photo estimates miss most: offer oil and butter while no ingredient is a fat.
  const fatMissing = resolved.length > 0 && !resolved.some((r) => isFatFood(r.food));
  // Each ingredient's head copies the row at its grams and pins its food (an estimate saves an own food).
  const swipe = useRowSwipe(usePinIndex());

  async function addFat(opt: FatOption) {
    const food = await getFood(db, opt.foodId);
    if (!food) return void notify.error('Das Lebensmittel ist auf diesem Gerät nicht verfügbar');
    commitRows({ ...draft, rows: [...rows, userRow(opt.name, food, opt.grams)] });
  }

  /** Opens the food search: for a row ("Selbst suchen", its food gets replaced) or for a new ingredient. */
  async function searchIngredient(row?: AiDraftRow) {
    const q = row?.name;
    const next = { ...draft, searchRowKey: row?.key ?? null };
    setDraft(next);
    await db.aiQueue.update(item.localId!, { draft: next });
    rememberIntoStart(router.history);
    void navigate({
      to: '/add',
      search: { date: item.date, meal, dm, into: `ai:${item.localId}`, ...(q ? { q } : {}) },
    });
  }

  // The meal this review was saved as, only while it exists: deleted on another device it is never
  // updated or revived from here (a deletion is never undone from a draft); saving makes a new one.
  const savedMeal = useLiveQuery(
    async () => (draft.savedMealId ? ((await db.meals.get(draft.savedMealId)) ?? null) : null),
    [db, draft.savedMealId],
  );
  const savedMealId = savedMeal === null || savedMeal?.deleted ? null : (draft.savedMealId ?? null);
  /** The saved meal's id read now, null when it is gone (the live query may be a moment behind). */
  async function liveSavedMealId(): Promise<string | null> {
    if (!draft.savedMealId) return null;
    const m = await db.meals.get(draft.savedMealId);
    return m && !m.deleted ? m.id : null;
  }
  const name = mealName.trim() || 'Foto-Meal';
  /** The review is its saved meal (same parts, one proportion): nothing to save or update (H2). */
  const isSaved =
    !!savedMealId &&
    !!savedMeal &&
    reviewMatchesMeal(
      resolved.map((r) => ({ food: r.food, grams: r.grams, portion: r.portion })),
      savedMeal,
    );
  const [hint, setHint] = useState(item.text);
  const [askRedo, setAskRedo] = useState(false);
  const { busy: logging, run } = useSubmitting();

  // What reads the photos of the review waits for those still on their way into it.
  const photosKey = queuePhotosKey(item.localId!);
  const redo = useAfterPhoto(photosKey, redoNow, undefined);
  const saveAsMeal = useAfterPhoto(photosKey, saveAsMealNow, undefined);
  const log = useAfterPhoto(photosKey, logNow, undefined);
  const amountCheck = useAmountCheck(
    savedMealId && savedMeal ? savedMeal : null,
    aiMealItems(resolved.map((r) => ({ food: r.food, grams: r.grams, portion: r.portion }))),
    (mealName) => saveAsMeal(mealName, 'update'),
  );

  async function redoNow() {
    setAskRedo(false);
    const status = await reanalyze(db, item.localId!, hint);
    if (status === 'pending') notify('Offline. Das Foto wird analysiert, sobald du wieder verbunden bist');
    else if (status === 'failed') {
      const now = await db.aiQueue.get(item.localId!);
      notify.error(now?.error ?? 'Analyse fehlgeschlagen');
    }
  }

  /**
   * "Als Meal speichern": creates the meal with the photo (logs nothing); once saved, "„…“ aktualisieren"
   * gives it the current ingredients and keeps its name (as the group page), "Als neues Meal speichern"
   * makes another one.
   */
  async function saveAsMealNow(newName: string, mode: 'new' | 'update') {
    const items = resolved.map((r) => ({ food: r.food, grams: r.grams, portion: r.portion }));
    const saved = await liveSavedMealId();
    if (saved && mode === 'update') {
      const change = await changing(db, [db.meals], () =>
        patchRecord(db, 'meals', saved, { items: aiMealItems(items) }),
      );
      commit({ ...draft, savedMealId: saved });
      notifySaved(db, newName, change);
      return;
    }
    const id = await createAiMeal(db, newName, items, (await loadQueueImages(db, item))[0] ?? null);
    commit({ ...draft, mealName: newName, savedMealId: id });
    notifyNewSaved(db, newName, () => deleteRecord(db, 'meals', id));
  }

  /**
   * "Eintragen": attached to the saved meal (which takes over the current ingredients) when
   * the review was saved, otherwise as one named group without a meal. Both keep the photo.
   */
  async function logNow() {
    // Emptied while a photo was awaited.
    if (resolved.length === 0) return;
    const items = resolved.map((r) => ({ food: r.food, grams: r.grams, portion: r.portion }));
    photoUndo.dismiss();
    // Entries, photos and the removal of the analysis in one transaction (`logReview`).
    // A saved meal deleted meanwhile is not revived: the entries become a named group without a meal.
    const logged = await logReview(db, {
      item,
      name,
      items,
      meal,
      diaryMealId: dm,
      newMealName: draft.newMealName,
      savedMealId: await liveSavedMealId(),
    });
    const mealId = mealIdOf({ date: item.date, meal, diaryMealId: dm === 'new' ? null : dm });
    // Logged: the review is gone, an undo has nothing to go back into.
    ingredients.dismiss();
    // Logged already (a second tap that got through, or the queue run): nothing to say twice.
    if (logged === null) {
      await returnToDiary({ date: item.date, focus: { rows: [], mealId } });
      return;
    }
    for (const r of resolved) await rememberFood(db, r.food);
    // Not awaited and allowed to fail (offline): the next analysis just does not know the choice.
    const choices = draftChoices(item, draft);
    if (choices.length > 0) void endpoints.aiChoices(result.analysisId, choices).catch(() => {});
    notifyLogged(db, 'foodEntries', logged.ids, `„${name}“`, logged.replaced);
    // "Back" from the diary must not reopen the review of a logged analysis.
    await returnToDiary({ date: item.date, focus: { rows: logged.ids, mealId } });
  }

  return (
    <Page
      title="Eintragen"
      docTitle={name}
      back
      onBack={onClose}
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={busy || resolved.length === 0}
          busy={logging}
          onClick={() => void run(log)}
        >
          Eintragen
        </Button>
      }
      actions={
        <>
          {/* The diary meal it logs into, left of the menu as on every page that logs food (H7). */}
          <HeaderMealPicker
            date={item.date}
            meal={meal}
            dm={dm}
            name={dm === 'new' ? (draft.newMealName ?? undefined) : undefined}
            disabled={busy}
            onChange={(pick) =>
              commit({
                ...draft,
                meal: pick.meal,
                diaryMealId: pick.dm ?? null,
                newMealName: pick.name ?? null,
              })
            }
          />
          <HeadMenu
            label={`Aktionen für ${name}`}
            size="page"
            items={[
              {
                kind: 'refresh',
                label: 'Neu analysieren',
                disabled: busy,
                // Changed ingredients would be lost: ask first, else analyse at once.
                onSelect: () => (draftChanged({ ...item, draft }) ? setAskRedo(true) : redo()),
              },
              // The save rule of every page (B): update and save as new, one, or none while it equals its meal.
              {
                kind: 'save',
                save: {
                  thing: 'Meal',
                  saved: savedMealId && savedMeal ? { name: savedMeal.name } : null,
                  equal: isSaved,
                  defaultName: name,
                  disabled: busy || resolved.length === 0,
                  onUpdate: amountCheck.onUpdate,
                  onSaveNew: (newName) => saveAsMeal(newName, 'new'),
                },
              },
            ]}
          />
        </>
      }
    >
      {/* The dish name (H4-c): a tap renames the review's draft, as the group page renames its draft. */}
      <NameTitle
        name={mealName}
        empty="Foto-Meal"
        maxLength={120}
        onRename={(next) => commit({ ...draft, mealName: next })}
      />
      <div className="mb-4 grid gap-1.5">
        <PhotoStrip
          photos={(photos ?? []).map((p) => ({
            key: `aiPhoto:${item.localId}:${p.id}`,
            blob: p.blob,
            ...(fresh.includes(p.id) ? { badge: 'Neu' } : {}),
            // The last photo stays; a not yet migrated one (id 0) has no row to remove.
            removable: photos!.length > 1 && p.id !== 0,
          }))}
          alt="Analysiertes Foto"
          max={MAX_ANALYSIS_PHOTOS}
          busy={busy}
          addLabel="Fotos hinzufügen"
          onAdd={() => {
            warmUpCamera();
            setSheet(true);
          }}
          onRemove={(key) =>
            void removeQueuePhoto(db, Number(key.slice(key.lastIndexOf(':') + 1))).then((row) => {
              if (!row) return;
              photoUndo.removed(() => restoreQueuePhoto(db, row));
            })
          }
        >
          {busy && <AnalyzingOverlay />}
        </PhotoStrip>
        {photosChanged && !busy && (
          <p className="text-sm text-muted-foreground text-pretty">
            {fresh.length === 0
              ? 'Fotos geändert, noch nicht neu analysiert'
              : `${fresh.length === 1 ? '1 Foto' : `${fresh.length} Fotos`} noch nicht analysiert`}
          </p>
        )}
      </div>
      {sheet && (
        <PhotoCaptureSheet
          title="Fotos hinzufügen"
          max={MAX_ANALYSIS_PHOTOS - photoIds.length}
          preset={IMAGE_PRESETS.analysis}
          footerLabel={addLabel}
          hint={`Bis zu ${MAX_ANALYSIS_PHOTOS} Fotos insgesamt`}
          onSubmit={(blobs) => {
            setSheet(false);
            void runPhotoJob(photosKey, async () => {
              await addQueuePhotos(db, item.localId!, blobs);
            }).catch((e) => notify.error(errorMessage(e)));
          }}
          onClose={() => setSheet(false)}
        />
      )}
      <div className={cn('grid', busy && BUSY)} aria-busy={busy || undefined}>
        {result.notes && (
          <Callout className="mb-4" icon={<IconAi className="text-muted-foreground" />}>
            {result.notes}
          </Callout>
        )}
        {/* A failed analysis, not an emptied list: removing the last row leaves the list empty, nothing else. */}
        {result.items.length === 0 && rows.length === 0 && (
          <EmptyState title="Kein Essen erkannt">
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                disabled={busy || (photos?.length ?? 0) >= MAX_ANALYSIS_PHOTOS}
                onClick={() => {
                  warmUpCamera();
                  setSheet(true);
                }}
              >
                {hasCamera ? <IconCamera aria-hidden /> : <IconLibrary aria-hidden />}
                {hasCamera ? 'Neues Foto' : 'Aus Mediathek'}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => document.getElementById('review-hint')?.focus()}
              >
                <IconEdit aria-hidden /> Hinweis ergänzen
              </Button>
            </div>
          </EmptyState>
        )}
        <HintField
          id="review-hint"
          label={item.textOnly ? 'Beschreibung der Mahlzeit' : 'Hinweis für die Analyse'}
          className="mb-4"
          value={hint}
          disabled={busy}
          onChange={(text) => {
            setHint(text);
            void db.aiQueue.update(item.localId!, { text });
          }}
          placeholder="z. B. „mit Butter gebraten“, „halbe Portion“, „250 g Hähnchen“…"
        />
        {rows.map((r) => (
          <ReviewRow
            key={r.key}
            row={r}
            targets={targets}
            usage={usage}
            onPreview={(patch) => preview(r.key, patch)}
            onChange={(patch) => update(r.key, patch)}
            onRemove={() => ingredients.remove(rows.indexOf(r), r.name)}
            onSearch={() => void searchIngredient(r)}
            swipe={swipe.reviewRow(
              item.localId!,
              r,
              r.candidates.find((c) => c.id === r.foodId),
            )}
          />
        ))}
        {fatMissing && (
          <ActionChips
            label="Bratfett ergänzen"
            className="mb-4"
            items={FAT_OPTIONS.map((opt) => ({
              label: opt.label,
              icon: <IconAdd aria-hidden />,
              onClick: () => void addFat(opt),
            }))}
          >
            Kein Bratfett dabei?
          </ActionChips>
        )}
        <DashedAddButton className="mb-4" onClick={() => void searchIngredient()}>
          Zutat hinzufügen
        </DashedAddButton>

        <Section>
          <SectionBody>
            {rows.some((r) => (scaleBase[r.key] ?? 0) > 0) && (
              <TotalAmount
                id="result-scale"
                scale={scale}
                baseGrams={rows.reduce((s, r) => s + Math.max(0, scaleBase[r.key] ?? 0), 0)}
                label="Gegessen gesamt"
                onCommit={(f) => {
                  setScale(f);
                  commit(scaleDraft(draft, scaleBase, f));
                }}
              />
            )}
            {/* The sums go with the last ingredient (as in the editors). */}
            {rows.length > 0 && <NutrientBreakdown title="Summe" nutrients={totals} targets={targets} />}
            <Footnote>
              Modell {result.model} · {result.usage.inputTokens + result.usage.outputTokens} Tokens · ≈{' '}
              {result.usage.costUsd.toLocaleString('de-DE', {
                style: 'currency',
                currency: 'USD',
                maximumFractionDigits: 3,
              })}
            </Footnote>
          </SectionBody>
        </Section>
      </div>
      <ReanalyzeDialog open={askRedo} onOpenChange={setAskRedo} onConfirm={() => void redo()} />
      {amountCheck.dialog}
    </Page>
  );
}

/**
 * Whether the review's ingredients are its saved meal (plan 2026-12-koepfe-ein-menue, H2): as stored by
 * "Als Meal speichern" (`aiMealItems`), the same parts in one proportion (`itemsMatchSaved`).
 */
export function reviewMatchesMeal(items: AiItem[], meal: Pick<Meal, 'items'>): boolean {
  return itemsMatchSaved(aiMealItems(items), meal.items);
}

/**
 * The form's draft with the candidates (and the chosen food) of every row whose candidates changed in the
 * stored draft `stored` (a pin that saved an own food for an estimate, or its undo); null when none did.
 */
export function takeCandidates(form: AiDraft, stored: AiDraft): AiDraft | null {
  const ids = (row: AiDraftRow) => row.candidates.map((c) => c.id).join(' ');
  let changed = false;
  const rows = form.rows.map((row) => {
    const other = stored.rows.find((r) => r.key === row.key);
    if (!other || ids(other) === ids(row)) return row;
    changed = true;
    return { ...row, candidates: other.candidates, foodId: other.foodId };
  });
  return changed ? { ...form, rows } : null;
}

/**
 * One ingredient of the review: name, confidence, kcal and remove in the head, the database choice,
 * then the amount editor (grams or a portion of the food). Slider ticks only preview (`onPreview`);
 * letting go, typing and choosing save.
 */
function ReviewRow({
  row: r,
  targets,
  usage,
  onPreview,
  onChange,
  onRemove,
  onSearch,
  swipe,
}: {
  row: AiDraftRow;
  targets: ResolvedTargets;
  /** How often each food was logged (candidates say "3× eingetragen"). */
  usage: FoodUsage | undefined;
  onPreview: (patch: Partial<AiDraftRow>) => void;
  onChange: (patch: Partial<AiDraftRow>) => void;
  onRemove: () => void;
  onSearch: () => void;
  /** Copy, pin and the pin mark of the head (`useRowSwipe().reviewRow`). */
  swipe?: RowSwipe;
}) {
  const food = r.candidates.find((c) => c.id === r.foodId);
  const kcal = food && r.grams ? (get(food.nutrients, N.kcal) * r.grams) / 100 : 0;
  const db = useDb();
  const own = useLiveQuery(async () => (food ? userPortions(db, food.id) : []), [db, food?.id]);
  const unit = food?.unit ?? 'g';
  const base = basePortion(unit);
  const portion = r.portion && r.portion.grams > 0 ? r.portion : base;
  const amount: Amount = {
    portion,
    quantity: r.grams === null ? null : Math.round((r.grams / portion.grams) * 100) / 100,
  };
  const portions = editorPortions(unit, food ? portionsFor(food, own ?? []) : [], portion);
  /** Grams stay the amount of the row; the unit only changes how it is set. */
  const rowAmount = (a: Amount): Partial<AiDraftRow> => ({
    portion: isBasePortion(a.portion) ? null : a.portion,
    grams: a.quantity === null ? null : Math.round(a.quantity * a.portion.grams * 100) / 100,
  });
  const eaten = (id: string) => {
    const n = usage?.get(id)?.count ?? 0;
    return n > 0 ? ` · ${fmt0(n)}× eingetragen` : '';
  };
  return (
    <IngredientCard
      name={r.name}
      kcal={kcal}
      onRemove={onRemove}
      {...swipe}
      badge={
        r.confidence ? (
          <Badge variant={r.confidence === 'low' ? 'warn' : 'secondary'}>
            KI: {CONFIDENCE[r.confidence]}
          </Badge>
        ) : (
          <Badge variant="secondary">von dir hinzugefügt</Badge>
        )
      }
    >
      {r.candidates.length > 1 ? (
        <Field label="Lebensmittel aus der Datenbank">
          {(labelId) => (
            // Another food may not have the chosen portion: back to grams, same amount.
            <Select value={r.foodId ?? ''} onValueChange={(v) => onChange({ foodId: v, portion: null })}>
              <SelectTrigger
                id={`cand-${r.key}`}
                aria-labelledby={labelId}
                size="multiline"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {r.candidates.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.brand ? ` (${c.brand})` : ''} · {fmt0(get(c.nutrients, N.kcal))} kcal/100 g
                    {eaten(c.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      ) : food?.estimated ? (
        <p className="text-sm text-muted-foreground">
          Nicht in der Datenbank: Nährwerte von der KI geschätzt ({fmt0(get(food.nutrients, N.kcal))} kcal/100
          g).{' '}
          <TextLink inline onClick={onSearch}>
            Selbst suchen
          </TextLink>
        </p>
      ) : r.candidates.length === 1 ? (
        <p className="text-sm text-muted-foreground">
          {r.candidates[0]!.name}
          {r.candidates[0]!.brand ? ` (${r.candidates[0]!.brand})` : ''} ·{' '}
          {fmt0(get(r.candidates[0]!.nutrients, N.kcal))} kcal/100 g{eaten(r.candidates[0]!.id)}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Kein passendes Lebensmittel gefunden, wird nicht eingetragen.{' '}
          <TextLink inline onClick={onSearch}>
            Selbst suchen
          </TextLink>
        </p>
      )}
      <AmountEditor
        name={r.name}
        unit={unit}
        portions={portions}
        value={amount}
        onChange={(a) => onPreview(rowAmount(a))}
        onCommit={(a) => onChange(rowAmount(a))}
      />
      {food && r.grams ? (
        <NutrientsDisclosure
          title={entryAmountLabel({
            source: 'ai',
            grams: r.grams,
            portionLabel: amount.portion.label,
            portionGrams: amount.portion.grams,
            quantity: amount.quantity ?? 0,
          })}
          nutrients={scaleNutrients(food.nutrients, r.grams)}
          targets={targets}
        />
      ) : null}
    </IngredientCard>
  );
}
