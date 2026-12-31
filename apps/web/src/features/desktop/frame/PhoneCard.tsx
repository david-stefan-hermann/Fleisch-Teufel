import { RouterProvider, useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { holdStill } from '@/components/desktop/holdStill';
import { PageCard } from '@/components/desktop/PageCard';
import type { Span } from '@/components/desktop/span';
import { PhoneDirtyContext, PhoneWindowContext } from '@/lib/phoneWindow';
import { createPhone, usePhonePath } from './phone';
import type { PhoneTarget } from './shellContext';

export interface PhoneCardApi {
  /**
   * Asks about unsaved changes, before another card writes what this page shows; false when the person keeps editing.
   * What was not saved is gone afterwards.
   */
  settle: () => Promise<boolean>;
}

/**
 * A page of the phone's app fixed in a card of a desktop page (`PageCard`), with a router of its own as in a window
 * (`PhoneWindow`). When the page closes itself (saved), it stands there anew. Its own question about unsaved changes comes
 * before the browser leaves the page around it. A form in it follows what changes beside it with `useFollowStored`.
 */
export function PhoneCard({
  title,
  target,
  span,
  layout,
  className,
  ref,
}: {
  title: string;
  /** Read once: another page is another card (`key`). */
  target: PhoneTarget;
  span?: Span;
  layout?: string;
  className?: string;
  ref?: Ref<PhoneCardApi>;
}) {
  const [{ phone, nr }, setPhone] = useState(() => ({ phone: createPhone(target), nr: 0 }));
  const [start] = useState(() => phone.path());
  const [dirty, setDirty] = useState(false);
  const path = usePhonePath(phone);
  const card = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const [home] = useState(target);

  const reload = useCallback(() => {
    holdStill(box.current, over.current, '[data-card-parts]');
    // The button that was pressed goes with the page: the keyboard goes on from the card.
    if (card.current?.contains(document.activeElement)) card.current.focus({ preventScroll: true });
    setPhone((was) => ({ phone: createPhone(home), nr: was.nr + 1 }));
  }, [home]);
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
  useImperativeHandle(ref, () => ({ settle }), [settle]);
  useBlocker({
    disabled: !dirty,
    enableBeforeUnload: false,
    // Another period on the same page takes nothing away.
    shouldBlockFn: async ({ current, next }) => current.pathname !== next.pathname && !(await phone.ask()),
  });

  return (
    <PageCard
      ref={card}
      box={box}
      over={over}
      title={title}
      path={path}
      home={path === start || path === '/'}
      dirty={dirty}
      onDiscard={reload}
      span={span}
      layout={layout}
      className={className}
    >
      <PhoneWindowContext value>
        <PhoneDirtyContext value={tell}>
          <RouterProvider key={nr} router={phone.router as never} />
        </PhoneDirtyContext>
      </PhoneWindowContext>
    </PageCard>
  );
}
