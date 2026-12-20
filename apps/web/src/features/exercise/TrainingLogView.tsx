import {
  formatDuration,
  metFor,
  trainingItemsOf,
  trainingKcal,
  type ExerciseTemplate,
  type Intensity,
  type ISODate,
  type TrainingItem,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { IconEdit, IconSaveForReuse } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { DayNote } from '@/components/DayNote';
import { Page, PageMeta, Section } from '@/components/Page';
import { PinToggleButton } from '@/components/PinToggleButton';
import { SavedPicture } from '@/components/SavedPicture';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { logTrainings, saveTraining, updateTraining, type TrainingToLog } from '@/db/entries';
import { trainingPin } from '@/db/pins';
import { trainingKey } from '@/db/trainingSuggestions';
import { useSettings, useToday, useTrainingHistory, useTrainingWeight } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { MessageError } from '@/lib/api';
import { useReturnToDiary } from '@/lib/logFlow';
import { SaveTrainingDialog } from './SaveTrainingDialog';
import {
  describe,
  lastLoggedLabel,
  missingSportsText,
  toLog,
  useLoadedTypeOptions,
  type TypeOption,
} from './training';
import { TrainingFields, TrainingKcal, validOwnKcal } from './TrainingFields';
import { TrainingRow } from './TrainingRow';

/** One activity as this page holds it: the saved values, changed only for this entry. */
interface Row {
  index: number;
  saved: TrainingItem;
  type: TypeOption;
  minutes: number | null;
  intensity: Intensity;
  note: string;
  /** Typed kcal (a watch's value); null = computed. */
  own: number | null;
}

const changed = (r: Row) =>
  r.minutes !== r.saved.minutes ||
  r.intensity !== r.saved.intensity ||
  r.note.trim() !== (r.saved.note ?? '').trim() ||
  r.own !== null;

/**
 * "Training eintragen" of a saved training (`/trainings/$templateId?date`), like "Meal eintragen":
 * the activities with the saved values, one open to change it for this entry only ("geändert" at the
 * row), swipe left leaves one out today, swipe right copies one (its values here) and a rest and a pull
 * pins its sport. "Eintragen" logs all as one group. The photo stands on top as on "Meal eintragen"
 * (`SavedPicture size="hero"`, only when there is one). The head, in the order of "Meal eintragen": the pin
 * of the saved training (`PinToggleButton`), the save icon (active once something differs: updating the
 * saved training or saving a new one) and the pencil to the editor.
 */
export function TrainingLogView({ template, date }: { template: ExerciseTemplate; date: ISODate }) {
  const options = useLoadedTypeOptions();
  // The weight of the day logged on (F3), read before the rows compute with it.
  const dayWeight = useTrainingWeight(date);
  if (!options || !dayWeight) return null;
  return <TrainingLogForm template={template} date={date} options={options} dayWeight={dayWeight} />;
}

function TrainingLogForm({
  template,
  date,
  options,
  dayWeight,
}: {
  template: ExerciseTemplate;
  date: ISODate;
  options: readonly TypeOption[];
  /** `trainingWeight` of the day logged on. */
  dayWeight: { kg: number; standard: boolean };
}) {
  const db = useDb();
  const returnToDiary = useReturnToDiary();
  const today = useToday();
  const settings = useSettings();
  const weightKg = dayWeight.kg;
  const history = useTrainingHistory(date, true);
  // The header pin pins the saved training; each activity copies (with the weight of the day) and pins its sport.
  const pinIndex = usePinIndex();
  const headPin = usePinAction(pinIndex)(trainingPin(template));
  const swipe = useRowSwipe(pinIndex, { weightKg });
  const stats = history?.stats.get(trainingKey(template.id, template.typeKey));
  const items = trainingItemsOf(template);
  const missingText = missingSportsText(
    items.filter((i) => !options.some((o) => o.key === i.typeKey)).map((i) => i.typeName),
  );
  const [rows, setRows] = useState<Row[]>(() =>
    items.flatMap((saved, index): Row[] => {
      const type = options.find((o) => o.key === saved.typeKey);
      return type
        ? [
            {
              index,
              saved,
              type,
              minutes: saved.minutes,
              intensity: type.custom ? 'moderate' : saved.intensity,
              note: saved.note ?? '',
              own: null,
            },
          ]
        : [];
    }),
  );
  // An activity whose sport was deleted is left out; said once when the page opens.
  useEffect(() => {
    if (missingText) notify.error(missingText, { id: 'missing-sports' });
  }, [missingText]);
  const [open, setOpen] = useState<number | null>(0);
  const [saveOpen, setSaveOpen] = useState(false);
  const { busy, run } = useSubmitting();
  // "Rückgängig" of a left-out activity belongs to this page: once it is gone the toast goes too.
  // Every open one (as "Meal eintragen"), not only the last.
  const undoToasts = useRef(new Set<string | number>());
  useEffect(() => {
    const ids = undoToasts.current;
    return () => {
      for (const id of ids) notify.dismiss(id);
      ids.clear();
    };
  }, []);

  const kept = rows;
  const update = (index: number, patch: Partial<Row>) =>
    setRows(kept.map((r) => (r.index === index ? { ...r, ...patch } : r)));
  const computedOf = (r: Row) =>
    r.minutes ? trainingKcal(metFor(r.type, r.intensity), weightKg, r.minutes) : 0;
  const kcalOf = (r: Row) => r.own ?? computedOf(r);
  const total = kept.reduce((s, r) => s + kcalOf(r), 0);
  const totalMinutes = kept.reduce((s, r) => s + (r.minutes ?? 0), 0);
  const valid = kept.length > 0 && kept.every((r) => r.minutes && validOwnKcal(r.own));
  // The structure (left out) or values differ from the saved training.
  const differs = kept.length !== items.length || kept.some(changed);
  const asItems = (): TrainingItem[] =>
    kept.map((r) => ({
      typeKey: r.type.key,
      typeName: r.type.name,
      minutes: r.minutes!,
      intensity: r.intensity,
      note: r.note.trim() || null,
    }));

  function exclude(index: number) {
    if (kept.length <= 1) return;
    const row = kept.find((r) => r.index === index)!;
    setRows(kept.filter((r) => r.index !== index));
    if (open === index) setOpen(null);
    const id = notify.undo(`„${row.type.name}“ entfernt`, () => {
      undoToasts.current.delete(id);
      setRows((rs) => [...rs, row].sort((a, b) => a.index - b.index));
    });
    undoToasts.current.add(id);
  }

  async function log() {
    if (!valid) return;
    const toLogRows: TrainingToLog[] = kept.map((r) => {
      const row = toLog(r.type, { ...r, minutes: r.minutes!, templateId: template.id }, weightKg);
      return { ...row, group: template.id, ...(r.own !== null && { kcal: Math.round(r.own) }) };
    });
    const ids = await logTrainings(db, date, toLogRows);
    notify.success(`„${template.name}“: ${fmt0(total)} kcal`);
    await returnToDiary({ date, focus: { rows: ids } });
  }

  const marks = [
    dayWeight.standard && 'Standardgewicht',
    settings?.addExerciseCalories === false && 'nicht angerechnet',
  ].filter((m): m is string => !!m);

  return (
    <Page
      title={template.name}
      back
      withTabBar={false}
      actions={
        <>
          {headPin && <PinToggleButton pin={headPin} />}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Als Training speichern"
            disabled={!differs || !valid}
            onClick={() => setSaveOpen(true)}
          >
            <IconSaveForReuse aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" asChild>
            <Link
              to="/trainings/$templateId"
              params={{ templateId: template.id }}
              search={{ from: 'log' }}
              aria-label="Training bearbeiten"
            >
              <IconEdit aria-hidden />
            </Link>
          </Button>
        </>
      }
      footer={
        <Button size="lg" disabled={!valid} busy={busy} onClick={() => void run(log)}>
          Eintragen
          <span className="tabular font-normal opacity-90"> · {fmt0(total)} kcal</span>
        </Button>
      }
    >
      <DayNote date={date} />
      {stats && (
        <PageMeta badges={<Badge variant="exercise">{fmt0(stats.count)}× eingetragen</Badge>}>
          <span>{lastLoggedLabel(stats.lastDate, today)}</span>
        </PageMeta>
      )}
      {template.photoId && (
        <Section>
          <SavedPicture
            kind="training"
            size="hero"
            photoId={template.photoId}
            alt={`Foto von ${template.name}`}
          />
        </Section>
      )}
      <Section title="Aktivitäten" subtitle={formatDuration(totalMinutes)}>
        <ul className="divide-y divide-border/70">
          {kept.map((r) => (
            <li key={r.index}>
              <TrainingRow
                title={r.type.name}
                detail={describe(null, r.minutes ?? 0, r.intensity, r.note.trim() || null)}
                kcal={kcalOf(r)}
                changed={changed(r)}
                open={open === r.index}
                onToggle={() => setOpen(open === r.index ? null : r.index)}
                onRemove={() => exclude(r.index)}
                removeKind="leaveOut"
                removeLabel={`„${r.type.name}“ weglassen`}
                removeDisabled={kept.length <= 1}
                onSwipe={
                  kept.length > 1
                    ? {
                        label: `${r.type.name} für diesen Eintrag entfernen`,
                        onDelete: () => exclude(r.index),
                      }
                    : undefined
                }
                {...swipe.activity(r.type, {
                  minutes: r.minutes ?? r.saved.minutes,
                  intensity: r.intensity,
                  note: r.note,
                })}
              >
                <TrainingFields
                  name={r.type.name}
                  intensity={r.intensity}
                  onIntensityChange={(intensity) => update(r.index, { intensity })}
                  intensityDisabled={r.type.custom}
                  minutes={r.minutes}
                  onMinutesChange={(minutes) => update(r.index, { minutes })}
                  note={r.note}
                  onNoteChange={(note) => update(r.index, { note })}
                  kcal={
                    <TrainingKcal
                      computed={computedOf(r)}
                      own={r.own}
                      onOwnChange={(own) => update(r.index, { own })}
                      met={metFor(r.type, r.intensity)}
                      weightKg={weightKg}
                      minutes={r.minutes}
                      marks={marks}
                    />
                  }
                />
              </TrainingRow>
            </li>
          ))}
        </ul>
      </Section>
      <SaveTrainingDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        existing={{ name: template.name }}
        defaultName={template.name}
        onConfirm={async (name, mode) => {
          if (mode === 'update') {
            // The page is mounted with the template's `updatedAt` as key: it starts again from the new values.
            if (!(await updateTraining(db, template.id, { items: asItems() })))
              throw new MessageError('Das Training gibt es nicht mehr');
            notify.success(`„${template.name}“ aktualisiert`);
          } else {
            // The new training is a variant of this one and takes its photo along (photos never change).
            await saveTraining(db, { name, items: asItems(), photoId: template.photoId });
            notify.success(`„${name}“ gespeichert`);
          }
        }}
      />
    </Page>
  );
}
