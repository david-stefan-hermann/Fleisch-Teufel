import { dayId, uuidv7, type WeightEntry } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { OnboardingPage } from '@/features/goals/OnboardingPage';
import { ProgressPage } from '@/features/progress/ProgressPage';

/*
 * A weight that replaces another one can be taken back: one weight per day means the old value is gone
 * otherwise. Every way that writes over a stored weight outside the assistant (which has its own undo).
 */

const TODAY = '2026-12-06';
const YESTERDAY = '2026-12-05';
let sessionDb: UserDb;
let weights: WeightEntry[];
const toasts = vi.hoisted(() => {
  globalThis.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { note: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() };
});

vi.mock('@/lib/notify', () => ({ notify: Object.assign(toasts.note, toasts) }));
vi.mock('@/lib/day', async (original) => ({ ...(await original<object>()), today: () => TODAY }));
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@/hooks/data', async (original) => ({
  ...(await original<object>()),
  useSettings: () => ({
    ...DEFAULT_SETTINGS,
    updatedAt: 1,
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 180,
    goalKind: 'lose',
    onboardedAt: 1,
  }),
  useGoals: () => [],
  useWeights: () => weights,
  useToday: () => TODAY,
}));
vi.mock('@/hooks/useExpenditure', () => ({ useExpenditure: () => ({ estimate: null }) }));
vi.mock('@/hooks/useWeightModel', () => ({ useWeightModel: () => null }));
vi.mock('@/components/Chart', async (original) => ({ ...(await original<object>()), Chart: () => null }));
vi.mock('@/features/progress/ExpenditureCard', () => ({ ExpenditureCard: () => null }));
vi.mock('@/features/progress/photos/ProgressPhotosSection', () => ({ ProgressPhotosSection: () => null }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useSearch: () => ({ log: new URLSearchParams(location.search).has('log') || undefined }),
  useNavigate: () => vi.fn(() => Promise.resolve()),
  useRouter: () => ({ history: {} }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const stored = (date: string) => sessionDb.weightEntries.get(dayId.weight(date));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });

/** A stored weight with a field this app version does not know (synced from a newer one). */
async function seed(date: string, kg: number) {
  await saveRecord(sessionDb, 'weightEntries', {
    id: dayId.weight(date),
    date,
    kg,
    future: 'x',
  } as never);
  weights = (await sessionDb.weightEntries.toArray()).filter((w) => !w.deleted);
}

/** Presses "Rückgängig" of the last undo toast. */
const undo = () => (toasts.undo.mock.lastCall![1] as () => void)();

async function change(kg: string) {
  fireEvent.click(button(/^5\.12\.2026|05\.12\.2026/));
  fill('Genauer Wert', kg);
  fireEvent.click(button('Änderungen übernehmen'));
}

async function log(kg: string) {
  history.replaceState(null, '', '/?log');
  render(<ProgressPage />);
  fill('Genauer Wert', kg);
  fireEvent.click(button('Eintragen'));
}

beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
  weights = [];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  history.replaceState(null, '', '/');
});

