import { mealRawGrams, targetsForDate, uuidv7, type Meal } from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo } from 'react';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { HeadMenu } from '@/components/HeadMenu';
import { NameTitle } from '@/components/NameTitle';
import { Page } from '@/components/Page';
import { TotalAmount } from '@/components/TotalAmount';
import { Button } from '@/components/ui/button';
import { UsageMeta } from '@/components/UsageSubtitle';
import { mealIdOf } from '@/db/diaryMeals';
import { savedKeyOf, visitSlot } from '@/db/editorDraft';
import {
  isMealLogChanged,
  logMealDraft,
  mealLogDrafts,
  mealLogStart,
  savedItems,
  type KeyedItem,
  type MealLogDraft,
} from '@/db/mealLogDraft';
import { mealPin } from '@/db/pins';
import { mealLogStats } from '@/db/suggestions';
import { useGoals, useToday } from '@/hooks/data';
import { useAfterPhoto, usePhotoComing } from '@/hooks/useAfterPhoto';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import type { LeaveTarget } from '@/hooks/useLeaveGuard';
import { useLogVisit } from '@/hooks/useLogVisit';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { restoreInto, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtGrams } from '@/lib/format';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { prepareFlowTarget, useMealPickInUrl, useReturnToDiary } from '@/lib/logFlow';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { isIngredientSearch, mealSource } from './mealEditorKind';
import { MealParts } from './MealParts';

/** The diary meal the page logs into, from its URL. */
interface LogPlace {
  date: string;
  mealIndex: number;
  dm?: string;
  /** With `dm: 'new'`: the name picked for the new diary meal (`mn`). */
  mealName?: string;
}

/** A page "Meal eintragen", also under another diary meal; without a day the same address is the editor. */
const isLogPage = ({ pathname, search }: { pathname: string; search: object }) => {
  if (!pathname.startsWith('/meals/')) return false;
  const { date, into } = search as { date?: string; into?: string };
  return date !== undefined && into === undefined;
};

/**
 * "Meal eintragen": the meal editor in its second mode (`MealParts`), for this entry only. What is changed here
 * goes into the logged group; the saved meal, its record and the draft of its editor are never touched. The
 * draft (`db/mealLogDraft.ts`) belongs to this visit. The portion ("Gegessen gesamt", a recipe in grams cooked)
 * is no change: leaving with it alone asks nothing.
 *
 * Head: the diary meal it logs into (`HeaderMealPicker`, a pick goes into the URL) and a ⋯ with
 * "Wiederherstellen" while an ingredient of the meal is missing, "Bearbeiten" (the saved meal) and its pin.
 */
export function MealLogEditor({ meal, ...place }: { meal: Meal } & LogPlace) {
  const visit = useLogVisit(mealLogDrafts, isLogPage);
  const kind = useMemo(
    (): EditorKind<Meal, MealLogDraft> => ({
      ...mealSource,
      drafts: mealLogDrafts,
      start: mealLogStart(visit),
      // A chosen portion is lost with the draft too: a meal changed elsewhere asks before it goes.
      isDirty: (draft, m) => draft.factor !== 1 || isMealLogChanged(draft, m),
    }),
    [visit],
  );
  // Above the form: logging drops the draft, and after a change of the meal elsewhere the form then starts anew
  // while the page is still on its way to the diary. A second tap must find the button busy there too.
  const submitting = useSubmitting();
  const editor = useEditorDraft(kind, visitSlot(meal.id, visit), meal);
  if (!editor) return null;
  const { key, ...form } = editor;
  return <MealLogForm key={key} {...form} {...place} kind={kind} submitting={submitting} />;
}

