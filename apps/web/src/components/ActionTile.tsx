import type { ComponentProps, ReactNode } from 'react';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * A big tile with an icon that starts something (plus sheet, a camera that is missing, a meal's
 * photo, "Etikett fotografieren"). Vertical: at least 96 px high (`square`: as high as wide on a phone,
 * the three tiles of the plus sheet), icon 32 px over the word. Horizontal: at least 64 px, icon left,
 * `detail` a grey line under the word. `tone="primary"`: the filled tile of the main way.
 */
export function ActionTile({
  icon,
  label,
  detail,
  tone = 'default',
  orientation = 'vertical',
  square,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'children'> & {
  icon: ReactNode;
  label: ReactNode;
  detail?: ReactNode;
  tone?: 'default' | 'primary';
  orientation?: 'vertical' | 'horizontal';
  square?: boolean;
}) {
  const vertical = orientation === 'vertical';
  return (
    <button
      type="button"
      className={cn(
        'flex touch-manipulation rounded-lg border font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-8 [&_svg]:shrink-0',
        vertical
          ? cn(
              'min-h-24 flex-col items-center justify-center gap-2 p-2 text-center text-sm',
              square && 'aspect-square sm:aspect-auto',
            )
          : 'min-h-16 w-full items-center gap-3 px-4 py-3 text-left text-base',
        tone === 'primary'
          ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background'
          : cn('bg-background [&_svg]:text-primary', choiceHoverClass),
        className,
      )}
      {...props}
    >
      {icon}
      {vertical ? (
        <span className="leading-tight text-balance">{label}</span>
      ) : (
        <span className="min-w-0">
          <span className="block font-semibold">{label}</span>
          {detail && <span className="block text-sm font-normal text-muted-foreground">{detail}</span>}
        </span>
      )}
    </button>
  );
}
