import { get, N, quickEntryTitle, type FoodEntry } from '@ft/shared';
import { Navigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page, Section, SectionBody } from '@/components/Page';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { mealIdOf, type MealPick } from '@/db/diaryMeals';
import { Button } from '@/components/ui/button';
import { undoneHere } from '@/db/change';
import { quickEntryText, saveQuickEntry } from '@/db/entries';
import { entryPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useEntryForm } from '@/hooks/useEntryForm';
import { useStoredEntry } from '@/hooks/useStoredEntry';
import { useSubmitting } from '@/hooks/useSubmitting';
import {
  QuickEntryFields,
  quickEntryChanged,
  quickEntryFrom,
  quickEntryValid,
  quickEntryValues,
} from './QuickEntryFields';

/**
 * A quick entry of the diary (values without a food, with the text the person wrote): the same
 * fields as "Eingeben" on the food page, with the full text. Only "Änderungen übernehmen": an entry
 * is not analysed afterwards. New quick entries are made on the food page (`/photo?form=1`); a link
 * without an entry goes there. The head shows the entry's diary meal (`HeaderMealPicker`: a pick moves the
 * entry there on "Änderungen übernehmen") and one ⋯: the pin saves the entry as an own food and pins it
 * (`db/pins.ts`; from then on it is a food entry and opens the food page), then the red delete. Changes not
 * taken over survive the pin: the form stays and "Änderungen übernehmen" writes them into the food entry.
 */
export function QuickAddPage() {
  const { date, meal, dm, mn, entryId } = useSearch({ from: '/authed/quick-add' });
  const db = useDb();
  const entry = useLiveQuery(
    async () => (entryId ? ((await db.foodEntries.get(entryId)) ?? null) : null),
    [db, entryId],
  );
  if (entry === undefined) return null;
  if (!entryId) return <Navigate to="/photo" search={{ date, meal, dm, mn, form: true }} replace />;
  // Like the food page: an unknown or deleted entry is never edited (and so revived).
  if (!entry || entry.deleted) return <NotFoundPage title="Eintrag" what="Eintrag nicht gefunden" />;
  return <QuickEntryEditor key={entry.id} entry={entry} />;
}

function QuickEntryEditor({ entry }: { entry: FoodEntry }) {
  const db = useDb();
  const entryMeal: MealPick = { meal: entry.meal, dm: mealIdOf(entry) };
  const stored = {
    fields: quickEntryFrom({
      text: quickEntryText(entry),
      kcal: get(entry.nutrients, N.kcal),
      protein: entry.nutrients[N.protein] ?? null,
      carbs: entry.nutrients[N.carbs] ?? null,
      fat: entry.nutrients[N.fat] ?? null,
    }),
    dm: entryMeal.dm,
  };
  const [state, setState] = useState(stored.fields);
  const [move, setMove] = useState<MealPick | null>(null);
  const { dirty, conflict } = useStoredEntry({
    stored,
    changed: (than) => (move !== null && move.dm !== than.dm) || quickEntryChanged(state, than.fields),
    adopt: (next) => {
      setState(next.fields);
      setMove(null);
    },
    undone: undoneHere(db, 'foodEntries', entry),
  });
  // Pinned (here or on another device), the entry is a food entry and is edited on its food page. Unless
  // something was not taken over yet: the food page has no fields for it, so this form stays.
  const [stays, setStays] = useState(false);
  if (entry.source !== 'quick' && dirty && !stays) setStays(true);
  const valid = quickEntryValid(state);

  const { busy: saving, run, active } = useSubmitting();
  const pin = usePinAction(usePinIndex())(entryPin(entry));
  const pickMove = (pick: MealPick) =>
    setMove(pick.dm === entryMeal.dm && pick.meal === entryMeal.meal ? null : pick);
  async function save() {
    const values = quickEntryValues(state, entry.meal);
    const change = await saveQuickEntry(db, entry, values, move && { date: entry.date, ...move });
    const text = values.text.trim();
    notifyChanged(db, `„${text ? quickEntryTitle(text) : entry.name}“`, change);
  }
  const { leave, discard } = useEntryForm({
    dirty,
    date: entry.date,
    save,
  });
  async function saveAndClose() {
    if (!valid) return;
    await save();
    leave();
  }

  // No leaving: the editor's blocker is still set when this runs.
  if (entry.source !== 'quick' && !dirty && !stays)
    return <Navigate to="/entry/$entryId" params={{ entryId: entry.id }} replace ignoreBlocker />;

  return (
    <Page
      title="Eintrag bearbeiten"
      back
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!valid || !dirty || saving}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Änderungen übernehmen
        </Button>
      }
      actions={
        <>
          {/* The entry's meal; a pick moves it there on "Änderungen übernehmen" (as the food page, H7);
              none for a part of a group, which moves only as a whole. */}
          {!entry.groupId && (
            <HeaderMealPicker
              date={entry.date}
              meal={(move ?? entryMeal).meal}
              dm={(move ?? entryMeal).dm}
              name={move?.name}
              disabled={saving}
              onChange={pickMove}
            />
          )}
          <HeadMenu
            label={`Aktionen für ${entry.name}`}
            size="page"
            items={[
              pin && { kind: 'pin', pin },
              {
                kind: 'destructive',
                label: 'Eintrag löschen',
                disabled: saving,
                onSelect: async () => {
                  await deleteRecord(db, 'foodEntries', entry.id);
                  notify.undo(
                    `„${entry.name}“ gelöscht`,
                    () => void restoreRecord(db, 'foodEntries', entry.id),
                  );
                  leave();
                },
              },
            ]}
          />
        </>
      }
    >
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <Section>
        <SectionBody>
          <QuickEntryFields value={state} onChange={setState} />
        </SectionBody>
      </Section>
      <DiscardDialog {...discard} name={entry.name} canSave={valid} />
    </Page>
  );
}
