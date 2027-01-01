import { RouterProvider, useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { holdStill } from '@/components/desktop/holdStill';
import { PageCard } from '@/components/desktop/PageCard';
import { PageTiles } from '@/components/desktop/PageTiles';
import type { Span } from '@/components/desktop/span';
import { PhoneDirtyContext, PhoneWindowContext } from '@/lib/phoneWindow';
import { createPhone, usePhonePath } from './phone';
import { useShell, type PhoneTarget } from './shellContext';

export interface PhoneCardApi {
  /**
   * Asks about unsaved changes, before another card writes what this page shows; false when the person keeps editing.
   * What was not saved is gone afterwards.
   */
  settle: () => Promise<boolean>;
}

/** Where a navigation goes, for `keeps`. */
export interface CardLeave {
  pathname: string;
  search: unknown;
}

/**
 * A page of the phone's app fixed in a card of a desktop page (`PageCard`), with a router of its own as in a window
 * (`PhoneWindow`). When the page closes itself (saved), it stands there anew. Its own question about unsaved changes comes
 * before the browser leaves the page around it. A form in it follows what changes beside it with `useFollowStored`.
 * It shows this one page: a page further in opens in a window, after the question, so nothing beside the card can change
 * what that page has read.
 */
export function PhoneCard({
  title,
  target,
  tiles = false,
  bare,
  keeps,
  span,
  layout,
  className,
  ref,
}: {
  title: string;
  /** Read once: another page is another card (`key`). */
  target: PhoneTarget;
  /** Each section of the page is a card of its own (`PageTiles`). */
  tiles?: boolean;
  /** See `PageCard`. */
  bare?: boolean;
  /** A page that shows this card only at some of its addresses says at which; without it at all of its path. */
  keeps?: (next: CardLeave) => boolean;
  span?: Span;
  layout?: string;
  className?: string;
  ref?: Ref<PhoneCardApi>;
}) {
  const { openPhone } = useShell();
  const [home] = useState(target);
  const further = useRef<(target: PhoneTarget) => void>(() => {});
  const [create] = useState(() => () => createPhone(home, { onPage: (to) => further.current(to) }));
  const [{ phone, nr }, setPhone] = useState(() => ({ phone: create(), nr: 0 }));
  const [dirty, setDirty] = useState(false);
  const path = usePhonePath(phone);
  const card = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => {
    holdStill(box.current, over.current, '[data-card-parts], [data-page-tiles]');
    // The button that was pressed goes with the page: the keyboard goes on from the card.
    if (card.current?.contains(document.activeElement)) card.current.focus({ preventScroll: true });
    setPhone((was) => ({ phone: create(), nr: was.nr + 1 }));
  }, [create]);
  useEffect(() => phone.subscribe(() => phone.closed() && reload()), [phone, reload]);
  const tell = useCallback(
    (now: boolean) => {
      phone.tellDirty(now);
      setDirty(now);
    },
    [phone],
  );
  const settle = useCallback(async () => {
    if (!phone.dirty()) return true;
    const left = await phone.ask();
    if (left) reload();
    return left;
  }, [phone, reload]);
  useEffect(() => {
    further.current = (to) => void settle().then((left) => left && openPhone(to));
  });
  useImperativeHandle(ref, () => ({ settle }), [settle]);
  useBlocker({
    disabled: !dirty,
    enableBeforeUnload: false,
    // Another period on the same page takes nothing away.
    shouldBlockFn: async ({ current, next }) =>
      !(keeps ? keeps(next) : current.pathname === next.pathname) && !(await phone.ask()),
  });

  const Card = tiles ? PageTiles : PageCard;
  return (
    <Card
      ref={card}
      box={box}
      over={over}
      title={title}
      path={path}
      dirty={dirty}
      onDiscard={reload}
      bare={bare}
      span={span}
      layout={layout}
      className={className}
    >
      <PhoneWindowContext value>
        <PhoneDirtyContext value={tell}>
          <RouterProvider key={nr} router={phone.router as never} />
        </PhoneDirtyContext>
      </PhoneWindowContext>
    </Card>
  );
}
