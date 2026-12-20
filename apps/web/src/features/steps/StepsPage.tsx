import {
  dayId,
  isAutoTrainingKcal,
  STEPS_MET,
  trainingKcal,
  type ExerciseEntry,
  type ISODate,
} from '@ft/shared';
import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Page, PageMeta, Section, SectionBody } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { deleteRecord, patchRecord, restoreRecord } from '@/db/write';
import { TrainingKcal, validOwnKcal } from '@/features/exercise/TrainingFields';
import { useSettings, useToday } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, fmtDayLong, fmtRelativeDay, NO_VALUE } from '@/lib/format';
import { goBackOr } from '@/lib/history';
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
  const navigate = useNavigate();
  const router = useRouter();
  const today = useToday();
  const settings = useSettings();
  const status = useStepsStatus();
  const canFetch = useStepsRefreshAvailable();
  const [own, setOwn] = useState<number | null>(isAutoTrainingKcal(entry) ? null : entry.kcal);
  const { busy, run, active } = useSubmitting();

  const computed = trainingKcal(STEPS_MET, entry.weightKg, entry.minutes);
  const kcal = own ?? computed;
  const changed = validOwnKcal(own) && Math.round(kcal) !== entry.kcal;
  const relative = fmtRelativeDay(entry.date, today);
  const long = fmtDayLong(entry.date);

  const leave = () =>
    goBackOr(
      router.history,
      1,
      () => void navigate({ to: '/', search: { date: entry.date }, replace: true }),
    );

  async function save() {
    await patchRecord(db, 'exerciseEntries', entry.id, { kcal: Math.round(kcal) });
    notify.success(`Schritte: ${fmt0(kcal)} kcal`);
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
          disabled={!changed || busy}
          busy={active === 'save'}
          onClick={() => void run(save, 'save')}
        >
          Änderungen übernehmen
        </Button>
      }
    >
      <PageMeta>{relative === long ? long : `${relative}, ${long}`}</PageMeta>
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
            marks={settings?.addStepsCalories === false ? ['nicht angerechnet'] : []}
          />
        </SectionBody>
      </Section>
    </Page>
  );
}