describe('a weight that replaces another one', () => {
  it('changing an entry names both values, "Rückgängig" brings the old record back', async () => {
    await seed(YESTERDAY, 82.5);
    const before = (await stored(YESTERDAY))!;
    render(<ProgressPage />);
    await change('81');
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith(
        'Gewicht von 82,5 auf 81\u00a0kg geändert',
        expect.any(Function),
      ),
    );
    expect(toasts.success).not.toHaveBeenCalled();
    const changed = (await stored(YESTERDAY))!;
    // The change keeps what this version does not know, too.
    expect(changed).toMatchObject({ kg: 81, future: 'x' });
    undo();
    await waitFor(async () => expect((await stored(YESTERDAY))?.kg).toBe(82.5));
    const after = (await stored(YESTERDAY))!;
    expect(after).toEqual({
      ...before,
      updatedAt: after.updatedAt,
      // The undone value is not shown among the earlier ones, only noted for the sync.
      history: [{ kg: 81, replacedAt: changed.updatedAt, hidden: true }],
    });
    // A new version, queued for the other devices.
    expect(after.updatedAt).toBeGreaterThan(changed.updatedAt);
    expect(await sessionDb.outbox.get(`weightEntries:${after.id}`)).toMatchObject({
      updatedAt: after.updatedAt,
    });
  });

  it('a new entry on a day that has a weight', async () => {
    await seed(TODAY, 82);
    await log('81,25');
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith(
        'Gewicht von 82 auf 81,25\u00a0kg geändert',
        expect.any(Function),
      ),
    );
    undo();
    await waitFor(async () => expect((await stored(TODAY))?.kg).toBe(82));
  });

  it('a new entry over a deleted one puts the deleted one back into the trash', async () => {
    await seed(TODAY, 82);
    await deleteRecord(sessionDb, 'weightEntries', dayId.weight(TODAY));
    weights = [];
    await log('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalledWith('81 kg eingetragen', expect.any(Function)));
    undo();
    await waitFor(async () =>
      expect(await stored(TODAY)).toMatchObject({ kg: 82, deleted: true, purgedAt: null }),
    );
  });

  it('undone one after the other, two changes lead back to the first value', async () => {
    await seed(YESTERDAY, 82);
    render(<ProgressPage />);
    await change('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalledTimes(1));
    await change('80');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalledTimes(2));
    const [first, second] = toasts.undo.mock.calls.map((c) => c[1] as () => void);
    second!();
    await waitFor(async () => expect((await stored(YESTERDAY))?.kg).toBe(81));
    first!();
    await waitFor(async () => expect((await stored(YESTERDAY))?.kg).toBe(82));
  });

  it.each([
    ['another value', { kg: 79 }],
    ['a deletion', { deleted: true }],
  ])('leaves %s that came meanwhile alone and says so', async (_what, newer) => {
    await seed(YESTERDAY, 82);
    render(<ProgressPage />);
    await change('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalled());
    await patchRecord(sessionDb, 'weightEntries', dayId.weight(YESTERDAY), newer);
    const now = await stored(YESTERDAY);
    undo();
    await waitFor(() => expect(toasts.note).toHaveBeenCalledWith('Gewicht inzwischen neu geändert'));
    expect(await stored(YESTERDAY)).toEqual(now);
  });

  it.each([
    ['the same value typed again after another one', [{ kg: 80 }, { kg: 81 }]],
    ['a newer record with the same value', [{ future: 'y' }]],
  ])('leaves %s alone', async (_what, newer) => {
    await seed(YESTERDAY, 82);
    render(<ProgressPage />);
    await change('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalled());
    for (const fields of newer)
      await patchRecord(sessionDb, 'weightEntries', dayId.weight(YESTERDAY), fields as never);
    const now = await stored(YESTERDAY);
    undo();
    await waitFor(() => expect(toasts.note).toHaveBeenCalledWith('Gewicht inzwischen neu geändert'));
    expect(await stored(YESTERDAY)).toEqual(now);
  });

  it('still works after the sync stamped the change with the time of the server (clock ahead)', async () => {
    await seed(YESTERDAY, 82);
    render(<ProgressPage />);
    await change('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalled());
    const changed = (await stored(YESTERDAY))!;
    await sessionDb.weightEntries.put({ ...changed, updatedAt: changed.updatedAt - 600_000 });
    undo();
    await waitFor(async () => expect((await stored(YESTERDAY))?.kg).toBe(82));
  });

  it('nothing to take back: the same value again', async () => {
    await seed(YESTERDAY, 82);
    render(<ProgressPage />);
    await change('82');
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith('Änderungen übernommen'));
    expect(toasts.undo).not.toHaveBeenCalled();
  });

  it('a new weight on a day without one goes again, also from the trash, unless it changed since', async () => {
    await log('81');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalledWith('81 kg eingetragen', expect.any(Function)));
    expect(toasts.success).not.toHaveBeenCalled();
    undo();
    await waitFor(async () => expect((await stored(TODAY))?.deleted).toBe(true));
    expect((await stored(TODAY))!.purgedAt).toBeTruthy();
    cleanup();

    await log('80');
    await waitFor(() => expect(toasts.undo).toHaveBeenCalledWith('80 kg eingetragen', expect.any(Function)));
    await patchRecord(sessionDb, 'weightEntries', dayId.weight(TODAY), { kg: 79 });
    undo();
    await waitFor(() => expect(toasts.note).toHaveBeenCalledWith('Gewicht inzwischen neu geändert'));
    expect(await stored(TODAY)).toMatchObject({ kg: 79, deleted: false });
  });

  it("the calculator's weight over today's", async () => {
    await seed(TODAY, 82);
    render(<OnboardingPage />);
    fill('Aktuelles Gewicht', '80');
    for (let i = 0; i < 3; i++) fireEvent.click(button('Weiter'));
    fireEvent.click(button('Ziele speichern'));
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith(
        'Gewicht von 82 auf 80\u00a0kg geändert',
        expect.any(Function),
      ),
    );
    expect(toasts.success).toHaveBeenCalledWith('Ziele gespeichert');
    undo();
    await waitFor(async () => expect((await stored(TODAY))?.kg).toBe(82));
    // The goals stay.
    expect(await sessionDb.goals.get(dayId.goal(TODAY))).toBeTruthy();
  });
});