function MealLogForm({
  record: meal,
  initial,
  photo,
  conflict,
  kind,
  submitting,
  date,
  mealIndex,
  dm,
  mealName,
}: EditorFormProps<Meal, MealLogDraft> &
  LogPlace & { kind: EditorKind<Meal, MealLogDraft>; submitting: ReturnType<typeof useSubmitting> }) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const pickMeal = useMealPickInUrl();
  const today = useToday();
  const targets = targetsForDate(useGoals() ?? [], date);
  const stats = useLiveQuery(() => mealLogStats(db, meal.id, date), [db, meal.id, date]);
  const headPin = usePinAction(usePinIndex())(mealPin(meal));
  const { draft, setDraft, commit } = useDraftForm(
    kind,
    () => ({
      ...initial,
      items: initial.items.map((it: KeyedItem) => ({ ...it, key: it.key ?? uuidv7() })),
    }),
    meal,
  );
  const commitItems = (items: KeyedItem[]) => commit({ items });
  const items: KeyedItem[] = draft.items;
  const ingredients = useRemoveWithUndo<KeyedItem>(items, commitItems);
  const saved = savedItems(meal.items);
  const here = new Set(items.map(savedKeyOf));
  const missing = saved.some((it) => !here.has(savedKeyOf(it)));
  const { factor, visit } = draft;
  const name = draft.name.trim() || meal.name;
  const hasItems = items.length > 0;
  const slot = visitSlot(meal.id, visit);
  const into = formatInto({ kind: 'log', mealId: meal.id, visit });

  /** Logs and says so; the entries, or null when the meal is gone or was emptied while a photo was awaited. */
  async function logNow() {
    if (!hasItems) return null;
    const place = await prepareFlowTarget(db, { date, meal: mealIndex, dm, name: mealName });
    const ids = await logMealDraft(db, draft, place);
    if (!ids) {
      notify.error('Das Meal gibt es nicht mehr');
      return null;
    }
    notifyLogged(db, 'foodEntries', ids, `„${name}“`);
    return { rows: ids, mealId: mealIdOf(place) };
  }
  const photoKey = mealLogDrafts.key(slot);
  const coming = usePhotoComing(photoKey);
  const log = useAfterPhoto(photoKey, logNow, null);

  const clear = useCallback(() => mealLogDrafts.clear(db, slot), [db, slot]);
  // The page of another meal is another entry: the changes made here would stay behind without a word.
  const staysHere = useCallback(
    (next: LeaveTarget) => isLogPage(next) && next.pathname === `/meals/${meal.id}`,
    [meal.id],
  );
  const { leave, dialog } = useDraftLeave({
    dirty: isMealLogChanged(draft, meal) || coming,
    isNew: true,
    into,
    searches: isIngredientSearch,
    stays: staysHere,
    clear,
    save: async () => (await log()) !== null,
    onLeave: ingredients.dismiss,
  });
  const { busy, run } = submitting;
  async function logAndClose() {
    const focus = await log();
    if (!focus) return;
    leave();
    ingredients.dismiss();
    await returnToDiary({ date, focus });
  }

  function addIngredient() {
    rememberIntoStart(router.history);
    void navigate({ to: '/add', search: { date, meal: mealIndex, dm, mn: mealName, into } });
  }

  return (
    <Page
      title="Eintragen"
      docTitle={name}
      back
      withTabBar={false}
      actions={
        <>
          <HeaderMealPicker
            date={date}
            meal={mealIndex}
            dm={dm}
            name={mealName}
            disabled={busy}
            onChange={pickMeal}
          />
          <HeadMenu
            label={`Aktionen für ${name}`}
            size="page"
            items={[
              missing && {
                kind: 'restore',
                label: 'Wiederherstellen',
                onSelect: () =>
                  ingredients.restore(
                    restoreInto(items, saved, savedKeyOf),
                    'Zutaten wiederhergestellt',
                    (it) => it.key,
                  ),
              },
              {
                kind: 'edit',
                label: 'Bearbeiten',
                link: { to: '/meals/$mealId', params: { mealId: meal.id }, search: { from: 'log' } },
              },
              headPin && { kind: 'pin', pin: headPin },
            ]}
          />
        </>
      }
      footer={
        <Button size="lg" disabled={!hasItems} busy={busy} onClick={() => void run(logAndClose)}>
          Eintragen
        </Button>
      }
    >
      <NameTitle name={name} empty={meal.name} maxLength={120} onRename={(next) => commit({ name: next })} />
      <UsageMeta stats={stats} today={today} />
      {conflict && <ConflictBanner logging onReload={conflict.reload} onKeep={conflict.keep} />}
      <MealParts
        meal={meal}
        name={name}
        draft={draft}
        drafts={mealLogDrafts}
        slot={slot}
        photo={photo}
        onPhoto={(p) => commit({ photo: p })}
        targets={targets}
        factor={factor}
        onTurn={(change) => setDraft((d) => ({ ...d, items: change(d.items) }))}
        onItems={commitItems}
        onRemove={ingredients.remove}
        onAdd={addIngredient}
        amount={
          <TotalAmount
            id="meal-scale"
            scale={factor}
            // The grams the portion applies to: a recipe's cooked weight (the whole pot), else the ingredients.
            baseGrams={meal.cookedGrams ?? mealRawGrams(items)}
            label={meal.cookedGrams ? 'Gegessen (gekocht)' : 'Gegessen gesamt'}
            hint={meal.cookedGrams ? `Ganzes Rezept ${fmtGrams(meal.cookedGrams)} gekocht` : undefined}
            onCommit={(f) => commit({ factor: f })}
          />
        }
      />
      <DiscardDialog {...dialog} name={name} logging canSave={hasItems} />
    </Page>
  );
}
