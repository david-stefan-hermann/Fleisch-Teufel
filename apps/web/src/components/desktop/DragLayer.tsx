import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { IconForward } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useDragState } from './drag';

/** Room between card and pointer: it never covers the spot the pointer names. */
const OFF = { x: 14, y: 18 };
const EDGE = 8;

/** Upper left corner of the card: right below the pointer, on its other side where there is no room. */
export function cardPlace(
  pointer: { x: number; y: number },
  card: { width: number; height: number },
  view: { width: number; height: number },
): { x: number; y: number } {
  const side = (p: number, size: number, room: number, off: number) =>
    Math.max(EDGE, p + off + size > room - EDGE ? p - off - size : p + off);
  return {
    x: side(pointer.x, card.width, view.width, OFF.x),
    y: side(pointer.y, card.height, view.height, OFF.y),
  };
}

/**
 * The card at the pointer while something is dragged: what it is and where it goes. Opaque, always the same width,
 * whole on the screen. It stands once in the frame and is filled through `drag.ts`; moving it renders nothing.
 */
export function DragLayer() {
  const state = useDragState();
  const card = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const place = () => {
    const el = card.current;
    if (!el) return;
    const { x, y } = cardPlace(
      pointer.current,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: innerWidth, height: innerHeight },
    );
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      place();
    };
    window.addEventListener('pointermove', move, true);
    return () => window.removeEventListener('pointermove', move, true);
  }, []);
  useLayoutEffect(place);
  if (!state) return null;
  const { item, to } = state;
  const several = (item.count ?? 1) > 1;
  return createPortal(
    <div
      ref={card}
      data-drag-card=""
      className="pointer-events-none fixed top-0 left-0 z-50 w-64 overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-lg"
    >
      <div className="flex items-start gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold break-words">{item.name}</p>
          {item.detail && <p className="tabular truncate text-xs text-muted-foreground">{item.detail}</p>}
        </div>
        {item.copy && <Badge variant="outline">Kopie</Badge>}
        {several && <Badge className="tabular bg-primary text-primary-foreground">{item.count}</Badge>}
      </div>
      <p
        role="status"
        className={cn(
          'flex min-h-8 items-center gap-1.5 border-t border-border px-3 py-1 text-sm',
          to ? 'bg-primary/12 font-semibold' : 'text-muted-foreground',
        )}
      >
        {to && <IconForward className="size-4 shrink-0 text-primary" aria-hidden />}
        <span className="truncate">{to ?? 'Kein Ziel'}</span>
      </p>
    </div>,
    document.body,
  );
}
