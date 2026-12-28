import type { ISODate } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLeaveGuard, type LeaveTarget } from '@/hooks/useLeaveGuard';

/**
 * The page of one stored diary entry (food, quick entry, training, the day's steps): leaving it with changes
 * asks like the group and package pages. `leave()` after a save or delete goes to the page before (diary, meal
 * page, expanded group), never back to this one; `discard` are the props of its `DiscardDialog` (the page adds
 * `name` and `canSave`). `save` writes without leaving. A page that also logs passes `dirty: false` there.
 */
export function useEntryForm({
  dirty,
  date,
  save,
  keeps,
}: {
  dirty: boolean;
  /** The day of the entry: the diary opens there when this tab has no page before. */
  date: ISODate;
  save: () => Promise<void>;
  /** See `useLeaveGuard`. */
  keeps?: (next: LeaveTarget) => boolean;
}) {
  const navigate = useNavigate();
  const { blocker, close } = useLeaveGuard(
    dirty,
    () => void navigate({ to: '/', search: { date }, replace: true, ignoreBlocker: true }),
    keeps,
  );
  return {
    leave: close,
    discard: {
      open: blocker.status === 'blocked',
      apply: true,
      onKeepEditing: () => blocker.reset?.(),
      onDiscard: () => blocker.proceed?.(),
      onSave: async () => {
        await save();
        blocker.proceed?.();
      },
    },
  };
}
