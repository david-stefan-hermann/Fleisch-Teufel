import { useRouter } from '@tanstack/react-router';
import { use, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useEscape } from '@/components/desktop/escape';
import { Movable } from '@/components/desktop/Movable';
import { SidePlace } from '@/components/desktop/SidePlace';
import { Dialog } from '@/components/ui/dialog';
import { deskKey } from '@/lib/deskStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { PanelContext } from '../frame/panel';
import { createPhone, type Phone } from '../frame/phone';
import { escapePhone, PhoneDialog } from '../frame/PhoneWindow';
import { PhoneView } from '../frame/PhoneView';
import type { PhoneTarget } from '../frame/shellContext';

/** From this width on the editor stands beside the list, below it in a window. */
const WIDE = '(min-width: 1280px)';
/** How long the first page of the editor may take to say that it holds something unsaved. */
const MOUNT_MS = 600;
const STEP_MS = 25;

const never = () => () => {};

/** What the editor of a list shows, per tab: a reload finds a draft begun there again. */
const placeKey = (path: string) => deskKey(`editor.${path}`);
function readPlace(path: string): string | null {
  try {
    return sessionStorage.getItem(placeKey(path));
  } catch {
    return null;
  }
}
function writePlace(path: string, href: string | null) {
  try {
    if (href === null) sessionStorage.removeItem(placeKey(path));
    else sessionStorage.setItem(placeKey(path), href);
  } catch {
    // Storage blocked: a reload starts with the top row.
  }
}

async function until(done: () => boolean) {
  for (let left = MOUNT_MS; left > 0 && !done(); left -= STEP_MS)
    await new Promise((r) => setTimeout(r, STEP_MS));
}

/**
 * Back to the first page of the editor. A page below (the search for an ingredient) knows nothing of what the first one
 * holds, so that one is shown again, and waited for, before anything is asked. False when a page is kept.
 */
async function toFirst(phone: Phone) {
  if (phone.index() <= 1) return true;
  while (phone.index() > 1) {
    const at = phone.index();
    await phone.back();
    if (phone.index() >= at) return false;
  }
  await until(phone.dirty);
  return true;
}

/** Closes the editor, asking about unsaved changes; false when the person keeps editing. */
async function leaveEditor(phone: Phone | null) {
  if (!phone || phone.closed()) return true;
  if (!(await toFirst(phone))) return false;
  await phone.close();
  return phone.closed();
}

/**
 * The app's own editor beside a list: the page of the phone app for the chosen thing (`PhoneView`), from 1280 px on fixed
 * at the right (`panel`), below that in a window. It is one and the same page in both places, so a new width keeps what was
 * typed; with unsaved changes the desktop page also stays when the window gets narrow. Another thing, another page of the
 * app and the browser's back ask first. After a reload it goes on with what is unsaved (`resume`). Fixed at the right it is never empty while `fallback` names something.
 */
