import { pages, type PageEntry } from './navigation';

/** "G" and the key of a page count as one within this time. */
const GO_MS = 1200;
/** Where letters are typed or have a meaning of their own. */
const OWN_KEYS =
  'input, textarea, select, [contenteditable], [role="dialog"]:not([data-state="closed"]), [role="menu"]:not([data-state="closed"])';

/** A layer over the page that holds the keys; one that only fades out does not any more. */
const LAYER =
  '[data-slot="dialog-content"]:not([data-state="closed"]), [aria-modal="true"]:not([data-state="closed"])';
const FIELD = 'input, textarea, select';
/**
 * Something is being typed in a dialog, and nobody would ask before another page or window takes it away. A page of the
 * phone's app in its window asks itself.
 */
const isTyping = () =>
  [...document.querySelectorAll(LAYER)].some(
    (el) => el.querySelector(FIELD) && !el.querySelector('[data-phone-scroll]'),
  );

export interface ShellKeyActions {
  /** The pages of the account; without it all of them. */
  pages?: readonly PageEntry[];
  search: () => void;
  log: () => void;
  help: () => void;
  go: (path: PageEntry['path']) => void;
  /** The period, in the diary the day, back (-1) or forward (1). */
  step: (dir: -1 | 1) => void;
  /** Takes the last action back whose toast still offers it; false when there is none. */
  undo: () => boolean;
}

/** The keys of the desktop variant, on every page; `actions` is asked at the press. Returns the end. */
export function shellKeys(actions: () => ShellKeyActions): () => void {
  let goAt = -Infinity;
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const { pages: own, search, log, help, go, step, undo } = actions();
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'k') {
      e.preventDefault();
      if (!isTyping()) search();
      return;
    }
    const back = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'z';
    if ((!back && (e.ctrlKey || e.metaKey || e.altKey)) || e.repeat) return;
    if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return;
    if (document.querySelector(LAYER)) return;
    if (back) {
      if (undo()) e.preventDefault();
      return;
    }
    // The assistant is about to take the focus into its field.
    if (document.querySelector('.ai-typing')) return;
    if (e.timeStamp - goAt < GO_MS) {
      goAt = -Infinity;
      const page = (own ?? pages).find((p) => p.key === key);
      if (page) {
        e.preventDefault();
        go(page.path);
        return;
      }
    }
    if (key === 'g') goAt = e.timeStamp;
    else if (key === 'e' || key === '/' || key === '?') {
      e.preventDefault();
      ({ e: log, '/': search, '?': help })[key]();
    } else if (key === ',') step(-1);
    else if (key === '.') step(1);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
