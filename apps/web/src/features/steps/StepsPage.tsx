import {
  dayId,
  isAutoTrainingKcal,
  STEPS_MET,
  trainingKcal,
  type ExerciseEntry,
  type ISODate,
} from '@ft/shared';
import { useParams } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { useState } from 'react';
import { ConflictBanner } from '@/components/ConflictBanner';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Page, PageMeta, Section, SectionBody } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { changing, undoneHere } from '@/db/change';
import { deleteRecord, patchRecord, restoreRecord } from '@/db/write';
import { ownKcalChanged, TrainingKcal, validOwnKcal } from '@/features/exercise/TrainingFields';
import { useToday } from '@/hooks/data';
import { useEntryForm } from '@/hooks/useEntryForm';
import { useStoredEntry } from '@/hooks/useStoredEntry';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, fmtDayLong, fmtRelativeDay, NO_VALUE } from '@/lib/format';
import { fmtReceived, useStepsRefreshAvailable, useStepsStatus } from '@/lib/steps';
import { StepsRefreshButton } from './StepsRefreshButton';

/**
 * A day's steps from Apple Health (`/steps/$date`): steps and distance are data, only the kcal can
 * be changed (typed kcal stay when the next import updates the steps). Trash deletes at once with undo
 * (plan V1): the next import leaves the day alone, the trash page brings it back.
 */
export function StepsPage() {
  const { date } = useParams({ strict: false }) as { date: ISODate };
  const db = useDb();
  const entry = useLiveQuery(
    async () => (await db.exerciseEntries.get(dayId.steps(date))) ?? null,
    [db, date],
  );
  if (entry === undefined) return null;
  if (!entry || entry.deleted) return <NotFoundPage title="Schritte" what="Keine Schritte an diesem Tag" />;
  return <StepsForm key={entry.id} entry={entry} />;
}

function StepsForm({ entry }: { entry: ExerciseEntry }) {
  const db = useDb();
  const today = useToday();
  const status = useStepsStatus();
  const canFetch = useStepsRefreshAvailable();
  const stored = { own: isAutoTrainingKcal(entry) ? null : entry.kcal };
  const [own, setOwn] = useState(stored.own);
  const { busy, run, active } = useSubmitting();

  const computed = trainingKcal(STEPS_MET, entry.weightKg, entry.minutes);
  const kcal = own ?? computed;
  const { dirty: changed, conflict } = useStoredEntry({
    stored,
    changed: (than) => ownKcalChanged(own, than.own, computed),
    adopt: (next) => setOwn(next.own),
    undone: undoneHere(db, 'exerciseEntries', entry),
  });
  const valid = validOwnKcal(own);
  const relative = fmtRelativeDay(entry.date, today);
  const long = fmtDayLong(entry.date);

  async function save() {
    const change = await changing(db, [db.exerciseEntries], () =>
      patchRecord(db, 'exerciseEntries', entry.id, { kcal: Math.round(kcal) }),
    );
    notifyChanged(db, 'Schritte', change, {
      message: `Schritte von ${fmt0(entry.kcal)} auf ${fmt0(kcal)}\u00a0kcal geändert`,
    });
  }
  const { leave, discard } = useEntryForm({ dirty: changed, date: entry.date, save });
  async function saveAndClose() {
    await save();
    leave();
  }

  async function remove() {
    await deleteRecord(db, 'exerciseEntries', entry.id);
    notify.undo('Schritte gelöscht', () => void restoreRecord(db, 'exerciseEntries', entry.id));
    leave();
  }

  return (
    <Page
      title="Schritte"
      back
      withTabBar={false}
      actions={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Schritte löschen"
          disabled={busy}
          busy={active === 'delete'}
          onClick={() => void run(remove, 'delete')}
        >
          <IconDelete className="text-destructive" aria-hidden />
        </Button>
      }
      footer={
        <Button
          size="lg"
          disabled={!changed || !valid || busy}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Änderungen übernehmen
        </Button>
      }
    >
      <PageMeta>{relative === long ? long : `${relative}, ${long}`}</PageMeta>
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <Section>
        <SectionBody>
          <StatGrid columns={2}>
            <Stat label="Schritte" value={fmt0(entry.steps ?? 0)} />
            <Stat
              label="Distanz"
              value={entry.distanceM !== null ? fmt1(entry.distanceM / 1000) : NO_VALUE}
              unit={entry.distanceM !== null ? 'km' : undefined}
              sub={`${fmt0(entry.minutes)} Min. bei ${entry.distanceM !== null ? '4,8 km/h' : '100 Schritten/Min.'}`}
            />
          </StatGrid>
        </SectionBody>
        {status?.lastUsedAt && (
          <KeyValueList className="border-t border-border/70">
            <KeyValueRow
              label="Zuletzt empfangen"
              value={fmtReceived(status.lastUsedAt, today)}
              trailing={canFetch ? <StepsRefreshButton /> : undefined}
            />
          </KeyValueList>
        )}
      </Section>
      <Section>
        <SectionBody>
          <TrainingKcal
            computed={computed}
            own={own}
            onOwnChange={setOwn}
            met={STEPS_MET}
            weightKg={entry.weightKg}
            minutes={entry.minutes}
          />
        </SectionBody>
      </Section>
      <DiscardDialog {...discard} name="die Schritte" canSave={valid} />
    </Page>
  );
}
