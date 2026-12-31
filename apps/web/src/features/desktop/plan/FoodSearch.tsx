import { RouterProvider } from '@tanstack/react-router';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { PickScreen } from '@/components/desktop/PickScreen';
import { FoodPickContext, type FoundDish } from '@/features/foods/foodPick';
import { today } from '@/lib/day';
import { PhoneWindowContext } from '@/lib/phoneWindow';
import { createPhone } from '../frame/phone';
import { useShell, type PhoneTarget } from '../frame/shellContext';

const FIELD = '[data-page-head] input';
const ROWS = '[role="tabpanel"] li button';
const LOOK_MS = 25;

/** The page another one of the search leads to: in a window of its own. */
function pageOf(href: string): PhoneTarget | null {
  const url = new URL(href, 'http://app');
  if (url.pathname.startsWith('/custom-food/')) {
    const name = url.searchParams.get('name');
    // Without day and meal: a new food is saved here, not logged.
    return {
      to: '/custom-food/$id',
      params: { id: 'new' },
      search: name ? { name: name.replace(/^"|"$/g, '') } : {},
    };
  }
  const meal = /^\/meals\/([^/]+)$/.exec(url.pathname)?.[1];
  return meal ? { to: '/meals/$mealId', params: { mealId: decodeURIComponent(meal) } } : null;
}

export interface FoodSearchProps {
  onPick: (dish: FoundDish) => void;
  /** `pointerdown` on a row, to drag it. */
  onPress?: (e: PointerEvent, dish: FoundDish) => void;
  /** Ctrl C on a row. */
  onCopy?: (dish: FoundDish) => void;
  chosen?: string | null;
  times?: (key: string) => number;
  /** Rows above the results. */
  top?: (query: string) => ReactNode;
  /** Enter in the field without a result. */
  onNothing?: (text: string) => void;
  /** The field has the focus at once. */
  focus?: boolean;
  className?: string;
}

/**
 * The app's search for meals and foods (`AddFoodPage`), to put a result somewhere: a click or dragging hands it over
 * (`FoodPickContext`). The arrows go from the field into the list and back, Enter in the field takes the first result.
 */
export function FoodSearch({
  onPick,
  onPress,
  onCopy,
  chosen,
  times,
  top,
  onNothing,
  focus = false,
  className,
}: FoodSearchProps) {
  const [phone] = useState(() => createPhone({ to: '/add', search: { date: today(), meal: 0 } }));
  const [found] = useState(() => new Map<string, FoundDish>());
  const { openPhone } = useShell();
  const box = useRef<HTMLDivElement>(null);
  const open = useRef(openPhone);
  useEffect(() => {
    open.current = openPhone;
  });
  useEffect(
    () =>
      phone.subscribe(() => {
        const path = phone.path();
        if (path === '/add' || path === '/') return;
        const target = pageOf(phone.href());
        void phone.back();
        if (target) open.current(target);
      }),
    [phone],
  );
  const field = () => box.current?.querySelector<HTMLInputElement>(FIELD) ?? null;
  useEffect(() => {
    if (!focus) return;
    let looks = 60;
    const timer = setInterval(() => {
      const el = box.current?.querySelector<HTMLInputElement>(FIELD);
      el?.focus({ preventScroll: true });
      if (el || --looks === 0) clearInterval(timer);
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [focus]);
  const taking = useRef(false);
  /** The text takes effect after a moment: Enter waits until the list belongs to it. */
  const takeFirst = async () => {
    const text = () => field()?.value.trim() ?? '';
    const q = text();
    if (taking.current) return;
    taking.current = true;
    try {
      /** The list belongs to the text, and there is a result or the answer that there is none. */
      const fits = () => {
        const panel = box.current?.querySelector<HTMLElement>('[role="tabpanel"]');
        if (panel?.dataset.query !== q) return false;
        return (
          !!panel.querySelector('li[data-dish]') || !!panel.textContent?.includes('Nichts ') || q.length < 2
        );
      };
      for (let i = 0; i < 160 && !fits(); i++) {
        await new Promise((done) => setTimeout(done, LOOK_MS));
        // Typed on, or gone.
        if (text() !== q) return;
      }
      const first = box.current?.querySelector<HTMLElement>('li[data-dish]')?.dataset.dish;
      const dish = first === undefined ? undefined : found.get(first);
      if (dish) onPick(dish);
      else if (q) onNothing?.(q);
    } finally {
      taking.current = false;
    }
  };
  const dishAt = (t: EventTarget) => {
    const key = t instanceof Element ? t.closest<HTMLElement>('[data-dish]')?.dataset.dish : undefined;
    return key === undefined ? undefined : found.get(key);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const input = field();
    if (e.nativeEvent.isComposing || !e.currentTarget.contains(t)) return;
    if (e.key === 'Enter' && t === input) {
      e.preventDefault();
      if (!e.repeat) void takeFirst();
      return;
    }
    // A held key does not press the row again and again.
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') && t.matches('button')) return e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
      const dish = dishAt(t);
      if (!dish || !onCopy || window.getSelection()?.isCollapsed === false) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) onCopy(dish);
      return;
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || e.altKey || e.ctrlKey || e.metaKey || (t !== input && t.matches('input'))) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(ROWS)];
    const at = rows.indexOf(t);
    if (at < 0 && t !== input) return;
    e.preventDefault();
    (at + step < 0 ? input : rows[at + step])?.focus();
  };
  return (
    <FoodPickContext value={{ onPick, found, chosen, times, top }}>
      <PhoneWindowContext value>
        <PickScreen
          ref={box}
          className={className}
          onKeyDown={onKeyDown}
          onPress={
            onPress &&
            ((e) => {
              const dish = dishAt(e.target);
              if (dish) onPress(e, dish);
            })
          }
        >
          <RouterProvider router={phone.router as never} />
        </PickScreen>
      </PhoneWindowContext>
    </FoodPickContext>
  );
}
