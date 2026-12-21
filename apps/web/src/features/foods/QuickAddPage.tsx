import { get, N, type FoodEntry } from '@ft/shared';
import { Navigate, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page, Section, SectionBody } from '@/components/Page';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { mealIdOf, type MealPick } from '@/db/diaryMeals';
import { Button } from '@/components/ui/button';
import { quickEntryText, saveQuickEntry } from '@/db/entries';
import { entryPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import {
  QuickEntryFields,
  quickEntryFrom,
  quickEntryValid,
  quickEntryValues,
  type QuickEntryState,
} from './QuickEntryFields';

/**
 * A quick entry of the diary (values without a food, with the text the person wrote): the same
 * fields as "Eingeben" on the food page, with the full text. Only "Änderungen übernehmen": an entry
 * is not analysed afterwards. New quick entries are made on the food page (`/photo?form=1`); a link
 * without an entry goes there. The head shows the entry's diary meal (`HeaderMealPicker`: a pick moves the
 * entry there on "Änderungen übernehmen") and one ⋯: the pin saves the entry as an own food and pins it
 * (`db/pins.ts`; from then on it is a food entry and opens the food page), then the red delete.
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
  if (!entry || entry.deleted) return <NotFoundPage title="Schnelleintrag" what="Eintrag nicht gefunden" />;
  // Pinned (here or on another device): the entry is a food entry now, edited on its food page.
  if (entry.source !== 'quick')
    return <Navigate to="/entry/$entryId" params={{ entryId: entry.id }} replace />;
  return <QuickEntryEditor key={entry.id} entry={entry} />;
}

function QuickEntryEditor({ entry }: { entry: FoodEntry }) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const [state, setState] = useState<QuickEntryState>(() =>
    quickEntryFrom({
      text: quickEntryText(entry),
      kcal: get(entry.nutrients, N.kcal),
      protein: entry.nutrients[N.protein] ?? null,
      carbs: entry.nutrients[N.carbs] ?? null,
      fat: entry.nutrients[N.fat] ?? null,
    }),
  );
  const valid = quickEntryValid(state);
  /** Leaves the page of an entry that was changed or deleted: the page before, never this one again. */
  const leave = () =>
    goBackOr(
      router.history,
      1,
      () => void navigate({ to: '/', search: { date: entry.date }, replace: true }),
    );

  const { busy: saving, run, active } = useSubmitting();
  const pin = usePinAction(usePinIndex())(entryPin(entry));
  const entryMeal: MealPick = { meal: entry.meal, dm: mealIdOf(entry) };
  const [move, setMove] = useState<MealPick | null>(null);
  const pickMove = (pick: MealPick) =>
    setMove(pick.dm === entryMeal.dm && pick.meal === entryMeal.meal ? null : pick);
  async function save() {
    if (!valid) return;
    await saveQuickEntry(
      db,
      entry,
      quickEntryValues(state, entry.meal),
      move && { date: entry.date, ...move },
    );
    notify.success('Änderungen übernommen');
    leave();
  }

  return (
    <Page
      title="Schnelleintrag bearbeiten"
      back
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!valid || saving}
          busy={active === 'save'}
          onClick={() => void run(save, 'save')}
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
      <Section>
        <SectionBody>
          <QuickEntryFields value={state} onChange={setState} />
        </SectionBody>
      </Section>
    </Page>
  );
}
