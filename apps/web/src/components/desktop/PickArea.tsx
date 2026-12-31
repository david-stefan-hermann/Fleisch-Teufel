import type { ComponentProps, KeyboardEvent, MouseEvent, PointerEvent } from 'react';

type Handler<E> = (e: E, hit: HTMLElement, area: HTMLDivElement) => void;

/**
 * Hears the pointer and the keys for the parts of a list or card that match `match` (the rows with `data-pick`, the head
 * of a card), so rows of the app need no handlers of their own: `usePick`, `dragRows`, double click to change, keys on
 * the focused row. `onKey` only while the part itself has the focus.
 */
export function PickArea({
  match = 'li[data-pick]',
  onPress,
  onPick,
  onDouble,
  onKey,
  ...rest
}: {
  match?: string;
  onPress?: Handler<PointerEvent<HTMLDivElement>>;
  onPick?: Handler<MouseEvent<HTMLDivElement>>;
  onDouble?: Handler<MouseEvent<HTMLDivElement>>;
  onKey?: Handler<KeyboardEvent<HTMLDivElement>>;
} & Omit<ComponentProps<'div'>, 'onPointerDown' | 'onClick' | 'onDoubleClick' | 'onKeyDown'> & {
    [key: `data-${string}`]: string | undefined;
  }) {
  const hand =
    <E extends { target: EventTarget; currentTarget: HTMLDivElement }>(handler: Handler<E> | undefined) =>
    (e: E) => {
      const hit = (e.target as Element).closest<HTMLElement>(match);
      if (hit && e.currentTarget.contains(hit)) handler?.(e, hit, e.currentTarget);
    };
  return (
    <div
      {...rest}
      onPointerDown={hand(onPress)}
      onClick={hand(onPick)}
      onDoubleClick={hand(onDouble)}
      onKeyDown={hand<KeyboardEvent<HTMLDivElement>>(
        onKey && ((e, hit, area) => e.target === hit && onKey(e, hit, area)),
      )}
    />
  );
}
