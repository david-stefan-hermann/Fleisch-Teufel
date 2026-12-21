import {
  MAX_ANALYSIS_PHOTOS,
  mealRawGrams,
  groupPicture,
  sumNutrients,
  targetsForDate,
  type FoodEntry,
  type MealItem,
} from '@ft/shared';
import {
  useBlocker,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
  type ShouldBlockFn,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconCamera } from '@/components/icons';
import { DashedAddButton } from '@/components/tappable';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { DiscardDialog } from '@/components/DiscardDialog';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { PhotoStrip } from '@/components/PhotoStrip';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { ReanalyzeDialog } from '@/components/ReanalyzeDialog';
import { NameTitle } from '@/components/NameTitle';
import { warmUpCamera } from '@/components/cameraWarmup';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section, SectionBody } from '@/components/Page';
import { ConflictBanner } from '@/components/ConflictBanner';
import { TotalAmount } from '@/components/TotalAmount';
import { Button } from '@/components/ui/button';
import { NotFoundPage } from '@/components/NotFoundPage';
import {
  addGroupDraftPhotos,
  clearGroupDraft,
  draftFromEntries,
  groupVersion,
  isGroupDraftStale,
  groupDraftFromAnalysis,
  groupMatchesMeal,
  groupEntries,
  groupName,
  isGroupDirty,
  readGroupDraft,
  readGroupDraftPhotos,
  removeGroupDraftPhoto,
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
import { IMAGE_PRESETS } from '@/features/ai/image';
import { analyzePhotos } from '@/features/ai/queue';
import { MealItemCard, scaleItems } from '@/features/meals/IngredientCard';
import { rememberFood } from '@/foods/foodService';
import { useGoals } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { restoreInto, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { endpoints, errorMessage, OfflineError, TimeoutError } from '@/lib/api';
import { goBackOr } from '@/lib/history';
import { rememberIntoStart } from '@/lib/into';
import { cn } from '@/lib/utils';
import { removeEntriesWithUndo } from './MealCard';
import { moveRowWithUndo } from './moveRow';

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
 * the group came from at once, or a new one with a name) and attach the entries to it. "Wiederherstellen"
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
    async () => (await readGroupDraftPhotos(db, groupId)).length,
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
  const goals = useGoals();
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
  // Photos taken in this editor, saved with the draft (blobs built once per read, stable keys by `at`).
  const draftPhotos =
    useLiveQuery(
      async () =>
        (await readGroupDraftPhotos(db, draft.groupId)).map((p) => ({
          at: p.at,
          blob: new Blob([p.bytes], { type: p.type }),
        })),
      [db, draft.groupId],
    ) ?? [];
  const dirty = isGroupDirty(draft, entries, data.name, meal) || draftPhotos.length > 0;
  // The last ingredient can be removed: the group is not deleted by that (its trash does it), the actions
  // that need an ingredient wait.
  const hasItems = draft.items.length > 0;
  const into = `group:${draft.groupId}`;
  // Set right before leaving after a save or delete: the entries still show the old state then.
  const leaving = useRef(false);
  // The way through the ingredient search keeps the draft, so it does not count as leaving.
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ next }) =>
      !leaving.current &&
      dirty &&
      !(next.pathname === '/add' && (next.search as { into?: string }).into === into),
    [dirty, into],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });

  const name = draft.name.trim() || data.name;
  const totals = sumNutrients(draft.items.map((i) => i.nutrients));
  const targets = targetsForDate(goals ?? [], draft.date);
  // What the group shows (`groupPicture`: its own photos, or its saved meal's standing in), then the new
  // ones. Saved photos removed in the editor wait in the draft like the added ones.
  const removedPhotos = new Set(draft.removedPhotoIds ?? []);
  const stored = groupPicture(first, meal).ids.filter((id) => !removedPhotos.has(id));
  const photoCount = stored.length + draftPhotos.length;
  // The photo sheet adds photos to the draft (`add`), or takes the photos "Analysieren" looks at (`analyse`).
  const [sheet, setSheet] = useState<'add' | 'analyse' | null>(null);
  function openSheet(mode: 'add' | 'analyse' = 'add') {
    warmUpCamera();
    setSheet(mode);
  }
  const back = () => void navigate({ to: '/', search: { date: draft.date }, ignoreBlocker: true });

  async function save(): Promise<boolean> {
    const ok = await saveGroupDraft(db, draft);
    if (!ok) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return false;
    }
    notify.success('Änderungen übernommen');
    return true;
  }

  const { busy: saving, run, active } = useSubmitting();
  // The header pin (D11): the group's saved meal, or saving the group as one (as the row's swipe).
  const pinIndex = usePinIndex();
  const pin = usePinAction(pinIndex)(groupPin(entries, meal ?? undefined, data.name));
  // The ingredient cards copy and pin their food (an estimate by saving an own food for its entry).
  const swipe = useRowSwipe(pinIndex);
  /** Taking over the changes closes the editor (back to the diary or the diary meal page). */
  async function saveAndClose() {
    if (!(await save())) return;
    leaving.current = true;
    ingredients.dismiss();
    goBackOr(router.history, 1, back);
  }

  /** The live saved meal the group is attached to (its save icon updates it), else null. */
  const savedMeal = first.mealId && meal && !meal.deleted ? { name: meal.name } : null;
  /** The group is its saved meal (same parts, one proportion): nothing to save or update (H2). */
  const isSaved = !!savedMeal && !!meal && groupMatchesMeal(draft, meal);
  /** The save items: the draft becomes a saved meal, the entries take it over; then the editor closes. */
  async function saveAsMeal(mealName: string, mode: 'new' | 'update') {
    const mealId = await saveGroupAsMeal(db, draft, { mode, name: mealName });
    if (mealId === null) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return;
    }
    notify.success(`„${mealName}“ gespeichert`);
    leaving.current = true;
    ingredients.dismiss();
    goBackOr(router.history, 1, back);
  }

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
    await clearGroupDraft(db, draft.groupId);
    ingredients.dismiss();
    await removeEntriesWithUndo(db, entries, `„${data.name}“ gelöscht`);
    leaving.current = true;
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
    try {
      const fetchFn = (path: string, init?: RequestInit) =>
        fetch(path, { credentials: 'same-origin', ...init });
      // A photo that cannot be loaded (deleted, another device offline) is left out.
      const loaded = await Promise.all(stored.map((id) => loadPhoto(db, id, fetchFn).catch(() => null)));
      const photos = [...loaded.filter((b) => b !== null), ...draftPhotos.map((p) => p.blob), ...taken];
      if (photos.length === 0) {
        notify.error('Foto nicht mehr vorhanden');
        return;
      }
      const result = await analyzePhotos(photos, hint ?? '');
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
      notify.error(
        e instanceof OfflineError
          ? `Offline. ${word} geht nur mit Verbindung`
          : e instanceof TimeoutError
            ? 'Die Analyse hat zu lange gedauert'
            : errorMessage(e),
      );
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
                onSelect: () => openSheet('analyse'),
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
                  onUpdate: () => saveAsMeal(savedMeal!.name, 'update'),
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
      {photoCount > 0 ? (
        <div className="mb-4">
          <PhotoStrip
            photos={[
              // Every photo the group shows has the X, the saved meal's standing in too.
              ...stored.map((id) => ({ key: id, photoId: id, removable: true })),
              ...draftPhotos.map((p) => ({
                key: `group:${draft.groupId}:${p.at}`,
                blob: p.blob,
                badge: 'Neu',
                removable: true,
              })),
            ]}
            alt={`Foto von ${name}`}
            max={MAX_ANALYSIS_PHOTOS}
            busy={busy}
            addLabel="Foto aufnehmen oder wählen"
            onAdd={() => openSheet()}
            onRemove={(key) => {
              if (key.startsWith('group:'))
                void removeGroupDraftPhoto(db, draft.groupId, Number(key.slice(key.lastIndexOf(':') + 1)));
              else commit({ ...draft, removedPhotoIds: [...removedPhotos, key] });
            }}
          >
            {busy && <AnalyzingOverlay />}
          </PhotoStrip>
        </div>
      ) : (
        <DashedAddButton
          className="mb-4"
          icon={<IconCamera className="size-4 shrink-0" aria-hidden />}
          onClick={() => openSheet()}
        >
          Foto aufnehmen oder wählen
        </DashedAddButton>
      )}
      {sheet && (
        <PhotoCaptureSheet
          title="Foto aufnehmen oder wählen"
          max={MAX_ANALYSIS_PHOTOS - photoCount}
          preset={IMAGE_PRESETS.analysis}
          // "Analysieren" takes the camera flow's word, adding the editor's.
          footerLabel={(n) => {
            const word = sheet === 'analyse' ? 'Analysieren' : 'Hinzufügen';
            return n === 0 ? word : `${word} (${n} ${n === 1 ? 'Foto' : 'Fotos'})`;
          }}
          hint={`Bis zu ${MAX_ANALYSIS_PHOTOS} Fotos insgesamt`}
          onSubmit={(blobs) => {
            const analysing = sheet === 'analyse';
            setSheet(null);
            // The photos join the draft (stored with "Änderungen übernehmen"), the analysis looks at them.
            void addGroupDraftPhotos(db, draft.groupId, blobs);
            if (analysing) void analyse(blobs);
          }}
          onClose={() => setSheet(null)}
        />
      )}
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
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={data.name}
        apply
        canSave={hasItems}
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={async () => {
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
