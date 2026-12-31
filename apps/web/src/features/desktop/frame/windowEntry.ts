import type { AnyRouter, RouterHistory } from '@tanstack/react-router';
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

let looked = false;
/** A page that was loaded anew with a window open begins on the window's entry: the one below shows the same page. */
export function dropLeftEntry(app: AnyRouter) {
  if (looked) return;
  looked = true;
  const { state } = app.history.location;
  if (layer === null && state.layer && state.__TSR_index > 0) app.history.back({ ignoreBlocker: true });
}

/**
 * An open window is an entry of the browser's history, so the back button goes a page back in the window and closes it at
 * last, as Esc does, and never leaves the page below or the app with something unsaved. A navigation of the app to
 * another page (a toast, the assistant) closes the window first, or stays when the person keeps editing. Returns the end,
 * which takes the entry out again.
 */
export function holdWindowEntry(app: AnyRouter, phone: Phone): () => void {
  const history = app.history as RouterHistory;
  const here = () => layer !== null && history.location.state.layer === layer;
  // Another window right after this one (or React's second mount in development) keeps the entry.
  clearTimeout(removing);
  if (!here()) {
    layer = `${Date.now().toString(36)}.${++count}`;
    const own = layer;
    void app.navigate({
      to: '.',
      search: true,
      hash: true,
      state: (state) => ({ ...state, layer: own }),
      resetScroll: false,
      ignoreBlocker: true,
    });
  }
  const unblock = history.block({
    enableBeforeUnload: false,
    blockerFn: async ({ action, currentLocation, nextLocation }) => {
      // Another page gives way to its twin when the browser window gets narrow: the window stays as it is.
      if (action === 'REPLACE') return false;
      if (action === 'PUSH') {
        if (nextLocation.pathname === currentLocation.pathname) return false;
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
      else if (here()) history.back({ ignoreBlocker: true });
    };
    removing = setTimeout(remove, 0);
  };
}
