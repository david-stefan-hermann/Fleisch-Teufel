import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

function Slot({ box }: { box: HTMLElement }) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    place.current!.append(box);
  }, [box]);
  return <div ref={place} className="contents" />;
}

/**
 * Something that stands in the page (`host`) or, without a place there, in a window (`frame`), and moves between the two
 * with everything typed in it: its elements are moved, not drawn anew.
 */
export function Movable({
  host,
  frame,
  children,
}: {
  host: HTMLElement | null;
  frame: (content: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const [box] = useState(() => {
    const el = document.createElement('div');
    el.className = 'h-full min-h-0';
    return el;
  });
  const slot = <Slot box={box} />;
  return (
    <>
      {host ? createPortal(slot, host) : frame(slot)}
      {createPortal(children, box)}
    </>
  );
}
