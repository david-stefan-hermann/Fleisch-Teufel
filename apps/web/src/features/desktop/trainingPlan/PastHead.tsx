/** The head of an earlier day: its date, which a tap changes, its ⋯ and the windows of the ⋯. */
import type { TrainingChange, TrainingSession } from '@ft/shared';
import { useState } from 'react';
import { DateMenu } from '@/components/desktop/DateMenu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/desktop/Popover';
import { SheetDate } from '@/components/desktop/SheetGrid';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import { IconHistory, IconPlay } from '@/components/icons';
import { fmtDayDot } from '@/lib/format';

export function PastHead({
  session,
  marked,
  first,
  today,
  onDate,
}: {
  session: TrainingSession;
  /** The days of the unit, marked in the calendar. */
  marked: readonly string[];
  /** The first change of the date. */
  first: TrainingChange | undefined;
  today: string;
  onDate: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const before = (first?.before as { date?: string } | undefined)?.date;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SheetDate
          ref={setButton}
          aria-label={`Datum ${fmtDayDot(session.date)} ändern`}
          was={before && before !== session.date ? fmtDayDot(before) : undefined}
        >
          {fmtDayDot(session.date)}
        </SheetDate>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Datum wählen"
        className="w-auto text-left font-normal text-foreground"
        opener={() => button}
      >
        <DateMenu
          kind="day"
          value={{ from: session.date, to: session.date }}
          min="2015-01-01"
          max={today}
          today={today}
          marked={marked}
          onApply={({ from }) => {
            setOpen(false);
            if (from !== session.date) onDate(from);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function PastMenu({
  session,
  open,
  onOpenChange,
  onLog,
  onResume,
  onDelete,
}: {
  session: TrainingSession;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLog: () => void;
  onResume: () => void;
  onDelete: () => void;
}) {
  // A second open session (two devices) has no duration to change and nothing to go on with.
  const done = session.state === 'done';
  const items: (HeadMenuItem | false)[] = [
    done && {
      kind: 'view',
      icon: IconHistory,
      label: 'Dauer und Timer-Verlauf',
      onSelect: onLog,
    },
    done && { kind: 'view', icon: IconPlay, label: 'Weiter trainieren', onSelect: onResume },
    { kind: 'destructive', label: 'Löschen', onSelect: onDelete },
  ];
  return (
    <HeadMenu
      size="row"
      label={`Aktionen für ${fmtDayDot(session.date)}`}
      items={items}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}
