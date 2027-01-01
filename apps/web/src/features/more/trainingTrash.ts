/** The words of the rows of the section "Trainingsplan" of the trash. */
import type { SetCell, TrainingChange } from '@ft/shared';
import type { TrainingTrashItem } from '@/db/trainingPlan';
import { loadText } from '@/features/desktop/trainingPlan/loads';
import { today } from '@/lib/day';
import { fmtDayDot, fmtTime } from '@/lib/format';

interface Content extends Partial<Pick<SetCell, 'l' | 'r'>> {
  date?: string;
  minutes?: number | null;
  skipped?: boolean;
  by?: { name: string } | null;
  sets?: Record<string, SetCell>;
}

const cellText = (c: Content | null | undefined) =>
  [c?.l && loadText(c.l), c?.r].filter(Boolean).join(' × ') || 'leer';

const rowText = (c: Content | null) => {
  if (!c) return 'entfernt';
  if (c.skipped) return 'weggelassen';
  if (c.by) return `ersetzt durch ${c.by.name}`;
  return (
    Object.values(c.sets ?? {})
      .filter((set) => set.l || set.r)
      .map(cellText)
      .join(', ') || 'leer'
  );
};

const minutesText = (c: Content) => (c.minutes == null ? 'ohne Dauer' : `${c.minutes} min`);

/** "44 × 12 → 42 × 12" */
function changeText(change: TrainingChange): string {
  const before = change.before as Content | null;
  const after = change.after as Content | null;
  if (change.kind === 'value') return `${cellText(before)} → ${cellText(after)}`;
  if (change.kind === 'row') return `${rowText(before)} → ${rowText(after)}`;
  if (change.kind === 'date') return `${fmtDayDot(before!.date!)} → ${fmtDayDot(after!.date!)}`;
  const [from, to] = [minutesText(before!), minutesText(after!)];
  return from === to ? 'Timer-Verlauf' : `${from} → ${to}`;
}

export interface TrainingRowText {
  title: string;
  detail: string;
  /** When it happened. */
  when: string;
}

export function trainingRowText(item: TrainingTrashItem): TrainingRowText {
  const moment = new Date(item.at);
  const when = `${fmtDayDot(today(moment))} um ${fmtTime(item.at)}`;
  if (item.kind === 'plan') {
    const count = item.sessions;
    return {
      title: item.plan.name,
      detail: count ? `${count} ${count === 1 ? 'Training' : 'Trainings'}` : 'Trainingsplan',
      when,
    };
  }
  const { session } = item;
  const head = `${session.unitName ?? item.planName ?? 'Training'}, ${fmtDayDot(session.date)}`;
  if (item.kind === 'session')
    return { title: head, detail: session.minutes === null ? '' : `${session.minutes} min`, when };
  return {
    title: `${head}: ${item.change.label}`,
    detail: changeText(item.change),
    when: item.change.lost ? `${when} · anderes Gerät` : when,
  };
}
