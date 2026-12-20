import { DEFAULT_WEIGHT_KG, metFor, trainingItemsOf, trainingKcal, trainingSummary } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconPinned, IconSavedItem, IconTraining } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { EmptyState, Page } from '@/components/Page';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';
import { startNewTraining } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useCurrentWeight, useToday } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { sortTrainings, useTypeOptions } from './training';

/** Mehr → Trainings (saved trainings): pinned first, then by name; tap edits, swipe deletes (undo, trash). */
export function TrainingsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const options = useTypeOptions();
  const weight = useCurrentWeight(useToday()) ?? DEFAULT_WEIGHT_KG;
  const trainings = useLiveQuery(
    async () => sortTrainings(await db.exerciseTemplates.filter((t) => !t.deleted).toArray()),
    [db],
  );
  return (
    <Page
      title="Trainings"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const templateId = await startNewTraining(db);
              await navigate({ to: '/trainings/$templateId', params: { templateId } });
            })
          }
        >
          <IconAdd aria-hidden /> Neues Training
        </Button>
      }
    >
      {trainings?.length === 0 && <EmptyState icon={<IconTraining />} title="Noch keine Trainings" />}
      <ItemList onPage label="Trainings">
        {trainings?.map((t) => {
          const items = trainingItemsOf(t);
          // With the current weight: what logging it today would count.
          const kcal = items.reduce((sum, i) => {
            const type = options.find((o) => o.key === i.typeKey);
            return type ? sum + trainingKcal(metFor(type, i.intensity), weight, i.minutes) : sum;
          }, 0);
          const pinned = t.pinned === true;
          // The same mark as in the training search (`SearchRow`): pin when pinned.
          const Mark = pinned ? IconPinned : IconSavedItem;
          return (
            <ItemRow
              key={t.id}
              to={{ to: '/trainings/$templateId', params: { templateId: t.id } }}
              title={t.name}
              leading={
                <Mark
                  role="img"
                  aria-label={pinned ? 'Angepinntes Training' : 'Training'}
                  className="size-5 text-muted-foreground"
                />
              }
              subtitle={trainingSummary(items)}
              value={{ value: fmt0(kcal), unit: 'kcal' }}
              onPage
              deleteLabel={`${t.name} löschen`}
              onDelete={async () => {
                await deleteRecord(db, 'exerciseTemplates', t.id);
                notify.undo(`„${t.name}“ gelöscht`, () => void restoreRecord(db, 'exerciseTemplates', t.id));
              }}
            />
          );
        })}
      </ItemList>
    </Page>
  );
}
