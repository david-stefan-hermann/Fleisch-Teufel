import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ActionTile } from '@/components/ActionTile';
import { IconAdd, IconTraining, IconWeight } from '@/components/icons';
import { ScanFoodIcon } from '@/components/ScanFoodIcon';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/desktop/Popover';
import type { ShellApi } from './shellContext';

/** How long the mouse rests on the button before the menu opens, and how long it may leave it. */
const OPEN_MS = 80;
const LEAVE_MS = 300;

let openNow: (() => void) | null = null;
/** The key "E": the menu in the head of the page, with the focus in it. False where the page's head has none. */
export function openLogMenu(): boolean {
  openNow?.();
  return openNow !== null;
}

/**
 * "Eintragen" in the head of a page: the three tiles of the phone's add sheet (`AddSheet`) in its order. It opens when the
 * mouse is over it and closes a moment after it left; a click or a key keeps it open.
 */
export function LogMenu({ shell }: { shell: ShellApi }) {
  const [open, setOpen] = useState(false);
  /** Clicked or opened by key: the mouse does not close it any more. */
  const [held, setHeld] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const later = (ms: number, f: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(f, ms);
  };
  const hold = () => {
    clearTimeout(timer.current);
    setHeld(true);
    setOpen(true);
    // If it was open already nobody else brings the focus in.
    primary.current?.focus({ preventScroll: true });
  };
  const close = () => {
    clearTimeout(timer.current);
    setOpen(false);
    setHeld(false);
  };
  const latest = useRef(hold);
  useEffect(() => {
    latest.current = hold;
  });
  useEffect(() => {
    const open = () => latest.current();
    openNow = open;
    return () => {
      if (openNow === open) openNow = null;
    };
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const items = [
    { key: 'g', label: 'Gewicht eintragen', icon: IconWeight, run: shell.openWeight },
    { key: 'e', label: 'Essen eintragen', icon: ScanFoodIcon, run: () => shell.openLog(), primary: true },
    { key: 't', label: 'Training eintragen', icon: IconTraining, run: shell.openTraining },
  ];
  const mouse = (e: PointerEvent) => e.pointerType === 'mouse';
  const leave = (e: PointerEvent) => mouse(e) && !held && later(LEAVE_MS, close);
  const pick = (run: () => void) => {
    close();
    run();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const item = !e.ctrlKey && !e.metaKey && !e.altKey && items.find((i) => i.key === e.key.toLowerCase());
    if (step) {
      const all = [...e.currentTarget.querySelectorAll('button')];
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(at + step + all.length) % all.length]?.focus();
    } else if (item) pick(item.run);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <Popover open={open} onOpenChange={(o) => !o && close()}>
      <PopoverTrigger asChild>
        <Button
          ref={button}
          onPointerEnter={(e) => mouse(e) && !open && later(OPEN_MS, () => setOpen(true))}
          onPointerLeave={leave}
          onClick={(e) => {
            e.preventDefault();
            if (open && held) close();
            else hold();
          }}
        >
          <IconAdd aria-hidden />
          Eintragen
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Eintragen"
        data-log-menu=""
        opener={() => button.current}
        className="grid grid-cols-3 gap-3"
        onPointerEnter={() => clearTimeout(timer.current)}
        onPointerLeave={leave}
        onKeyDown={onKey}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          // Only passed over: the focus stays where someone writes.
          if (held) primary.current?.focus({ preventScroll: true });
        }}
      >
        {items.map((i) => (
          <ActionTile
            key={i.key}
            ref={i.primary ? primary : undefined}
            tone={i.primary ? 'primary' : 'default'}
            icon={<i.icon aria-hidden />}
            label={i.label}
            className="w-30"
            onClick={() => pick(i.run)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}
