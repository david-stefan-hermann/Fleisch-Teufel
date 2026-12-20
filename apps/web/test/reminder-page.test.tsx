import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReminderPage } from '@/features/more/ReminderPage';
import type { ReminderSettings } from '@/lib/reminder';

const reminder = vi.hoisted(() => ({
  blocker: null as null | 'unsupported' | 'ios_not_installed' | 'denied',
  calls: [] as string[],
  enable: vi.fn<(at: string) => Promise<ReminderSettings>>(),
  disable: vi.fn<() => Promise<void>>(),
  read: vi.fn<() => Promise<ReminderSettings | null>>(),
}));

vi.mock('@/lib/reminder', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/reminder')>();
  return {
    ...real,
    reminderBlocker: () => reminder.blocker,
    readReminder: () => reminder.read(),
    enableReminder: (at: string) => {
      reminder.calls.push(`on ${at}`);
      return reminder.enable(at);
    },
    disableReminder: () => {
      reminder.calls.push('off');
      return reminder.disable();
    },
    reminderApi: { ...real.reminderApi, config: () => Promise.resolve({ enabled: true, publicKey: 'k' }) },
  };
});
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), undo: vi.fn() }),
}));
vi.mock('@/components/Page', () => ({
  Page: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  SectionBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));

async function openPage() {
  render(<ReminderPage />);
  await flush();
  await flush();
  return {
    field: screen.getByLabelText('Uhrzeit') as HTMLInputElement,
    toggle: screen.getByRole('switch'),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  reminder.blocker = null;
  reminder.calls = [];
  reminder.read.mockResolvedValue({ remindAt: '20:00', tz: 'Europe/Berlin' });
  reminder.enable.mockImplementation((at) => Promise.resolve({ remindAt: at, tz: 'Europe/Berlin' }));
  reminder.disable.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('ReminderPage', () => {
  it('stays off when it is switched off right after the time was changed', async () => {
    const save = deferred<ReminderSettings>();
    reminder.enable.mockReturnValueOnce(save.promise);
    const { field, toggle } = await openPage();
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    act(() => field.focus());
    fireEvent.change(field, { target: { value: '21:00' } });
    act(() => field.blur());
    fireEvent.click(toggle);
    await act(async () => {
      save.resolve({ remindAt: '21:00', tz: 'Europe/Berlin' });
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(reminder.calls.at(-1)).toBe('off');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('stays off when a new time fails after it was switched off meanwhile', async () => {
    const save = deferred<ReminderSettings>();
    reminder.enable.mockReturnValueOnce(save.promise);
    const { field, toggle } = await openPage();

    act(() => field.focus());
    fireEvent.change(field, { target: { value: '21:00' } });
    act(() => field.blur());
    fireEvent.click(toggle);
    await act(async () => {
      save.reject(new Error('offline'));
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(reminder.calls).toEqual(['on 21:00', 'off']);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('shows the stored time again when saving a new one fails', async () => {
    reminder.enable.mockRejectedValueOnce(new Error('offline'));
    const { field, toggle } = await openPage();

    act(() => field.focus());
    fireEvent.change(field, { target: { value: '21:00' } });
    act(() => field.blur());
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(reminder.calls).toEqual(['on 21:00']);
    expect(field.value).toBe('20:00');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('saves the time when the picker closes, never while it is open, and keeps the field usable', async () => {
    const save = deferred<ReminderSettings>();
    reminder.enable.mockReturnValueOnce(save.promise);
    const { field } = await openPage();

    act(() => field.focus());
    fireEvent.change(field, { target: { value: '21:00' } });
    fireEvent.change(field, { target: { value: '21:05' } });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(reminder.calls).toEqual([]);

    act(() => field.blur());
    await flush();
    expect(reminder.calls).toEqual(['on 21:05']);
    // The save runs: the field stays enabled (disabling it closes the open iOS picker).
    expect(field.disabled).toBe(false);
    await act(async () => {
      save.resolve({ remindAt: '21:05', tz: 'Europe/Berlin' });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(field.value).toBe('21:05');
  });

  it('offers the time in steps of five minutes', async () => {
    const { field } = await openPage();
    expect(field.getAttribute('step')).toBe('300');
  });

  it('saves a change made without focus (Android dialog) at once', async () => {
    const { field } = await openPage();
    fireEvent.change(field, { target: { value: '07:30' } });
    await flush();
    expect(reminder.calls).toEqual(['on 07:30']);
  });

  it('saves the shown time when the page is left with the picker open', async () => {
    const { field } = await openPage();
    act(() => field.focus());
    fireEvent.change(field, { target: { value: '22:00' } });
    cleanup();
    await flush();
    expect(reminder.calls).toEqual(['on 22:00']);
  });

  it('shows the iPhone steps in a neutral callout, a blocked permission as a warning', async () => {
    reminder.blocker = 'ios_not_installed';
    reminder.read.mockResolvedValue(null);
    await openPage();
    const ios = screen.getByText(/nur für die installierte App/).closest('div.rounded-lg');
    expect(ios?.className).toContain('bg-muted');
    expect(ios?.className).not.toContain('bg-warn/10');
    cleanup();

    reminder.blocker = 'denied';
    await openPage();
    expect(screen.getByText(/blockiert/).closest('div.rounded-lg')?.className).toContain('bg-warn/10');
  });
});
