import { createContext, use, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Look = { dense: boolean; size: 'sm' | 'xs'; onPhoto: boolean };
const LookContext = createContext<Look>({ dense: false, size: 'sm', onPhoto: false });

/**
 * Label and value pairs (plan K3, design system Z4): the label on the left in grey, the value on the
 * right. Default: rows of 48 px with dividers and 16 px side padding, edge to edge in a card (account,
 * data and sync, steps). `dense`: rows of 28 px without dividers or side padding, inside a card's
 * content or a side panel (the calorie calculation, the history panels). `size="xs"`: the nutrient
 * tables (12 px, thin dividers). `onPhoto`: on the dark big photo view.
 */
export function KeyValueList({
  dense = false,
  size = 'sm',
  onPhoto = false,
  className,
  children,
  ...aria
}: {
  dense?: boolean;
  size?: 'sm' | 'xs';
  onPhoto?: boolean;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
  'data-testid'?: string;
}) {
  // A nutrient table is always dense.
  const isDense = dense || size === 'xs';
  return (
    <LookContext value={{ dense: isDense, size, onPhoto }}>
      <dl
        {...aria}
        className={cn(
          'tabular grid',
          !isDense && 'divide-y divide-border/70',
          size === 'xs' && 'divide-y divide-border/40',
          className,
        )}
      >
        {children}
      </dl>
    </LookContext>
  );
}

const TONE = {
  over: 'text-over',
  good: 'text-good-text',
  muted: 'text-muted-foreground',
} as const;

/**
 * One pair. `strong` is the result of a calculation (last row: a line above it, the value as a
 * figure); `trailing` is one icon `Button` at the end (the steps page's refresh) or a `RowIcon`, centred
 * in a 44 px place 8 px before the edge, so its glyph stands on the end line of the rows (`RowEnd`).
 */
export function KeyValueRow({
  label,
  value,
  strong = false,
  tone,
  trailing,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean;
  /** `muted` greys the whole row (a value that does not count). */
  tone?: keyof typeof TONE;
  trailing?: ReactNode;
  className?: string;
}) {
  const { dense, size, onPhoto } = use(LookContext);
  const labelTone = onPhoto ? 'text-on-photo-muted' : 'text-muted-foreground';
  return (
    // One div per dt/dd pair, directly in the dl (the only wrapper a dl allows).
    <div
      className={cn(
        size === 'xs' ? 'text-xs' : 'text-sm',
        'flex justify-between gap-3',
        trailing ? 'items-center' : 'items-baseline',
        // A value of two lines keeps 12 px above and below (it once stuck to the top of the card).
        dense ? (size === 'xs' ? 'py-1.5' : 'py-1') : 'min-h-12 items-center px-4 py-3',
        !dense && trailing && 'pr-2',
        strong && 'mt-1 border-t border-border pt-2',
        onPhoto && 'text-on-photo',
        tone === 'muted' && labelTone,
        className,
      )}
    >
      {/* The key keeps its width ("E-Mail" once broke into "E-" and "Mail"); only a key longer than
          three fifths of the row (a nutrient's full name, a bolus condition) wraps. The value takes
          the rest and wraps, a long word anywhere (an e-mail address). */}
      <dt className={cn('max-w-3/5 shrink-0', strong ? 'font-semibold' : labelTone)}>{label}</dt>
      <dd
        className={cn(
          'min-w-0 flex-1 text-right wrap-anywhere',
          strong ? 'text-stat font-bold' : size === 'xs' ? '' : 'font-medium',
          tone && tone !== 'muted' && TONE[tone],
          trailing && 'ml-auto flex items-center justify-end gap-3',
        )}
      >
        {/* The button stays in the dd: a dl allows only dt and dd in a pair's div. */}
        {trailing ? (
          <>
            <span className="min-w-0">{value}</span>
            {/* A 44 px place ending 8 px before the edge: the glyph of a 40 px button or a `RowIcon`
                stands on the end line of the rows (`RowEnd`). */}
            <span className="-my-1 flex w-11 shrink-0 justify-center">{trailing}</span>
          </>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
