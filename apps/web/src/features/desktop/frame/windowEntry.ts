import type { AnyRouter, HistoryLocation, RouterHistory } from '@tanstack/react-router';
import type { Phone } from './phone';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Tells the entry of an open window apart: the address stays the same. */
    layer?: string;
  }
}

let layer: string | null = null;
let removing: ReturnType<typeof setTimeout> | undefined;
let count = 0;
/** The browser is on its way back to the entry after a back button that was held up here. */
let returning: Promise<void> | null = null;
const holdUp = () => {
  returning = new Promise((done) => {
    const arrived = () => {
      returning = null;
      done();
    };
    window.addEventListener('popstate', arrived, { once: true });
  });
};

const isHere = (history: RouterHistory) => layer !== null && history.location.state.layer === layer;
const back = (history: RouterHistory) =>
  new Promise<void>((done) => {
    window.addEventListener('popstate', () => done(), { once: true });
    history.back({ ignoreBlocker: true });
  });

let looked = false;
/**
 * An entry of a window that is gone shows the same page as the one below: whoever loads the page on it, or comes back to it
 * from the page a window gave way to, goes on to the one below. Returns the end.
 */
export function skipLeftEntries(app: AnyRouter): () => void {
  const history = app.history as RouterHistory;
  const skip = () => {
    const { state } = history.location;
    if (state.layer && state.layer !== layer && state.__TSR_index > 0) history.back({ ignoreBlocker: true });
  };
  if (!looked) skip();
  looked = true;
  return history.subscribe(({ action }) => {
    if (action.type === 'BACK') skip();
  });
}

function put(app: AnyRouter) {
  const own = `${Date.now().toString(36)}.${++count}`;
  layer = own;
  return app.navigate({
    to: '.',
    search: true,
    hash: true,
    state: (state) => ({ ...state, layer: own }),
    resetScroll: false,
    ignoreBlocker: true,
  });
}

/**
 * The page below goes elsewhere (another day) with `go`: the window's entry is taken out first, so it is no stop in the
 * history, and stands above the new place afterwards while `stays()`.
 */
export async function moveBelow(
  app: AnyRouter,
  go: () => Promise<unknown>,
  stays: () => boolean,
): Promise<void> {
  const history = app.history as RouterHistory;
  clearTimeout(removing);
  if (returning) await returning;
  const here = isHere(history);
  layer = null;
  if (here) await back(history);
  await go();
  if (stays()) await put(app);
}

/**
 * An open window is an entry of the browser's history, so the back button goes a page back in the window and closes it at
 * last, as Esc does, and never leaves the page below or the app with something unsaved. A navigation of the app to
 * another page (a toast, the assistant) closes the window first, or stays when the person keeps editing. Returns the end,
 * which takes the entry out again. `onSamePage`: a navigation to the page that is below already (another day of the
 * diary); true when it was taken over there.
 */
export function holdWindowEntry(
  app: AnyRouter,
  phone: Phone,
  onSamePage?: (next: HistoryLocation) => boolean,
): () => void {
  const history = app.history as RouterHistory;
  // Another window right after this one (or React's second mount in development) keeps the entry.
  clearTimeout(removing);
  if (!isHere(history)) void put(app);
  const unblock = history.block({
    enableBeforeUnload: false,
    blockerFn: async ({ action, currentLocation, nextLocation }) => {
      // Another page gives way to its twin when the browser window gets narrow: the window stays as it is.
      if (action === 'REPLACE') return false;
      if (action === 'PUSH') {
        if (nextLocation.pathname === currentLocation.pathname) return onSamePage?.(nextLocation) ?? false;
        await phone.close();
        return !phone.closed();
      }
      holdUp();
      void phone.back();
      return true;
    },
  });
  // Before the page below, which may have unsaved changes of its own: the back button is not meant for it.
  const all = history._getBlockers();
  all.unshift(...all.splice(-1));
  return () => {
    unblock();
    clearTimeout(removing);
    const remove = () => {
      if (returning) void returning.then(() => (removing = setTimeout(remove, 0)));
      else {
        if (isHere(history)) history.back({ ignoreBlocker: true });
        layer = null;
      }
    };
    removing = setTimeout(remove, 0);
  };
}
