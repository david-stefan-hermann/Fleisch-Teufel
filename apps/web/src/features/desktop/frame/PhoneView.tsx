import { RouterProvider } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { PhoneScreen } from '@/components/desktop/PhoneScreen';
import { PhoneWindowContext } from '@/lib/phoneWindow';
import { usePhonePath, type Phone } from './phone';

/** Here the focus goes right into the field: the amount, the barcode. */
const FIELD_PAGE = /^\/(food|entry|scan)(\/|$)/;
const ENTER_SAVES = /^\/(food|entry|quick-add)/;
/** How long a page may take to build its field from its data, looked at in steps. */
const LOOK_MS = 25;
const LOOKS = 40;

function fieldOf(path: string): string | null {
  if (path === '/add') return 'header input';
  return FIELD_PAGE.test(path) ? 'input[inputmode="decimal"], input[inputmode="numeric"]' : null;
}

/**
 * A page of the phone's app inside a page of the computer. In a window it is as wide as on a phone and as high as its
 * content; with `stays` it fills the place it has in the page. It scrolls in itself, its head and footer stay. For the keyboard: the search or the amount has the focus at once, Enter saves.
 */
export function PhoneView({ phone, stays = false }: { phone: Phone; stays?: boolean }) {
  const path = usePhonePath(phone);
  const box = useRef<HTMLDivElement>(null);
  /** Something was typed: from here on the field belongs to the person. */
  const typed = useRef(false);
  useEffect(() => {
    const tops = new Map<number, number>();
    let shown = phone.index();
    let shownPath = '';
    let waiting: ReturnType<typeof setInterval> | undefined;
    const arrive = () => {
      const el = box.current;
      if (!el) return;
      const at = phone.index();
      const now = phone.path();
      // The search writes its text into the address: the same page, so it neither scrolls nor marks its field again.
      if (at === shown && now === shownPath) return;
      shownPath = now;
      el.scrollTop = at < shown ? (tops.get(at) ?? 0) : 0;
      shown = at;
      clearInterval(waiting);
      const selector = fieldOf(now);
      if (!selector) return;
      // The page reads its data first and builds itself anew then: the field keeps the focus until it stands.
      let last: Element | null = null;
      typed.current = false;
      let looks = LOOKS;
      waiting = setInterval(() => {
        const field = el.querySelector<HTMLInputElement>(selector);
        if (typed.current) return clearInterval(waiting);
        if (field && field !== last) {
          last = field;
          field.focus({ preventScroll: true });
          field.select();
        }
        if (--looks === 0) clearInterval(waiting);
      }, LOOK_MS);
    };
    const before = phone.router.subscribe('onBeforeNavigate', () => {
      tops.set(shown, box.current?.scrollTop ?? 0);
    });
    const after = phone.router.subscribe('onRendered', arrive);
    return () => {
      clearInterval(waiting);
      before();
      after();
    };
  }, [phone]);
  return (
    <PhoneScreen
      path={path}
      scroller={box}
      fills={stays}
      enterSaves={ENTER_SAVES.test(path)}
      onTyped={() => (typed.current = true)}
    >
      <PhoneWindowContext value>
        <RouterProvider router={phone.router as never} />
      </PhoneWindowContext>
    </PhoneScreen>
  );
}
