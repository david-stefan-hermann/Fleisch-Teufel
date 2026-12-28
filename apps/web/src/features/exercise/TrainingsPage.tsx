import {
  DEFAULT_WEIGHT_KG,
  metFor,
  pinnedFirst,
  trainingItemsOf,
  trainingKcal,
  trainingSummary,
} from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconTraining } from '@/components/icons';
import { SavedPicture } from '@/components/SavedPicture';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ListPasteMenu } from '@/features/more/ListPasteMenu';
import { EmptyState, Page } from '@/components/Page';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';
import { pinKey } from '@/db/pins';
import { currentTrainings } from '@/db/sports';
import { startNewTraining } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useToday, useTrainingWeight } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { useTypeOptions } from './training';

/**
 * Mehr → Trainings (saved trainings), the twin of Mehr → Meals (`MealsPage`): pinned first, then by name;
 * tap edits, swipe left deletes (undo, trash), swipe right copies the training, a rest and a pull pins it.
 * The order uses the pins as the page opened (`usePinSnapshot`), the marks the live ones.
 */
export function TrainingsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const options = useTypeOptions();
  const weight = useTrainingWeight(useToday())?.kg ?? DEFAULT_WEIGHT_KG;
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  const atShow = usePinSnapshot(pinIndex, 'mount');
  const byName = useLiveQuery(
    async () =>
      (await currentTrainings(db, await db.exerciseTemplates.filter((t) => !t.deleted).toArray())).sort(
        (a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }),
      ),
    [db],
  );
  const trainings =
    byName &&
    atShow &&
    pinnedFirst(byName, (t) =>
      atShow.keys.has(pinKey({ kind: 'training', ref: t.id }))
        ? { name: t.name, uses: 0, lastAt: null }
        : null,
    );
  return (
    <Page
      title="Trainings"
      back="/more"
      withTabBar={false}
      actions={<ListPasteMenu list="trainings" />}
      footer={
        <Button
          size="lg"
          busy={busy}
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
      {byName?.length === 0 && <EmptyState icon={<IconTraining />} title="Noch keine Trainings" />}
      <ItemList onPage label="Trainings">
        {trainings?.map((t) => {
          const items = trainingItemsOf(t);
          // With the current weight: what logging it today would count.
          const kcal = items.reduce((sum, i) => {
            const type = options.find((o) => o.key === i.typeKey);
            return type ? sum + trainingKcal(metFor(type, i.intensity), weight, i.minutes) : sum;
          }, 0);
          return (
            <ItemRow
              key={t.id}
              to={{ to: '/trainings/$templateId', params: { templateId: t.id } }}
              title={t.name}
              // The same picture as in the training search (`SearchRow`), the pin as its mark.
              leading={<SavedPicture kind="training" photoId={t.photoId} alt="Training" />}
              subtitle={trainingSummary(items)}
              value={{ value: fmt0(kcal), unit: 'kcal' }}
              onPage
              deleteLabel={`${t.name} löschen`}
              onDelete={async () => {
                await deleteRecord(db, 'exerciseTemplates', t.id);
                notify.undo(`„${t.name}“ gelöscht`, () => void restoreRecord(db, 'exerciseTemplates', t.id));
              }}
              {...swipe.training(t, options)}
            />
          );
        })}
      </ItemList>
    </Page>
  );
}
