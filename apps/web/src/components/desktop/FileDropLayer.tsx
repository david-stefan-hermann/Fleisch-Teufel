import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { aimAt, giveTo, type Aim } from '@/components/dropPlaces';
import { IconUpload } from '@/components/icons';
import { onlyImages } from '@/lib/imageFiles';

interface Shown {
  several: boolean;
  /** `null`: the whole browser window. */
  box: { left: number; top: number; width: number; height: number } | null;
}

/** The drop state for what takes the files, as far as it is in the browser window. */
function shownFor(aim: Aim | null): Shown | null {
  if (!aim) return null;
  const several = aim.place.use().multiple;
  if (!aim.frame) return { several, box: null };
  const r = aim.frame.getBoundingClientRect();
  const left = Math.max(0, r.left);
  const top = Math.max(0, r.top);
  return {
    several,
    box: {
      left,
      top,
      width: Math.min(window.innerWidth, r.right) - left,
      height: Math.min(window.innerHeight, r.bottom) - top,
    },
  };
}

const same = (a: Shown | null, b: Shown | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Takes image files dragged from the computer onto the window, for the photo places of the app (`FileInput`, `FileDrop`);
 * which one takes them is decided in `dropPlaces.ts`. Stands once, around all pages of the desktop variant: while it does, no
 * dropped file opens in the browser, also where nothing takes it. Dragged text, links and whatever is dragged out of the
 * page itself stay as they are.
 */
export function FileDropLayer() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    // Every child the pointer enters fires an enter before the leave of the one before.
    let depth = 0;
    // A drag that began in this page: browsers count a dragged picture as a file.
    let own = false;
    const show = (next: Shown | null) => setShown((now) => (same(now, next) ? now : next));
    const end = () => {
      depth = 0;
      show(null);
    };
    const filesOf = (e: DragEvent) =>
      !own && e.dataTransfer?.types.includes('Files') ? e.dataTransfer : null;
    const listeners = {
      dragstart: (e: DragEvent) => {
        if (!e.defaultPrevented) own = true;
      },
      dragend: () => {
        own = false;
        end();
      },
      dragenter: (e: DragEvent) => {
        if (!filesOf(e)) return;
        e.preventDefault();
        depth += 1;
        show(shownFor(aimAt(e.target)));
      },
      dragover: (e: DragEvent) => {
        const data = filesOf(e);
        if (!data) return;
        e.preventDefault();
        const aim = aimAt(e.target);
        data.dropEffect = aim ? 'copy' : 'none';
        show(shownFor(aim));
      },
      dragleave: (e: DragEvent) => {
        if (!filesOf(e)) return;
        depth = Math.max(0, depth - 1);
        if (depth === 0) show(null);
      },
      drop: (e: DragEvent) => {
        const data = filesOf(e);
        if (!data) return;
        e.preventDefault();
        end();
        const aim = aimAt(e.target);
        if (!aim) return;
        const images = onlyImages([...data.files]);
        if (images.length) giveTo(aim.place, images);
      },
      // No pointer moves during a drag: one that does is over, also without a last event.
      pointermove: () => {
        own = false;
        end();
      },
    };
    const entries = Object.entries(listeners) as [string, EventListener][];
    for (const [type, listener] of entries) window.addEventListener(type, listener);
    return () => {
      for (const [type, listener] of entries) window.removeEventListener(type, listener);
    };
  }, []);
  if (!shown) return null;
  // At the end of `body`, so it stands over the window that takes the files.
  return createPortal(
    <div
      data-file-drop=""
      className={`pointer-events-none fixed z-50 ${shown.box ? '' : 'inset-0 p-2'}`}
      style={shown.box ?? undefined}
    >
      <div className="flex size-full items-center justify-center rounded-lg border-2 border-primary bg-primary/10">
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border bg-card px-5 py-4 text-base font-semibold whitespace-nowrap text-card-foreground shadow-lg"
        >
          <IconUpload aria-hidden className="size-5 text-primary" />
          {shown.several ? 'Fotos hier ablegen' : 'Foto hier ablegen'}
        </p>
      </div>
    </div>,
    document.body,
  );
}
