import type { KeyboardEvent, PointerEvent, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

/**
 * The place of a page of the phone's app that is there to choose from (the food search in the week plan), in a card or a
 * window that has the title. It scrolls in itself. `desktop.css` knows it by `data-food-pick`. Pages that do something on
 * their own stand on a `PhoneScreen`.
 */
export function PickScreen({
  ref,
  onKeyDown,
  onPress,
  className,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  /** `pointerdown` anywhere on it: its rows can be dragged. */
  onPress?: (e: PointerEvent<HTMLDivElement>) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-phone=""
      data-food-pick=""
      data-draggable={onPress ? '' : undefined}
      className={cn('relative min-h-0 overflow-hidden contain-layout', className)}
      onKeyDown={onKeyDown}
      onPointerDown={onPress}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="absolute inset-0 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
