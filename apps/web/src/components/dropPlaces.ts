import { useEffect, useRef, type RefObject } from 'react';

/** What a place does with image files dropped on it. */
export interface DropUse {
  /** Takes several photos; otherwise the first image counts. */
  multiple: boolean;
  /** Its button is locked: nothing is taken. */
  disabled: boolean;
  onFiles: (files: File[]) => void;
  /** The button only opens a step: the first library field that appears in it gets the files. */
  opens?: boolean;
}

export interface DropPlace {
  /** An element in the place; what stands around it (its parent) is the area of the place. */
  marker: () => Element | null;
  use: () => DropUse;
}

/** All photo places that are on the page. The phone fills this too, but only `FileDropLayer` listens. */
const places = new Set<DropPlace>();

/** How long a step may take to open (another page, a file of its own to load). */
const STEP_MS = 5000;
/** Files dropped on a button that opens a step, until the library field of that step is there. */
let handOver: { files: File[]; until: number } | null = null;

/** Gives dropped images to a place, the same way as if they had been picked with its button. */
export function giveTo(place: DropPlace, images: File[]) {
  const { multiple, opens, onFiles } = place.use();
  const files = multiple ? images : images.slice(0, 1);
  handOver = opens ? { files, until: Date.now() + STEP_MS } : null;
  onFiles(files);
}

function register(place: DropPlace): () => void {
  places.add(place);
  if (handOver && !place.use().opens)
    // After the step has mounted with all its effects.
    queueMicrotask(() => {
      if (!handOver || !places.has(place) || place.use().disabled) return;
      const { files, until } = handOver;
      handOver = null;
      if (Date.now() < until) giveTo(place, files);
    });
  return () => void places.delete(place);
}

/** Makes an element a photo place while it is on the page; `null`: it is none. */
export function useDropPlace(marker: RefObject<Element | null>, use: DropUse | null) {
  const latest = useRef(use);
  useEffect(() => {
    latest.current = use;
  });
  const on = use !== null;
  useEffect(
    () => (on ? register({ marker: () => marker.current, use: () => latest.current! }) : undefined),
    [on, marker],
  );
}

/** An open window, dialog or sheet. A surface at a button (`Popover`) has the role too, but covers nothing. */
const LAYER =
  ':is([role="dialog"], [role="alertdialog"]):not([data-state="closed"], [data-slot="popover-content"])';

export interface Aim {
  place: DropPlace;
  /** What the drop state frames: the window, the page or the place; `null`: the whole browser window. */
  frame: Element | null;
}

/**
 * Who takes files dropped at `target`. Only the topmost window counts, without one the page. Its one photo place takes
 * them wherever they are dropped; of several the one under the pointer does.
 */
export function aimAt(target: EventTarget | null): Aim | null {
  // Every layer hangs at the end of `body` when it opens: the last one is on top.
  const layer = [...document.querySelectorAll(LAYER)].at(-1) ?? null;
  const here = [...places].flatMap((place) => {
    const marker = place.marker();
    const area = marker?.parentElement;
    return marker && area && (!layer || layer.contains(marker)) ? [{ place, marker, area }] : [];
  });
  const only = here.length === 1 ? here[0]! : null;
  if (only) {
    if (only.place.use().disabled) return null;
    return { place: only.place, frame: only.marker.closest('[data-phone]') ?? layer };
  }
  const under = here.filter(({ area }) => target instanceof Node && area.contains(target));
  // A place inside another one: the inner one.
  const hit = under.find(({ area }) => !under.some((o) => o.area !== area && area.contains(o.area)));
  return hit && !hit.place.use().disabled ? { place: hit.place, frame: hit.area } : null;
}
