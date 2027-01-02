import {
  DEFAULT_WEIGHT_RANGE,
  DEFAULT_WEIGHT_STEP,
  earlierWeights,
  toISODate,
  type WeightEntry,
} from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DateField } from '@/components/DateField';
import { dayNoteText } from '@/components/DayNote';
import { IconDelete } from '@/components/icons';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { NumberField } from '@/components/NumberField';
import { EmptyState, ListHeading } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { TapeMeasure } from '@/components/TapeMeasure';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { undoneHere } from '@/db/change';
import { writeWeight } from '@/db/weights';
import { useSettings } from '@/hooks/data';
import { useStoredEntry } from '@/hooks/useStoredEntry';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt2, fmtDayDotYear, fmtFixed, fmtTime, NO_VALUE } from '@/lib/format';
import { LIMITS, rangeError } from '@/lib/limits';
import { notifyWeight } from '@/lib/notifyWeight';

/** Logs a weight or changes a stored one: the dialog of "Fortschritt", also the desktop's. */
export function WeightDialog({
  open,
  onOpenChange,
  entry,
  weights,
  ...form
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Editing an entry: deletes it (same undo toast as the swipe), for keyboard and screen reader users. */
  onDelete?: () => void;
  today: string;
  entry: WeightEntry | null;
  last: number | null;
  /** All weights: a new entry replaces the one of its day, so the dialog shows that value. */
  weights: WeightEntry[] | undefined;
}) {
  // Every opening begins anew, also one while the dialog still closes.
  const [openings, setOpenings] = useState({ open, count: 0 });
  if (openings.open !== open) setOpenings({ open, count: openings.count + Number(open) });
  // As stored now: a pull may change it, or delete it, while the dialog is open.
  const stored = entry && weights ? weights.find((w) => w.id === entry.id) : entry;
  const close = () => onOpenChange(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {open && entry && !stored ? (
          // Like the page of an entry: never a form that would bring a deleted weight back.
          <>
            <DialogHeader>
              <DialogTitle>Gewicht ändern</DialogTitle>
            </DialogHeader>
            <DialogBody>
              <EmptyState compact title="Gewicht nicht gefunden" />
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Schließen
              </Button>
            </DialogFooter>
          </>
        ) : (
          <WeightForm
            key={`${openings.count}:${entry?.id ?? 'new'}`}
            entry={stored ?? entry}
            weights={weights}
            onClose={close}
            {...form}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WeightForm({
  onClose,
  today,
  entry,
  last,
  weights,
  onDelete,
}: {
  onClose: () => void;
  onDelete?: () => void;
  today: string;
  /** The entry as it is stored now. */
  entry: WeightEntry | null;
  last: number | null;
  weights: WeightEntry[] | undefined;
}) {
  const db = useDb();
  const [date, setDate] = useState(entry?.date ?? today);
  // A new one begins at the last weight, also when that loads or changes later.
  const stored = { kg: entry?.kg ?? last };
  const [value, setValue] = useState<number | null>(stored.kg);
  const { conflict } = useStoredEntry({
    stored,
    changed: (than) => (value && Math.round(value * 100)) !== (than.kg && Math.round(than.kg * 100)),
    adopt: (next) => setValue(next.kg),
    undone: !!entry && undoneHere(db, 'weightEntries', entry),
  });
  const error = rangeError(value, LIMITS.weightKg, 'kg');
  const valid = value !== null && error === null;
  // One weight per day: a new entry overwrites the day's existing one.
  const replaced = entry ? undefined : weights?.find((w) => w.date === date);
  // The tape starts at the last weight; "Genauer Wert" takes anything within `LIMITS.weightKg`.
  const base = entry?.kg ?? last ?? 80;
  // Raster and visible range of the tape are personal settings (Mehr → Profil → Gewichtseingabe).
  const settings = useSettings();
  const step = settings?.weightStepKg ?? DEFAULT_WEIGHT_STEP;
  const range = settings?.weightRangeKg ?? DEFAULT_WEIGHT_RANGE;
  const { run, busy, active } = useSubmitting();
  const earlier = entry ? earlierWeights(entry) : [];
  async function write(kg: number, fallback: string) {
    const written = await writeWeight(db, date, kg);
    notifyWeight(db, written, fallback);
    onClose();
  }
  return (
    <>
      <DialogHeader
        action={
          entry &&
          onDelete && (
            <Button
              variant="ghost-destructive"
              size="icon"
              aria-label="Gewicht löschen"
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              <IconDelete className="size-5" aria-hidden />
            </Button>
          )
        }
      >
        <DialogTitle>{entry ? 'Gewicht ändern' : 'Gewicht eintragen'}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        {entry && conflict && (
          // The body has its own space between its parts.
          <div className="-mb-4">
            <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />
          </div>
        )}
        <StatGrid columns={1}>
          <Stat
            // The dialog's title already says what the figure is: the label is only for screen readers.
            label={<span className="sr-only">Gewicht</span>}
            value={<output>{value === null ? NO_VALUE : fmtFixed(value, 2)}</output>}
            unit="kg"
            size="xl"
          />
        </StatGrid>
        <TapeMeasure
          value={valid ? value : base}
          min={LIMITS.weightKg.min}
          max={LIMITS.weightKg.max}
          onChange={setValue}
          step={step}
          visibleRange={range}
          label="Gewicht in Kilogramm"
        />
        <NumberField
          label="Genauer Wert"
          decimals={2}
          unit="kg"
          value={value}
          onValueChange={setValue}
          error={error}
        />
        {entry ? (
          // An entry keeps its day (its id is the day): a value to read, not a field.
          <KeyValueList dense>
            <KeyValueRow label="Datum" value={dayNoteText(date, today)} />
          </KeyValueList>
        ) : (
          <DateField label="Datum" value={date} onChange={(v) => v && setDate(v)}>
            {replaced && (
              <p className="tabular text-sm text-muted-foreground">bisher {fmt2(replaced.kg)} kg</p>
            )}
          </DateField>
        )}
        {earlier.length > 0 && (
          <div>
            <ListHeading inset>Frühere Werte</ListHeading>
            <ItemList label="Frühere Werte" className="-mx-4">
              {earlier.map((e) => (
                <ItemRow
                  key={e.kg}
                  title={<span className="tabular">{fmt2(e.kg)}&nbsp;kg</span>}
                  subtitle={
                    <span className="tabular block whitespace-normal">
                      ersetzt am&nbsp;{fmtDayDotYear(toISODate(new Date(e.replacedAt)), today)},{' '}
                      {fmtTime(e.replacedAt)}
                    </span>
                  }
                  trailing={
                    <RowAction
                      disabled={busy}
                      busy={active === String(e.kg)}
                      aria-label={`${fmt2(e.kg)} kg wiederherstellen`}
                      onClick={() => void run(() => write(e.kg, 'Änderungen übernommen'), String(e.kg))}
                    >
                      Wiederherstellen
                    </RowAction>
                  }
                />
              ))}
            </ItemList>
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={() => onClose()}>
          Abbrechen
        </Button>
        <Button
          disabled={!valid || busy}
          busy={active === 'save'}
          onClick={() =>
            void run(
              () => write(value!, entry ? 'Änderungen übernommen' : `${fmt2(value!)} kg eingetragen`),
              'save',
            )
          }
        >
          {entry ? 'Änderungen übernehmen' : 'Eintragen'}
        </Button>
      </DialogFooter>
    </>
  );
}
