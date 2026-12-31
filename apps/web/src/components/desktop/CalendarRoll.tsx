import { createContext, use, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { PeriodNav } from '@/components/RangeSwitch';

/** How many parts above and below the one at the top are drawn. */
const AROUND = 2;
/** A week in the roll: closer than on the phone (`MONTH_ROW`), the days drawn in it are the same size. */
export const ROLL_ROW = 40;
/** The name over a part (`h-10`), there for every part, drawn or not. */
const NAME_ROW = 40;

type Focus = (id: string, selector: string) => void;
const FocusContext = createContext<Focus>(() => {});
/** Inside a part: brings an element of another part into view and focuses it (the arrow keys leave a month). */
export const useRollFocus = () => use(FocusContext);

/**
 * A calendar that rolls inside a tile, like the phone's calendar page: all months (or years) stand below each other,
 * the head names the one at the top, its arrows go one on. Only parts near the view are drawn; with `height` the others
 * hold their place empty, without it every part is drawn and `near` says whether it should read its data. When `follow`
 * changes to something out of view the roll goes there; picking what is visible moves nothing.
 */
export function CalendarRoll({
  ids,
  start,
  follow,
  label,
  head,
  height,
  children,
}: {
  ids: readonly string[];
  /** The part at the top when the roll opens. */
  start: string;
  /** The chosen element: its part and how to find it in there. */
  follow: { id: string; selector: string };
  label: (id: string) => string;
  /** Stands still between the head and the roll (the weekdays). */
  head?: ReactNode;
  /** The height of a part that is not drawn. */
  height?: (id: string) => number;
  children: (id: string, near: boolean) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [topId, setTopId] = useState(start);
  const top = Math.max(0, ids.indexOf(topId));
  const partOf = (id: string) => box.current?.querySelector<HTMLElement>(`[data-roll-part="${id}"]`);
  // The name stands in the head already: the days begin right below it.
  const bring = (id: string) => {
    const part = partOf(id);
    if (part) box.current!.scrollTop = part.offsetTop + NAME_ROW;
  };
  const measure = () => {
    const y = box.current!.scrollTop + 8;
    const parts = box.current!.querySelectorAll<HTMLElement>('[data-roll-part]');
    const at = [...parts].find((p) => p.offsetTop + p.offsetHeight > y);
    setTopId(at?.dataset.rollPart ?? ids.at(-1)!);
  };
  const go = (id: string) => {
    setTopId(id);
    bring(id);
  };
  const focus: Focus = (id, selector) => {
    const find = () => partOf(id)?.querySelector<HTMLElement>(selector);
    if (!find()) flushSync(() => go(id));
    find()?.focus();
  };
  const opened = useRef<{ follow: string; first: string | undefined }>(null);
  const firstId = ids[0];
  const key = `${follow.id} ${follow.selector}`;
  useLayoutEffect(() => {
    const before = opened.current;
    opened.current = { follow: key, first: firstId };
    if (!before) return bring(start);
    // Parts came before the first one (older records arrived): the one at the top stays.
    if (before.first !== firstId) return bring(topId);
    if (before.follow === key) return;
    const el = partOf(follow.id)?.querySelector(follow.selector)?.getBoundingClientRect();
    const view = box.current!.getBoundingClientRect();
    if (!el || el.top < view.top - 1 || el.bottom > view.bottom + 1) go(follow.id);
  });
  return (
    <FocusContext value={focus}>
      <PeriodNav
        className="px-1 pt-1"
        label={<span className="text-sm">{label(ids[top]!)}</span>}
        onPrev={() => go(ids[top - 1]!)}
        onNext={() => go(ids[top + 1]!)}
        prevDisabled={top === 0}
        nextDisabled={top === ids.length - 1}
      />
      {head}
      <div className="relative mb-1 min-h-70 flex-1">
        <div
          ref={box}
          data-calendar-roll=""
          tabIndex={-1}
          onScroll={measure}
          // The days of `MonthGrid` are 48 px on the phone; here a week is `ROLL_ROW`.
          className="absolute inset-0 overflow-y-auto overscroll-contain [&_:is([data-date],[data-month])]:scroll-my-2 [&_[data-date]]:h-10"
        >
          {ids.map((id, i) => {
            const near = Math.abs(i - top) <= AROUND;
            return (
              <div key={id} data-roll-part={id} className="last:min-h-[calc(100%+2.5rem)]">
                <div aria-hidden className="tabular flex h-10 items-end px-3 pb-1.5 text-sm font-semibold">
                  {label(id)}
                </div>
                {near || !height ? children(id, near) : <div style={{ height: height(id) }} />}
              </div>
            );
          })}
        </div>
      </div>
    </FocusContext>
  );
}
