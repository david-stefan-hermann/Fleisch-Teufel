import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notify } from '@/lib/notify';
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
vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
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

describe('"Rückgängig" of the reminder', () => {
  /** What browser and server hold: the undo must leave switch, time and subscription in step. */
  let held: ReminderSettings | null;
  beforeEach(() => {
    held = { remindAt: '20:00', tz: 'Europe/Berlin' };
    reminder.read.mockImplementation(() => Promise.resolve(held));
    reminder.enable.mockImplementation((at) =>
      Promise.resolve((held = { remindAt: at, tz: 'Europe/Berlin' })),
    );
    reminder.disable.mockImplementation(() => {
      held = null;
      return Promise.resolve();
    });
  });
  const offered = () => vi.mocked(notify.undo).mock.calls.map(([message]) => message);
  const takeBack = async (i = 0) => {
    act(() => vi.mocked(notify.undo).mock.calls[i]![1]());
    await flush();
    await flush();
  };
  const pickTime = async (value: string) => {
    fireEvent.change(screen.getByLabelText('Uhrzeit'), { target: { value } });
    await flush();
  };
  const tapSwitch = async () => {
    fireEvent.click(screen.getByRole('switch'));
    await flush();
  };
  /** Page, browser and server agree on this time, or on off. */
  const expectAll = (at: string | null) => {
    expect(held?.remindAt ?? null).toBe(at);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe(String(at !== null));
    if (at) expect(screen.getByLabelText<HTMLInputElement>('Uhrzeit').value).toBe(at);
  };

  it('a new time goes back', async () => {
    await openPage();
    await pickTime('07:30');
    expect(offered()).toEqual(['Erinnerung von 20:00 auf 07:30 Uhr geändert']);
    await takeBack();
    expectAll('20:00');
    // Taking back offers no further "Rückgängig" and says nothing.
    expect(offered()).toHaveLength(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it('switched off comes back on at its time, also when another one was picked meanwhile', async () => {
    await openPage();
    await tapSwitch();
    expect(offered()).toEqual(['Erinnerung aus']);
    await pickTime('06:00');
    await takeBack();
    expectAll('20:00');
  });

  it('switched on goes off again', async () => {
    held = null;
    await openPage();
    await tapSwitch();
    expect(offered()).toEqual(['Erinnerung täglich um 20:00 Uhr']);
    await takeBack();
    expectAll(null);
  });

  it('leaves a newer change alone and says so; the changes go back one after the other', async () => {
    await openPage();
    await pickTime('07:30');
    await tapSwitch();
    await takeBack(0);
    expectAll(null);
    expect(vi.mocked(notify).mock.calls).toEqual([['Erinnerung inzwischen neu geändert']]);
    await takeBack(1);
    expectAll('07:30');
    await takeBack(0);
    expectAll('20:00');
  });

  it('works after the page was left', async () => {
    await openPage();
    await pickTime('07:30');
    cleanup();
    await takeBack();
    expect(held?.remindAt).toBe('20:00');
    await openPage();
    expectAll('20:00');
  });

  it('a page opened again follows, also when it is still reading', async () => {
    await openPage();
    await pickTime('07:30');
    cleanup();
    render(<ReminderPage />);
    await takeBack();
    await flush();
    expectAll('20:00');
  });

  it('a page opened while the undo still runs shows its result', async () => {
    await openPage();
    await pickTime('07:30');
    cleanup();
    const save = deferred<ReminderSettings>();
    reminder.enable.mockReturnValueOnce(save.promise);
    await takeBack();
    await openPage();
    await act(async () => {
      held = { remindAt: '20:00', tz: 'Europe/Berlin' };
      save.resolve(held);
      await vi.advanceTimersByTimeAsync(0);
    });
    await flush();
    expectAll('20:00');
  });

  it('an undo that fails says so and shows what is stored', async () => {
    await openPage();
    await tapSwitch();
    reminder.enable.mockRejectedValueOnce(new Error('offline'));
    await takeBack();
    expectAll(null);
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
});
