import type { PublicUser } from '@ft/shared';
import { act, cleanup, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { SessionProvider, useSessionContext } from '@/app/session';
import { notifyChanged, notifySaved } from '@/lib/notifyChanged';

/* "Rückgängig" belongs to the account it was offered in: its database is closed or gone after the sign-out. */

vi.mock('@/lib/api', async (original) => {
  const never = () => new Promise(() => {});
  return {
    ...(await original<object>()),
    endpoints: { info: never, me: never, logout: () => Promise.resolve() },
  };
});
const disableReminder = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@/lib/reminder', () => ({ disableReminder }));
vi.mock('@/features/ai/queue', () => ({ startQueueProcessing: () => () => {} }));
vi.mock('@/features/assistant/queue', () => ({ startAssistantQueue: () => () => {} }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const user = (id: string) => ({ id, email: `${id}@example.com` }) as unknown as PublicUser;

it.each([
  ['the sign-out', (s: ReturnType<typeof useSessionContext>) => s.signOut()],
  ['the sign-out that wipes the device', (s) => s.signOut({ wipeLocal: true })],
  ['another account', (s) => s.signIn(user('b'))],
] as [string, (s: ReturnType<typeof useSessionContext>) => unknown][])(
  '%s takes the open "Rückgängig" away',
  async (_what, leave) => {
    const { result } = renderHook(() => useSessionContext(), { wrapper: SessionProvider });
    act(() => result.current.signIn(user('a')));
    notifyChanged(result.current.session!.db, 'Ziele', []);
    const sport = { id: 's', name: 'SUP', met: 6, updatedAt: 1, deleted: false };
    notifySaved(result.current.session!.db, 'SUP', [
      { table: 'exerciseTypes', prev: { ...sport, name: 'Paddeln' }, record: sport },
    ]);
    expect(toast.getToasts()).toHaveLength(2);
    await act(async () => void (await leave(result.current)));
    expect(toast.getToasts()).toHaveLength(0);
  },
);

it('takes one away that comes while the sign-out waits for the server', async () => {
  const { result } = renderHook(() => useSessionContext(), { wrapper: SessionProvider });
  act(() => result.current.signIn(user('a')));
  const { db } = result.current.session!;
  // The reminder's last step lands only now: its "Rückgängig" would subscribe this device for the next account.
  disableReminder.mockImplementationOnce(async () => {
    notifyChanged(db, 'Erinnerung', []);
    await Promise.resolve();
  });
  await act(async () => void (await result.current.signOut()));
  expect(toast.getToasts()).toHaveLength(0);
});
