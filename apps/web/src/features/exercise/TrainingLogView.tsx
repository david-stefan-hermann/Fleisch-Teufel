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
import { useEffect, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { useDb } from '@/app/session';
import { RecordTitle } from '@/components/RecordTitle';
import { ConflictBanner } from '@/components/ConflictBanner';
import { Page, Section } from '@/components/Page';
import { HeadMenu } from '@/components/HeadMenu';
import { ItemList } from '@/components/ItemRow';
import { SavedPicture } from '@/components/SavedPicture';
import { UsageMeta } from '@/components/UsageSubtitle';
import { Button } from '@/components/ui/button';
import { logTrainings, type TrainingToLog } from '@/db/entries';
import { trainingPin } from '@/db/pins';
import { trainingFormVersion } from '@/db/trainingDraft';
import { trainingKey } from '@/db/trainingSuggestions';
import { useToday, useTrainingHistory, useTrainingWeight } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, missingSportsText } from '@/lib/format';
import { useReturnToDiary } from '@/lib/logFlow';
import { describe, toLog, useLoadedTypeOptions, type TypeOption } from './training';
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
 * row), swipe left or the X leaves one out today (the last one too, then logging waits), swipe right
 * copies one (its values here) and a rest and a pull pins its sport. "Eintragen" logs all as one group.
 * The photo stands on top as on "Meal eintragen" (`SavedPicture size="hero"`, only when there is one). The head
 * equals "Meal eintragen": one ⋯ with "Bearbeiten" (the editor) and the pin of the saved training; no
 * save item, the training is saved already (a change here is for this entry only, changing the saved
 * training is "Bearbeiten"). No meal picker: trainings have no diary meal. While an activity is left out,
 * "Wiederherstellen" in the ⋯ brings back every left out one with its saved values; the changed values of the
 * kept ones stay. A change of the saved training on another device is taken over while nothing was changed
 * here; after a change `ConflictBanner` asks (the twin of "Meal eintragen"; the pin is no change of it).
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
  // The activities of the saved training as this page started: what "Wiederherstellen" brings back.
  const build = (): Row[] =>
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
    });
  const [all, setAll] = useState<Row[]>(build);
  const [rows, setRows] = useState<Row[]>(all);
  // The version of the saved training this page started from (without its pin, `trainingFormVersion`). A
  // change on another device is taken over while nothing was changed here; after a change the banner asks.
  const version = trainingFormVersion(template);
  const [base, setBase] = useState(version);
  const touched = rows.length !== all.length || rows.some(changed);
  if (version !== base && !touched) {
    const next = build();
    setBase(version);
    setAll(next);
    setRows(next);
  }
  const conflict = version !== base && touched;
  function reload() {
    const next = build();
    setAll(next);
    setRows(next);
    setOpen(0);
    setBase(version);
  }
  function keepChoices() {
    // The kept activities keep their values by position; positions the training no longer has are dropped.
    const next = build();
    setAll(next);
    setRows(
      rows.flatMap((r) => {
        const now = next.find((n) => n.index === r.index);
        return now ? [{ ...r, saved: now.saved, type: now.type }] : [];
      }),
    );
    setBase(version);
  }
  // An activity whose sport was deleted is left out; said once when the page opens.
  useEffect(() => {
    if (missingText) notify.error(missingText, { id: 'missing-sports' });
  }, [missingText]);
  const [open, setOpen] = useState<number | null>(0);
  const { busy, run } = useSubmitting();
  // Leaving out is the removal of every editor (`useRemoveWithUndo`, as "Meal eintragen"): gone at once,
  // „„…“ entfernt“ with "Rückgängig" back at its place; its toasts close when the page goes.
  const leaveOut = useRemoveWithUndo<Row>(rows, setRows);

  const kept = rows;
  const update = (index: number, patch: Partial<Row>) =>
    setRows(kept.map((r) => (r.index === index ? { ...r, ...patch } : r)));
  const computedOf = (r: Row) =>
    r.minutes ? trainingKcal(metFor(r.type, r.intensity), weightKg, r.minutes) : 0;
  const kcalOf = (r: Row) => r.own ?? computedOf(r);
  const total = kept.reduce((s, r) => s + kcalOf(r), 0);
  const totalMinutes = kept.reduce((s, r) => s + (r.minutes ?? 0), 0);
  const valid = kept.length > 0 && kept.every((r) => r.minutes && validOwnKcal(r.own));

  function exclude(index: number) {
    const at = kept.findIndex((r) => r.index === index);
    if (open === index) setOpen(null);
    leaveOut.remove(at, kept[at]!.type.name);
  }
  /** "Wiederherstellen" (⋯): every left out activity back at its place (saved values), the kept ones as they are. */
  function restoreAll() {
    leaveOut.restore(
      all.map((r) => kept.find((k) => k.index === r.index) ?? r),
      'Aktivitäten wiederhergestellt',
      (r) => r.index,
    );
  }

  async function log() {
    if (!valid) return;
    const toLogRows: TrainingToLog[] = kept.map((r) => {
      const row = toLog(r.type, { ...r, minutes: r.minutes!, templateId: template.id }, weightKg);
      return { ...row, group: template.id, ...(r.own !== null && { kcal: Math.round(r.own) }) };
    });
    const ids = await logTrainings(db, date, toLogRows);
    notifyLogged(db, 'exerciseEntries', ids, `„${template.name}“`);
    await returnToDiary({ date, focus: { rows: ids } });
  }

  const marks = dayWeight.standard ? ['Standardgewicht'] : [];

  return (
    <Page
      title="Eintragen"
      docTitle={template.name}
      back
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${template.name}`}
          size="page"
          items={[
            // While an activity is left out: every one back (C), as on "Meal eintragen".
            kept.length < all.length && { kind: 'restore', label: 'Wiederherstellen', onSelect: restoreAll },
            {
              kind: 'edit',
              label: 'Bearbeiten',
              link: {
                to: '/trainings/$templateId',
                params: { templateId: template.id },
                search: { from: 'log' },
              },
            },
            headPin && { kind: 'pin', pin: headPin },
          ]}
        />
      }
      footer={
        <Button size="lg" disabled={!valid} busy={busy} onClick={() => void run(log)}>
          Eintragen
        </Button>
      }
    >
      <RecordTitle name={template.name} />
      <UsageMeta stats={stats} today={today} />
      {conflict && <ConflictBanner logging onReload={reload} onKeep={keepChoices} />}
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
      {/* The sum stands in the card head (as on the package page), the footer only says "Eintragen". */}
      <Section
        title="Aktivitäten"
        subtitle={totalMinutes > 0 && formatDuration(totalMinutes)}
        meta={kept.length > 0 && <span>{fmt0(total)} kcal</span>}
      >
        <ItemList label="Aktivitäten">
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
                onSwipe={{
                  label: `${r.type.name} für diesen Eintrag entfernen`,
                  onDelete: () => exclude(r.index),
                }}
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
        </ItemList>
      </Section>
    </Page>
  );
}
