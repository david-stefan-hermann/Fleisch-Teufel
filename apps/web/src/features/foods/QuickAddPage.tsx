import { get, N, type FoodEntry } from '@ft/shared';
import { Navigate, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page, Section, SectionBody } from '@/components/Page';
import { PinToggleButton } from '@/components/PinToggleButton';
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
 * without an entry goes there. The header pin saves the entry as an own food and pins it (`db/pins.ts`);
 * from then on it is a food entry and opens the food page.
 */
export function QuickAddPage() {
  const { date, meal, dm, entryId } = useSearch({ from: '/authed/quick-add' });
  const db = useDb();
  const entry = useLiveQuery(
    async () => (entryId ? ((await db.foodEntries.get(entryId)) ?? null) : null),
    [db, entryId],
  );
  if (entry === undefined) return null;
  if (!entryId) return <Navigate to="/photo" search={{ date, meal, dm, form: true }} replace />;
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
  async function save() {
    if (!valid) return;
    await saveQuickEntry(db, entry, quickEntryValues(state, entry.meal));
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
          {pin && <PinToggleButton pin={pin} />}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Eintrag löschen"
            disabled={saving}
            busy={active === 'delete'}
            onClick={() =>
              void run(async () => {
                await deleteRecord(db, 'foodEntries', entry.id);
                notify.undo(
                  `„${entry.name}“ gelöscht`,
                  () => void restoreRecord(db, 'foodEntries', entry.id),
                );
                leave();
              }, 'delete')
            }
          >
            <IconDelete className="text-destructive" aria-hidden />
          </Button>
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
