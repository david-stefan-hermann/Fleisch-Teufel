import { IconPinned } from '@/components/icons';

/**
 * The mark of a pinned thing: the pin in `primary`, 16 px. A row shows it only through `RowTitle`, fixed
 * before the name; it is hidden from screen readers there, which hear ", angepinnt" after the name. A
 * sign, never a button: pinning happens by the swipe and the pin item of a head's ⋯ (`HeadMenu`).
 */
export function PinMark() {
  return (
    <IconPinned
      aria-hidden
      data-pin-mark=""
      // A sign inside the text, never the row's end sign (`e2e/rowEnds.ts`).
      data-row-picture=""
      className="size-4 shrink-0 text-primary"
    />
  );
}
