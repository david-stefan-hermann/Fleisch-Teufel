import { useEffect, useRef, useState } from 'react';
import { IconUpload } from '@/components/icons';

/** A dialog or window over the page: nothing is taken past it. */
const COVER = ':is([role="dialog"], [role="alertdialog"]):not([data-state="closed"])';

/**
 * Takes files dragged from the computer onto the window, for a page that has one use for them; draws nothing until a
 * file is over the page, then the drop state with `label`. While it is mounted no dropped file opens in the browser.
 * Dragged text, links and whatever is dragged out of the page itself stay as they are.
 */
export function FileDrop({ label, onFiles }: { label: string; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    // Every child the pointer enters fires an enter before the leave of the one before.
    let depth = 0;
    // A drag that began in this page: browsers count a dragged picture as a file.
    let own = false;
    const end = () => {
      depth = 0;
      setOver(false);
    };
    const filesOf = (e: DragEvent) =>
      !own && e.dataTransfer?.types.includes('Files') ? e.dataTransfer : null;
    const covered = () => document.querySelector(COVER) !== null;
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
        setOver(!covered());
      },
      dragover: (e: DragEvent) => {
        const data = filesOf(e);
        if (!data) return;
        e.preventDefault();
        const no = covered();
        data.dropEffect = no ? 'none' : 'copy';
        setOver(!no);
      },
      dragleave: (e: DragEvent) => {
        if (!filesOf(e)) return;
        depth = Math.max(0, depth - 1);
        if (depth === 0) setOver(false);
      },
      drop: (e: DragEvent) => {
        const data = filesOf(e);
        if (!data) return;
        e.preventDefault();
        end();
        const files = [...data.files];
        if (files.length && !covered()) latest.current(files);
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
  if (!over) return null;
  return (
    <div data-file-drop="" className="pointer-events-none fixed inset-0 z-50 p-2">
      <div className="flex size-full items-center justify-center rounded-lg border-2 border-primary bg-primary/10">
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border bg-card px-5 py-4 text-base font-semibold text-card-foreground shadow-lg"
        >
          <IconUpload aria-hidden className="size-5 text-primary" />
          {label}
        </p>
      </div>
    </div>
  );
}
