import {
  MAX_ANALYSIS_PHOTOS,
  mealRawGrams,
  groupPicture,
  sumNutrients,
  type FoodEntry,
  type MealItem,
} from '@ft/shared';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { DashedAddButton } from '@/components/tappable';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged, notifySaved } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DiscardDialog } from '@/components/DiscardDialog';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { ReanalyzeDialog } from '@/components/ReanalyzeDialog';
import { NameTitle } from '@/components/NameTitle';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section, SectionBody } from '@/components/Page';
import { ConflictBanner } from '@/components/ConflictBanner';
import { TotalAmount } from '@/components/TotalAmount';
import { Button } from '@/components/ui/button';
import { NotFoundPage } from '@/components/NotFoundPage';
import { addedPhotoId, readDraftPhotos } from '@/db/draftPhotos';
import {
  amountChange,
  changesAmount,
  clearGroupDraft,
  draftFromEntries,
  groupVersion,
  isGroupDraftStale,
  groupDraftFromAnalysis,
  groupMatchesMeal,
  groupDraftPhotosKey,
  groupEntries,
  groupName,
  isGroupDirty,
  readGroupDraft,
  saveGroupAsMeal,
  saveGroupDraft,
  writeGroupDraft,
  withGroupDraftFollowing,
  type GroupDraft,
  type GroupDraftItem,
} from '@/db/groupDraft';
import { mealIdOf, readDay, type MealPick } from '@/db/diaryMeals';
import { loadPhoto } from '@/db/photos';
import { groupPin } from '@/db/pins';
import { analysisError } from '@/features/ai/analysisError';
import { analyzePhotos } from '@/features/ai/queue';
import { MealItemCard, scaleItems } from '@/features/meals/IngredientCard';
import { rememberFood } from '@/foods/foodService';
import { useDayTargets } from '@/hooks/data';
import { useLeaveBlocker, type LeaveTarget } from '@/hooks/useLeaveGuard';
import { useAfterPhoto } from '@/hooks/useAfterPhoto';
import { usePhotoUndo } from '@/hooks/usePhotoUndo';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { restoreInto, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { endpoints } from '@/lib/api';
import { fmtGrams, fmtKcal } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { rememberIntoStart } from '@/lib/into';
import { useTellDirty } from '@/lib/phoneWindow';
import { cn } from '@/lib/utils';
import { GroupPhotos } from './GroupPhotos';
import { removeEntriesWithUndo } from './mealActions';
import { moveRowWithUndo } from './moveRow';
import { useGroupPhotos } from './useGroupPhotos';

/** The form under a running analysis: visible, but locked. */
const BUSY = 'pointer-events-none opacity-45 saturate-50 select-none';

interface GroupData {
  entries: FoodEntry[];
  /** The name the diary row shows (own name, else the saved meal's). */
  name: string;
  /** Saved meal the group was logged from (also a deleted one), for the photo and "Als Meal speichern". */
  meal: { id: string; name: string; photoId: string | null; deleted: boolean; items: MealItem[] } | null;
}

/**
 * Editor of one diary group (entries logged together from a saved meal or an AI analysis), opened
 * by tapping its row in the diary: name (a tap on the title, `NameTitle`), amounts per ingredient and in
 * total, remove and add ingredients. Photos can be added (saved with the draft, then on every entry of the
 * group); every group can be analysed from the head's ⋯: with photos "Neu analysieren" (all of them, with
 * an optional hint), without "Analysieren" (opens the photo sheet and analyses what it took). The result
 * replaces the ingredients of the draft. It changes only these diary entries, never the saved meal. Nothing is written until
 * "Änderungen übernehmen"; the draft lives in `kv` (see `db/groupDraft.ts`) and leaving with changes
 * asks first. The save items (`saveItems`) keep what the editor shows as a saved meal (updating the meal
 * the group came from, also when only a photo was added, or a new one with a name) and attach the entries to
 * it; an update that changes the total amount of the meal asks first (`changesAmount`). "Wiederherstellen"
 * brings back the logged ingredients removed in the draft. The head's `HeaderMealPicker` shows the diary meal the
 * group is in; a pick moves the whole group at once (`moveRowWithUndo`, as a drag of its row).
 */
export function DiaryGroupPage() {
  const { groupId } = useParams({ from: '/authed/diary-group/$groupId' });
  const { date } = useSearch({ from: '/authed/diary-group/$groupId' });
  const db = useDb();
  const data = useLiveQuery(async (): Promise<GroupData> => {
    const entries = await groupEntries(db, groupId, date);
    const mealId = entries[0]?.mealId;
    const meal = mealId ? await db.meals.get(mealId) : undefined;
    return {
      entries,
      name: await groupName(db, entries),
      meal: meal
        ? {
            id: meal.id,
            name: meal.name,
            photoId: meal.photoId ?? null,
            deleted: meal.deleted,
            items: meal.items,
          }
        : null,
    };
  }, [db, groupId, date]);
  const draft = useLiveQuery(() => readGroupDraft(db, groupId), [db, groupId]);
  const draftPhotoCount = useLiveQuery(
    async () => (await readDraftPhotos(db, groupDraftPhotosKey(groupId))).length,
    [db, groupId],
  );
  // The entries changed since the draft started (another device). A draft without own changes is just
  // old and dropped; one with changes gets the conflict banner in the form.
  const entries = data?.entries ?? [];
  const stale = !!draft && entries.length > 0 && isGroupDraftStale(draft, entries);
  const conflict =
    stale && (isGroupDirty(draft, entries, data!.name, data!.meal) || (draftPhotoCount ?? 0) > 0);
  useEffect(() => {
    if (stale && !conflict && draftPhotoCount !== undefined) void clearGroupDraft(db, groupId);
  }, [stale, conflict, draftPhotoCount, db, groupId]);

  // Mount only once both answered, or the form would start from the entries and miss the draft.
  // Read from the device: nothing while it reads.
  if (data === undefined || draft === undefined || draftPhotoCount === undefined) return null;
  if (data.entries.length === 0) return <NotFoundPage title="Eintrag" what="Eintrag nicht gefunden" />;
  if (stale && !conflict) return null;
  return (
    <DiaryGroupForm
      // Without a draft the form follows the entries; with one it keeps its base until the person decides.
      key={`${groupId}:${draft ? (draft.baseUpdatedAt ?? 'draft') : groupVersion(data.entries)}`}
      data={data}
      initial={draft ?? draftFromEntries(data.entries, data.name)}
      conflict={
        conflict
          ? {
              reload: () => void clearGroupDraft(db, groupId),
              keep: () => void writeGroupDraft(db, { ...draft, baseUpdatedAt: groupVersion(data.entries) }),
            }
          : null
      }
    />
  );
}

function DiaryGroupForm({
  data,
  initial,
  conflict,
}: {
  data: GroupData;
  initial: GroupDraft;
  conflict: { reload: () => void; keep: () => void } | null;
}) {
  const { entries, meal } = data;
  const first = entries[0]!;
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  /** Write-through: local state for smooth typing, the `kv` draft for surviving navigation. */
  const commit = (next: GroupDraft) => {
    setDraft(next);
    void writeGroupDraft(db, next);
  };
  // "Gesamtmenge" scales the amounts of the last manual change (`scaleBase`), like the meal editor.
  const [scale, setScale] = useState(1);
  const [scaleBase, setScaleBase] = useState<GroupDraftItem[]>(initial.items);
  const commitItems = (items: GroupDraftItem[]) => {
    commit({ ...draft, items });
    setScale(1);
    setScaleBase(items);
  };
  // The trash of an ingredient: gone at once, "Rückgängig" puts it back at its place.
  const ingredients = useRemoveWithUndo<GroupDraftItem>(draft.items, commitItems);
  // While the slider is dragged only the screen follows; the draft is written when it is let go.
  // What the group shows (`groupPicture`: its own photos, or its saved meal's standing in), then the new
  // ones. Saved photos removed in the editor wait in the draft like the added ones.
  const photos = useGroupPhotos(groupDraftPhotosKey(draft.groupId), groupPicture(first, meal).ids, draft);
  const { stored, count: photoCount } = photos;
  const photoUndo = usePhotoUndo(photoCount >= MAX_ANALYSIS_PHOTOS);
  const dirty = isGroupDirty(draft, entries, data.name, meal) || photos.added.length > 0 || photos.coming;
  useTellDirty(dirty);
  // The last ingredient can be removed: the group is not deleted by that (its trash does it), the actions
  // that need an ingredient wait.
  const hasItems = draft.items.length > 0;
  const into = `group:${draft.groupId}`;
  // The way through the ingredient search keeps the draft, so it does not count as leaving.
  const { blocker, leave } = useLeaveBlocker(
    useCallback(
      (next: LeaveTarget) =>
        dirty && !(next.pathname === '/add' && (next.search as { into?: string }).into === into),
      [dirty, into],
    ),
  );

  const name = draft.name.trim() || data.name;
  const totals = sumNutrients(draft.items.map((i) => i.nutrients));
  const targets = useDayTargets(draft.date);
  const back = () => void navigate({ to: '/', search: { date: draft.date }, ignoreBlocker: true });

  async function saveNow(): Promise<boolean> {
    photoUndo.dismiss();
    const change = await saveGroupDraft(db, draft);
    if (!change) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return false;
    }
    notifyChanged(db, `„${name}“`, change);
    return true;
  }
  const save = useAfterPhoto(photos.draftKey, saveNow, false);

  const { busy: saving, run, active } = useSubmitting();
  // The header pin (D11): the group's saved meal, or saving the group as one (as the row's swipe).
  const pinIndex = usePinIndex();
  const pin = usePinAction(pinIndex)(groupPin(entries, meal ?? undefined, data.name));
  // The ingredient cards copy and pin their food (an estimate by saving an own food for its entry).
  const swipe = useRowSwipe(pinIndex);
  /** Taking over the changes closes the editor (back to the diary or the diary meal page). */
  async function saveAndClose() {
    if (!(await save())) return;
    leave();
    ingredients.dismiss();
    goBackOr(router.history, 1, back);
  }

  /** The live saved meal the group is attached to (its save icon updates it), else null. */
  const savedMeal = first.mealId && meal && !meal.deleted ? { name: meal.name } : null;
  /** Same parts in one proportion: an update leaves the ingredients of the saved meal alone (H2). */
  const sameItems = !!savedMeal && groupMatchesMeal(draft, meal!);
  /** Then only a photo added to the group is left to take over; without one nothing to save or update. */
  const isSaved =
    sameItems &&
    photos.added.length === 0 &&
    !photos.coming &&
    addedPhotoId(stored, draft.groupId, meal!) === null;
  /** The total amount an update would change by much (a portion was logged, not the whole meal), else null. */
  const change = savedMeal && !sameItems && hasItems ? amountChange(draft.items, meal!.items) : null;
  const amount = change && changesAmount(change) ? change : null;
  const [asking, setAsking] = useState(false);
  // An undo in a toast can take the difference back under the open question: it goes with it.
  if (asking && !amount) setAsking(false);
  const fmtAmount = amount?.unit === 'kcal' ? fmtKcal : fmtGrams;
  /** The save items: the draft becomes a saved meal, the entries take it over; then the editor closes. */
  async function saveAsMealNow(mealName: string, mode: 'new' | 'update') {
    photoUndo.dismiss();
    const saved = await saveGroupAsMeal(db, draft, { mode, name: mealName });
    if (!saved) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return;
    }
    // An update of a meal deleted meanwhile made a new one: said like "Als neues Meal speichern".
    if (saved.mealId === first.mealId) notifySaved(db, mealName, saved.change);
    else notify.success(`„${mealName}“ gespeichert`);
    leave();
    ingredients.dismiss();
    goBackOr(router.history, 1, back);
  }
  const saveAsMeal = useAfterPhoto(photos.draftKey, saveAsMealNow, undefined);

  /**
   * "Wiederherstellen": every logged ingredient removed in the draft since the last "Änderungen übernehmen"
   * comes back as it was logged, at its place; the kept ones stay as they are. Not after an analysis
   * replaced the ingredients (they are no removals then).
   */
  const logged = draftFromEntries(entries, data.name).items;
  const replaced = !!draft.aiAnalysisId && draft.aiAnalysisId !== first.aiAnalysisId;
  const removedCount = replaced
    ? 0
    : logged.filter((l) => !draft.items.some((i) => i.entryId === l.entryId)).length;
  function restoreRemoved() {
    ingredients.restore(
      restoreInto(draft.items, logged, (i) => i.entryId),
      'Zutaten wiederhergestellt',
      (i) => i.entryId ?? i,
    );
  }

  /**
   * The head's picker: the whole group into the picked meal of its day or a new one, at once and with
   * "Rückgängig" (as a drag of its row between meal cards); the draft follows and stays as it is.
   */
  async function moveTo(pick: MealPick) {
    if (pick.dm === mealIdOf(first)) return;
    const meal = pick.dm === 'new' ? null : (await readDay(db, first.date)).find((m) => m.id === pick.dm);
    if (meal === undefined) return;
    await moveRowWithUndo(
      db,
      first.date,
      { ids: entries.map((e) => e.id), name: data.name },
      meal ? { meal } : { newMeal: true, name: pick.name },
      (change) => withGroupDraftFollowing(db, draft.groupId, first.date, change),
    );
  }

  async function remove() {
    photoUndo.dismiss();
    await clearGroupDraft(db, draft.groupId);
    ingredients.dismiss();
    await removeEntriesWithUndo(db, entries, `„${data.name}“ gelöscht`);
    leave();
    goBackOr(router.history, 1, back);
  }

  const [busy, setBusy] = useState(false);

  // The hint the group's analysis was made with, fetched ahead so the dialog opens with it (best
  // effort, online only); null until the person or the server filled it.
  const [hint, setHint] = useState<string | null>(null);
  const analysisId = stored.length ? first.aiAnalysisId : null;
  useEffect(() => {
    if (!analysisId) return;
    let alive = true;
    void endpoints.aiHint(analysisId).then(
      ({ text }) => alive && setHint((now) => now ?? text),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [analysisId]);

  // The page was left while a re-analysis ran: its result must not replace the draft from the diary.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /**
   * "Neu analysieren" (the group has photos) and "Analysieren" (it has none: the photos just taken in the
   * sheet, which also go into the draft): one Claude call through the server's budget (`aiGate`); the
   * result replaces the ingredients of the draft only (H3). A timeout is never repeated by itself (the
   * call may have been processed and paid for): the person decides.
   */
  async function analyse(taken: readonly Blob[] = []) {
    if ((photoCount === 0 && taken.length === 0) || busy) return;
    const word = taken.length ? 'Analysieren' : 'Neu analysieren';
    setBusy(true);
    // It runs without the removed photos, and its result is written on the draft as it is now.
    photoUndo.dismiss();
    try {
      const fetchFn = (path: string, init?: RequestInit) =>
        fetch(path, { credentials: 'same-origin', ...init });
      // A photo that cannot be loaded (deleted, another device offline) is left out.
      const loaded = await Promise.all(stored.map((id) => loadPhoto(db, id, fetchFn).catch(() => null)));
      const sent = [...loaded.filter((b) => b !== null), ...photos.added.map((p) => p.blob), ...taken];
      if (sent.length === 0) {
        notify.error('Foto nicht mehr vorhanden');
        return;
      }
      const result = await analyzePhotos(sent, hint ?? '');
      if (!alive.current) return;
      const next = groupDraftFromAnalysis(draft, result, Boolean(first.mealId));
      if (!next) {
        notify.error('Kein Essen erkannt', { description: result.notes ?? undefined });
        return;
      }
      // The analysis replaced the ingredients: an older removal has no place to go back to.
      ingredients.dismiss();
      commit(next.draft);
      setScale(1);
      setScaleBase(next.draft.items);
      for (const food of next.foods) if (!food.estimated) await rememberFood(db, food);
      notify.success('Analyse fertig');
    } catch (e) {
      notify.error(analysisError(e, word));
    } finally {
      setBusy(false);
    }
  }

  function addIngredient() {
    rememberIntoStart(router.history);
    void navigate({ to: '/add', search: { date: draft.date, meal: first.meal, into } });
  }

  return (
    <Page
      title="Eintrag bearbeiten"
      docTitle={name}
      back="/"
      withTabBar={false}
      actions={
        <>
          {/* The diary meal the group is in; a pick moves the whole group there (H7). */}
          <HeaderMealPicker
            date={first.date}
            meal={first.meal}
            dm={mealIdOf(first)}
            disabled={busy || saving}
            onChange={(pick) => void run(() => moveTo(pick), 'move')}
          />
          <HeadMenu
            label={`Aktionen für ${name}`}
            size="page"
            items={[
              // Always there (H3): without photos "Analysieren" opens the photo sheet and analyses what it took.
              photoCount === 0 && {
                kind: 'refresh',
                label: 'Analysieren',
                disabled: busy,
                onSelect: () => photos.openSheet('analyse'),
              },
              photoCount > 0 && {
                kind: 'refresh',
                label: 'Neu analysieren',
                disabled: busy,
                dialog: (state) => (
                  <ReanalyzeDialog
                    {...state}
                    hint={{ value: hint ?? '', onChange: setHint }}
                    onConfirm={() => {
                      state.onOpenChange(false);
                      void analyse();
                    }}
                  />
                ),
              },
              removedCount > 0 && {
                kind: 'restore',
                label: 'Wiederherstellen',
                disabled: busy || saving,
                onSelect: restoreRemoved,
              },
              // The save rule of every page (B): update and save as new, one, or none while it equals its meal.
              {
                kind: 'save',
                save: {
                  thing: 'Meal',
                  saved: savedMeal,
                  equal: isSaved,
                  defaultName: name,
                  disabled: !hasItems || busy || saving,
                  onUpdate: () => (amount ? setAsking(true) : saveAsMeal(savedMeal!.name, 'update')),
                  onSaveNew: (mealName) => saveAsMeal(mealName, 'new'),
                },
              },
              pin && { kind: 'pin', pin },
              {
                kind: 'destructive',
                label: 'Eintrag löschen',
                disabled: busy || saving,
                onSelect: remove,
              },
            ]}
          />
        </>
      }
      footer={
        <Button
          size="lg"
          disabled={!dirty || !hasItems || busy || saving}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Änderungen übernehmen
        </Button>
      }
    >
      {/* The group's name: a tap renames the draft (written with "Änderungen übernehmen"), as the
          package page. */}
      <NameTitle
        name={name}
        empty={data.name}
        maxLength={120}
        onRename={(next) => commit({ ...draft, name: next })}
      />
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <GroupPhotos
        photos={photos}
        name={name}
        busy={busy}
        overlay={busy && <AnalyzingOverlay />}
        onRemoveStored={(id) => commit({ ...draft, removedPhotoIds: [...(draft.removedPhotoIds ?? []), id] })}
        onRestoreStored={(id) =>
          commit({ ...draft, removedPhotoIds: draft.removedPhotoIds?.filter((x) => x !== id) })
        }
        undo={photoUndo}
        onAnalyse={(taken) => void analyse(taken)}
      />
      <div className={cn(busy && BUSY)} aria-busy={busy || undefined}>
        {draft.items.map((item, i) => (
          <MealItemCard
            key={item.entryId ?? `new-${i}`}
            item={item}
            targets={targets}
            onChange={(next: MealItem) =>
              setDraft({
                ...draft,
                items: draft.items.map((it, j) => (j === i ? { ...next, entryId: it.entryId } : it)),
              })
            }
            onCommit={(next: MealItem) =>
              commitItems(draft.items.map((it, j) => (j === i ? { ...next, entryId: it.entryId } : it)))
            }
            onRemove={() => ingredients.remove(i, item.name)}
            swipe={swipe.item(item, item.entryId)}
          />
        ))}
        <DashedAddButton className="mb-4" onClick={addIngredient}>
          Zutat hinzufügen
        </DashedAddButton>
        {/* The sums of the ingredients go with the last one (as in the meal editor). */}
        {hasItems && (
          <Section>
            <SectionBody>
              <TotalAmount
                id="group-scale"
                scale={scale}
                baseGrams={mealRawGrams(scaleBase)}
                label="Gegessen gesamt"
                onCommit={(f) => {
                  setScale(f);
                  commit({ ...draft, items: scaleItems(scaleBase, f) });
                }}
              />
              <NutrientBreakdown title="Summe" nutrients={totals} targets={targets} />
            </SectionBody>
          </Section>
        )}
      </div>
      {amount && (
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          title={`„${savedMeal!.name}“ aktualisieren?`}
          description={`Die Gesamtmenge ändert sich von ${fmtAmount(amount.from)} auf ${fmtAmount(amount.to)}.`}
          confirmLabel="Aktualisieren"
          onConfirm={() => saveAsMeal(savedMeal!.name, 'update')}
        />
      )}
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={data.name}
        apply
        canSave={hasItems}
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={async () => {
          photoUndo.dismiss();
          await clearGroupDraft(db, draft.groupId);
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
