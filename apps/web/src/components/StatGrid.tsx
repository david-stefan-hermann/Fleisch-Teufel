import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Four figures need more width than a phone has: two by two below `sm`.
const COLUMNS = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
} as const;

/**
 * A row of figures (plan K2, design system Z3): the week in review, the bolus, a closed day, the
 * progress page, the reports, the onboarding, the steps page, the history view. Each figure is a `Stat`,
 * centred unless it reads from the left, rows 16 px apart. The grid has no padding of its own: in a card
 * give it a `SectionBody`.
 */
export function StatGrid({
  columns,
  className,
  children,
}: {
  /** 4 stands as two rows of two on a phone; 1 for a single figure (the one a dialog is about, `Stat size="xl"`; the change in the history comparison). */
  columns: 1 | 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  return (
    <dl className={cn('tabular grid gap-x-2 gap-y-4 text-center', COLUMNS[columns], className)}>
      {children}
    </dl>
  );
}

const VALUE_SIZE = {
  md: 'text-stat',
  // The one big figure of a card or view (expenditure, the change in the history comparison).
  lg: 'text-stat-lg',
  // The figure a dialog is about (the weight dialog).
  xl: 'text-stat-xl',
} as const;

const TONE = {
  good: 'text-good-text',
  over: 'text-over',
  warn: 'text-warn-text',
  primary: 'text-primary',
} as const;

/**
 * One figure: its label above (12 px grey), the figure (20 px bold, `lg` 30, `xl` 36), the unit small
 * behind it, and optional grey lines under it (`sub`, 11 px). Nothing is cut off: a string wraps; a list
 * is one line per entry ("84 kg am 18.12.", "BMI 25,4"), and an entry too long for its column wraps.
 */
export function Stat({
  label,
  value,
  unit,
  sub,
  tone,
  size = 'md',
  align = 'center',
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  /** Right behind the figure, small and grey ("kg", "kcal"). */
  unit?: string;
  /** One line or a list of short lines (one each); both wrap when the column is too narrow. */
  sub?: ReactNode | readonly ReactNode[];
  tone?: keyof typeof TONE;
  size?: keyof typeof VALUE_SIZE;
  /** `start` for figures that read from the left (expenditure, the history comparison, the recalculation card). */
  align?: 'center' | 'start';
  className?: string;
}) {
  return (
    // One div per figure: the only wrapper a dl allows around its dt/dd groups.
    <div className={cn('min-w-0', align === 'start' && 'text-left', className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('font-bold', VALUE_SIZE[size], tone && TONE[tone])}>
        {value}
        {unit && (
          <span className={cn('font-semibold text-muted-foreground', size === 'xl' ? 'text-lg' : 'text-sm')}>
            {'\u00a0' + unit}
          </span>
        )}
      </dd>
      {Array.isArray(sub)
        ? sub.filter(Boolean).map((line, i) => (
            <dd key={i} data-slot="stat-sub" className="text-micro break-words text-muted-foreground">
              {line}
            </dd>
          ))
        : sub && (
            <dd data-slot="stat-sub" className="text-micro break-words text-muted-foreground">
              {sub as ReactNode}
            </dd>
          )}
    </div>
  );
}
