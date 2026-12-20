import { Link, type LinkProps } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * A photo with up to two lines under it, the whole tile one tap target (plan K17, design system Z22):
 * the days on the progress page (`width={76}`, opens the photo page) and the gallery of the history
 * view (`width="fill"`, opens the big view). `image` fills a 3:4 box with rounded corners (pass the
 * image with `className="size-full"`). The first line is in the ink of the text, the second grey; both
 * 12 px and cut at the end. A bare photo in a row of photos is a `PhotoButton`.
 */
export function PhotoTile({
  image,
  lines,
  width,
  to,
  onClick,
  className,
  'aria-label': ariaLabel,
}: {
  image: ReactNode;
  lines: readonly ReactNode[];
  width: 76 | 'fill';
  to?: LinkProps;
  onClick?: () => void;
  className?: string;
  'aria-label'?: string;
}) {
  const tileClass = cn(
    'tabular flex flex-col gap-1 rounded-md p-1 pb-1.5 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none',
    choiceHoverClass,
    width === 76 ? 'w-21 text-center' : 'w-full text-left',
    className,
  );
  const body = (
    <>
      <span className="block aspect-[3/4] w-full overflow-hidden rounded-md">{image}</span>
      {lines.slice(0, 2).map((line, k) => (
        <span
          key={k}
          className={cn('block truncate text-xs leading-tight', k > 0 && 'text-muted-foreground')}
        >
          {line}
        </span>
      ))}
    </>
  );
  if (to)
    return (
      <Link {...to} aria-label={ariaLabel} className={tileClass}>
        {body}
      </Link>
    );
  return (
    <button type="button" aria-label={ariaLabel} onClick={onClick} className={tileClass}>
      {body}
    </button>
  );
}
