/** The section "Trainingsplan" of the trash: changes of finished trainings, deleted trainings and plans. */
import { useDb } from '@/app/session';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { Section, SectionTextAction } from '@/components/Page';
import * as tp from '@/db/trainingPlan';
import type { TrainingTrashItem } from '@/db/trainingPlan';
import { restoreRecord } from '@/db/write';
import { notify } from '@/lib/notify';
import { notifyNewer } from '@/lib/notifyChanged';
import { trainingRowText } from './trainingTrash';

export function TrainingTrashSection({
  items,
  searching,
  limit,
  busy,
  active,
  run,
  onPurge,
}: {
  items: TrainingTrashItem[];
  searching: boolean;
  /** Of the changes; deleted trainings and plans are all shown. */
  limit: number;
  busy: boolean;
  active: string | null;
  run: (fn: () => Promise<void>, key: string) => Promise<unknown>;
  /** "Alle löschen" with what can be deleted for good. */
  onPurge: () => void;
}) {
  const db = useDb();

  const back = async (item: TrainingTrashItem, title: string) => {
    if (item.kind === 'change') {
      if (await tp.undoStoredChange(db, item.id)) notify.success('Änderung zurückgenommen');
      else notifyNewer(title);
    } else if (item.kind === 'session') {
      await tp.restoreSession(db, item.id);
      notify.success('Training wiederhergestellt');
    } else {
      await restoreRecord(db, 'trainingPlans', item.id);
      notify.success(`„${title}“ wiederhergestellt`);
    }
  };

  return (
    <Section
      title="Trainingsplan"
      action={
        items.some((i) => i.kind !== 'plan' || i.purgeable) ? (
          <SectionTextAction
            variant="ghost-destructive"
            disabled={busy}
            onClick={onPurge}
            aria-label="Trainingsplan alle löschen"
          >
            Alle löschen
          </SectionTextAction>
        ) : undefined
      }
    >
      <ItemList empty={searching ? 'Keine Treffer' : 'Keine Einträge'}>
        {items
          .filter((item, i) => i < limit || item.kind !== 'change')
          .map((item) => {
            const { title, detail, when } = trainingRowText(item);
            const word = item.kind === 'change' ? 'Rückgängig' : 'Wiederherstellen';
            const label = `${title} ${item.kind === 'change' ? word : 'wiederherstellen'}`;
            return (
              <ItemRow
                key={item.id}
                title={<span className="tabular block whitespace-normal">{title}</span>}
                subtitle={
                  <>
                    {detail && <span className="tabular block whitespace-normal">{detail}</span>}
                    <span className="tabular block whitespace-normal">{when}</span>
                  </>
                }
                trailing={
                  <RowAction
                    disabled={busy}
                    busy={active === item.id}
                    onClick={() => void run(() => back(item, title), item.id)}
                    aria-label={label}
                  >
                    {word}
                  </RowAction>
                }
              />
            );
          })}
      </ItemList>
    </Section>
  );
}