export function useSideEditor({
  path,
  title,
  fallback,
  resume,
  ready,
  empty,
}: {
  /** The address of the list's page: going there is no leaving. */
  path: string;
  /** The name of the window for screen readers. */
  title: string;
  /** What the fixed editor shows once nothing is open; `last`: what it showed last (its address). */
  fallback: (last: string | null) => Promise<PhoneTarget | null>;
  /** After a reload: where the editor goes on when what it showed (its address) has a draft, else null. */
  resume: (last: string) => Promise<PhoneTarget | null>;
  /** Changes when `fallback` may answer differently (the list has arrived). */
  ready: unknown;
  /** Stands at the right while nothing can be shown (an empty collection). */
  empty?: ReactNode;
}) {
  const app = useRouter();
  const wide = useMediaQuery(WIDE);
  const [phone, setPhone] = useState<Phone | null>(null);
  const [place, setPlace] = useState<HTMLDivElement | null>(null);
  /** Under 1280 px: the person opened it, so it is a window. */
  const [asked, setAsked] = useState(false);
  const subscribe = useCallback(
    (f: () => void) => {
      if (!phone) return never();
      const ends = [phone.subscribe(f), phone.onDirty(f)];
      return () => ends.forEach((end) => end());
    },
    [phone],
  );
  const href = useSyncExternalStore(subscribe, () => (phone && !phone.closed() ? phone.hrefs()[0]! : null));
  const depth = useSyncExternalStore(subscribe, () => (phone && !phone.closed() ? phone.index() : 0));
  const dirty = useSyncExternalStore(subscribe, phone?.dirty ?? (() => false));
  const held = href !== null && (dirty || depth > 1);
  const shownInWindow = !wide && href !== null && (asked || held);
  // A width that changes under unsaved changes makes the window; a closed page or a wide window ends it.
  if (asked && (wide || href === null)) setAsked(false);
  else if (!asked && !wide && held) setAsked(true);

  const last = useRef<string | null>(null);
  useEffect(() => {
    if (href === null && last.current === null) return;
    if (href !== null) last.current = href;
    writePlace(path, href);
  }, [href, path]);
  /** Something of this hook is on its way; the editor is not filled meanwhile. */
  const busy = useRef(0);
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    busy.current++;
    try {
      return await action();
    } finally {
      busy.current--;
    }
  }, []);

  const show = useCallback(
    (target: PhoneTarget) =>
      run(async () => {
        if (!phone) {
          setPhone(createPhone(target));
          setAsked(true);
          return true;
        }
        const go = (replace: boolean) =>
          phone.router.navigate({ ...target, replace, ignoreBlocker: true } as never);
        if (phone.closed()) await go(false);
        else {
          if (!(await toFirst(phone))) return false;
          if (phone.hrefs()[0] !== phone.router.buildLocation(target as never).href) {
            if (!(await phone.ask())) return false;
            await go(true);
            // Built anew: nothing of the page before stays in the form.
            phone.renew();
          }
        }
        setAsked(true);
        return true;
      }),
    [phone, run],
  );
  const leave = useCallback(() => run(() => leaveEditor(phone)), [phone, run]);
  /** Asks about unsaved changes and stays on the page; false when the person keeps editing. */
  const settle = useCallback(
    () =>
      run(async () => {
        if (!phone || phone.closed()) return true;
        if (!(await toFirst(phone))) return false;
        const asks = phone.dirty();
        if (!(await phone.ask())) return false;
        if (asks) {
          // After "Verwerfen" the form still holds what was typed: built from the record again, or closing would ask.
          phone.renew();
          await until(() => !phone.dirty());
        }
        return true;
      }),
    [phone, run],
  );

  const latest = useRef({ fallback, resume });
  useEffect(() => {
    latest.current = { fallback, resume };
  });
  /** A draft of before the reload is looked for; nothing else fills the editor until that is known. */
  const [starting, setStarting] = useState(() => readPlace(path));
  useEffect(() => {
    if (starting === null) return;
    let live = true;
    const start = (target: PhoneTarget | null) => {
      if (!live) return;
      setStarting(null);
      if (!target) return;
      // Something opened meanwhile stays.
      setPhone((now) => now ?? createPhone(target));
      setAsked(true);
    };
    latest.current.resume(starting).then(start, () => start(null));
    return () => {
      live = false;
    };
  }, [starting]);
  useEffect(() => {
    if (!wide || starting !== null) return;
    let live = true;
    const fill = async () => {
      if (busy.current || (phone && !phone.closed())) return;
      const target = await latest.current.fallback(last.current);
      if (!live || !target || busy.current) return;
      if (!phone) setPhone((now) => now ?? createPhone(target));
      else if (phone.closed()) await phone.router.navigate({ ...target, ignoreBlocker: true } as never);
    };
    void fill();
    // Only once the closed page shows: before that the old one would still stand.
    const end = phone?.router.subscribe('onRendered', () => {
      if (phone.closed()) void fill();
    });
    return () => {
      live = false;
      end?.();
    };
  }, [phone, wide, ready, starting]);

  // Another page of the app and the browser's back.
  const guarded = held || shownInWindow;
  useEffect(() => {
    if (!guarded || !phone) return;
    return app.history.block({
      enableBeforeUnload: false,
      blockerFn: async ({ action, nextLocation }) => {
        if (action === 'BACK' && (phone.index() > 1 || shownInWindow)) {
          void phone.back();
          return true;
        }
        if (action === 'REPLACE' || nextLocation.pathname === path) return false;
        busy.current++;
        const left = await leaveEditor(phone);
        // Gone for good: the page leaves, nothing is filled any more.
        if (!left) busy.current--;
        return !left;
      },
    });
  }, [app, guarded, path, phone, shownInWindow]);

  // A window of the frame (the search of Ctrl K) may have written the same draft: the editor reads it again.
  const above = use(PanelContext).phone;
  const had = useRef(above);
  useEffect(() => {
    if (had.current && !above) phone?.renew();
    had.current = above;
  }, [above, phone]);

  useEscape(wide && depth > 1, () => escapePhone(phone!.back));

  const panel: ReactNode = wide && <SidePlace place={setPlace}>{href === null && empty}</SidePlace>;
  const layer: ReactNode = phone && (
    <>
      {held && <span hidden data-holds-page="" />}
      <Movable
        host={wide ? place : null}
        frame={(content) =>
          shownInWindow ? (
            <Dialog open>
              <PhoneDialog phone={phone} title={title}>
                {content}
              </PhoneDialog>
            </Dialog>
          ) : null
        }
      >
        <PhoneView phone={phone} stays={wide} />
      </Movable>
    </>
  );
  return {
    /** The address of what is open, null: nothing. */
    shown: wide || shownInWindow ? href : null,
    show,
    leave,
    settle,
    /** Closes without a fill in between, e.g. after what is shown was deleted. */
    close: useCallback(async () => void (await phone?.close()), [phone]),
    panel,
    layer,
  };
}
