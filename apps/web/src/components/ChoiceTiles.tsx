import { useRef, type ReactNode } from 'react';
import { FileInput } from '@/components/FileInput';
import { IconClose } from '@/components/icons';
import { chooseByArrow } from '@/components/RangeSwitch';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

export interface ChoiceTile<T extends string> {
  value: T;
  label: string;
  picture: ReactNode;
  /** Loading: the tile pulses. */
  busy?: boolean;
  /** A round X at the corner (an uploaded figure); asks first where there is no way back. */
  onRemove?: () => void;
  removeLabel?: string;
}

const TILE =
  'relative grid w-full min-w-0 justify-items-center gap-2 rounded-lg border border-border p-3 pb-2.5 text-center text-sm font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none';

/**
 * One of a few options shown as a picture (app icon, assistant figure): tiles in a grid, the chosen
 * one framed in red. A radio group like `ChoiceList`: arrow keys move and choose (`chooseByArrow`), only
 * the chosen tile (else the first) is in the tab order, a tap on the chosen tile changes nothing. `add` puts a last tile that picks a
 * file (an own figure).
 *
 * The radio group holds only the radios: the X of a tile and the add tile lie in a second layer on the
 * same grid tracks (`subgrid`), so they sit on their tile without being children of the group.
 */
export function ChoiceTiles<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 3,
  add,
}: {
  /** The accessible name of the group. */
  label: string;
  options: readonly ChoiceTile<T>[];
  value: T | null;
  onChange: (value: T) => void;
  columns?: 2 | 3;
  add?: { label: string; picture: ReactNode; accept: string; onFile: (file: File) => void; busy?: boolean };
}) {
  const file = useRef<HTMLInputElement>(null);
  const rows = Math.max(1, Math.ceil((options.length + (add ? 1 : 0)) / columns));
  // Both layers span every row of the outer grid and share its tracks.
  const layer = { gridRow: `1 / span ${rows}` };
  const layerClass = 'col-span-full col-start-1 grid grid-cols-subgrid grid-rows-subgrid';
  const chosenIndex = options.findIndex((o) => o.value === value);
  const overlay = add || options.some((o) => o.onRemove);
  return (
    <div className={cn('grid gap-2.5', columns === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
      <div
        role="radiogroup"
        aria-label={label}
        onKeyDown={(e) => chooseByArrow(e, (radio) => onChange(radio.dataset.value as T))}
        className={layerClass}
        style={layer}
      >
        {options.map((o, i) => {
          const chosen = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={chosen}
              aria-label={o.label}
              data-value={o.value}
              data-state={chosen ? 'checked' : 'unchecked'}
              tabIndex={i === (chosenIndex < 0 ? 0 : chosenIndex) ? 0 : -1}
              onClick={() => !chosen && onChange(o.value)}
              className={cn(
                TILE,
                choiceHoverClass,
                'data-[state=checked]:border-primary data-[state=checked]:inset-ring-1 data-[state=checked]:inset-ring-primary',
              )}
            >
              <span className="grid h-16 place-items-center" aria-hidden>
                {o.picture}
              </span>
              <span className="hyphens-auto">{o.label}</span>
              {o.busy && (
                <span className="absolute inset-0 animate-pulse rounded-lg bg-background/60 motion-reduce:animate-none" />
              )}
            </button>
          );
        })}
      </div>
      {overlay && (
        <div className={cn(layerClass, 'pointer-events-none')} style={layer}>
          {options.map((o) => (
            <div key={o.value} className="relative">
              {o.onRemove && (
                // Inside the corner of its tile: the 46 px area reaches 5 px over the tile edge, less
                // than half the 10 px gap, so it never covers a neighbouring tile.
                <button
                  type="button"
                  aria-label={o.removeLabel ?? `„${o.label}“ löschen`}
                  onClick={o.onRemove}
                  className="pointer-events-auto absolute top-1 right-1 grid size-7 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm after:absolute after:-inset-[9px] after:content-[''] focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none"
                >
                  <IconClose className="size-4" aria-hidden />
                </button>
              )}
            </div>
          ))}
          {add && (
            <div className="pointer-events-auto">
              <button
                type="button"
                disabled={add.busy}
                onClick={() => file.current?.click()}
                className={cn(TILE, 'h-full', choiceHoverClass, 'disabled:opacity-50')}
              >
                <span className="grid h-16 place-items-center" aria-hidden>
                  {add.picture}
                </span>
                {add.label}
              </button>
              <FileInput
                ref={file}
                accept={add.accept}
                disabled={add.busy}
                onFiles={([f]) => f && add.onFile(f)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
