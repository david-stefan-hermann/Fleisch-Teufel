import type { ReactNode, Ref } from 'react';

/**
 * The fixed area at the right of a page (`panel` of `DesktopPage` with `panelStays`) with a place over it, in the same width
 * and height: a page of the phone's app that is open there covers the details (`Movable`), and leaves them as they were.
 */
export function PanelStack({
  place,
  covered,
  children,
}: {
  /** The element of the place over it. */
  place: Ref<HTMLDivElement>;
  covered: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative h-full w-84 shrink-0 2xl:w-90">
      {/* Only covered: the keyboard reaches what lies on top. */}
      <div inert={covered} className="h-full">
        {children}
      </div>
      <div
        ref={place}
        hidden={!covered}
        className="absolute inset-0 overflow-hidden rounded-lg border border-border/70 bg-background shadow-card"
      />
    </div>
  );
}
