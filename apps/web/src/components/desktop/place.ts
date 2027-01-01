import { useLayoutEffect, useRef } from 'react';

/** The place an element of its own (`box`, filled by a portal) stands in: it is moved there, not drawn anew. */
export function usePlace(box: HTMLElement) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    place.current!.append(box);
  }, [box]);
  return place;
}
