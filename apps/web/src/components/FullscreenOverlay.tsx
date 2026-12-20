import { IconClose } from '@/components/icons';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PageFooter } from '@/components/PageFooter';
import { Button } from '@/components/ui/button';
import { focusOrigin, returnFocus } from '@/components/ui/focusReturn';

/** Live regions stay usable under the layer: the toaster ("Rückgängig" of a toast the layer caused). */
const KEEP = 'section[aria-live]';

/**
 * Makes everything outside `layer` inert (no focus, no tap, out of the accessibility tree) and returns
 * what it marked, so the cleanup lifts exactly that. Walks down only into the elements that hold the layer
 * or a live region; elements that were inert already are left alone.
 */
function inertOutside(layer: Element): Element[] {
  const keep = [layer, ...document.querySelectorAll(KEEP)];
  const marked: Element[] = [];
  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (keep.includes(child) || child.hasAttribute('inert')) continue;
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK'].includes(child.tagName)) continue;
      if (keep.some((k) => child.contains(k))) walk(child);
      else {
        child.setAttribute('inert', '');
        marked.push(child);
      }
    }
  };
  walk(document.body);
  return marked;
}

/**
 * Full-screen layer above the current page (barcode scan and label photos in the custom food
 * editor): own header with the title and an X, content, optional sticky footer. The page below
 * stays mounted with its form state but inert while the layer shows, so focus, taps and the screen reader
 * stay inside the layer (a modal dialog). Escape (unless a layer inside took it) and the X call `onClose`;
 * focus starts on the X and returns to the element that opened the layer (`focusReturn`).
 */
export function FullscreenOverlay({
  title,
  onClose,
  closeLabel = 'Schließen',
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const close = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const opener = focusOrigin();
    const marked = layer.current ? inertOutside(layer.current) : [];
    close.current?.focus();
    // A select or dialog inside the layer closes itself on Escape and marks the event as handled.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const el of marked) el.removeAttribute('inert');
      returnFocus(opener);
    };
  }, []);
  return createPortal(
    <div
      ref={layer}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-background"
    >
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/85 pt-[var(--safe-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-1 px-2">
          <span className="w-2" />
          <h1 id={titleId} className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">
            {title}
          </h1>
          <Button ref={close} variant="ghost" size="icon" onClick={onClose} aria-label={closeLabel}>
            <IconClose className="size-6" aria-hidden />
          </Button>
        </div>
      </header>
      <div
        className={
          footer
            ? 'mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-4'
            : 'mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-[calc(var(--safe-bottom)+1.5rem)]'
        }
      >
        {children}
      </div>
      {footer && <PageFooter>{footer}</PageFooter>}
    </div>,
    document.body,
  );
}
