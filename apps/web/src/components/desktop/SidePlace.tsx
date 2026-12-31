import type { ReactNode, Ref } from 'react';

/**
 * The area at the right of a page for the app's own editor (`panel` of `DesktopPage` with `panelStays`), as wide as a
 * phone page in a window. `place`: the element the editor moves into; `children` show while there is none.
 */
export function SidePlace({ place, children }: { place: Ref<HTMLDivElement>; children?: ReactNode }) {
  return (
    <div className="relative h-full w-[var(--phone-w)] shrink-0 overflow-hidden rounded-lg border border-border/70 bg-background shadow-card">
      {children}
      <div ref={place} className="absolute inset-0 empty:hidden" />
    </div>
  );
}
