import { dayId, earlierWeights, uuidv7, type WeightEntry } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { changing, undoChange } from '@/db/change';
import { UserDb, type UndoStep } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { runUndo } from '@/db/undo';
import { takeWeight, weightChange, writeWeight } from '@/db/weights';
import { deleteRecord, patchRecord, restoreRecord } from '@/db/write';
import { purgeTrash } from '@/db/trash';
import { ProgressPage } from '@/features/progress/ProgressPage';
import { weightsCsv } from '@/features/reports/export';

/* Earlier values of a day's weight: every way that replaces one keeps it, the dialog puts it back. */

const DAY = '2026-12-05';
const id = dayId.weight(DAY);
let db: UserDb;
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
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/data', async (original) => ({
  ...(await original<object>()),
  useSettings: () => ({ ...DEFAULT_SETTINGS, updatedAt: 1 }),
  useGoals: () => [],
  useWeights: () => weights,
  useToday: () => '2026-12-06',
}));
vi.mock('@/hooks/useWeightModel', () => ({ useWeightModel: () => null }));
vi.mock('@/components/Chart', async (original) => ({ ...(await original<object>()), Chart: () => null }));
vi.mock('@/features/progress/ExpenditureCard', () => ({ ExpenditureCard: () => null }));
vi.mock('@/features/progress/photos/ProgressPhotosSection', () => ({ ProgressPhotosSection: () => null }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useSearch: () => ({}),
  useNavigate: () => vi.fn(() => Promise.resolve()),
  useRouter: () => ({ history: {} }),
  Link: () => null,
}));

const stored = async () => (await db.weightEntries.get(id))!;
/** The value of the day and the earlier ones, the last replaced first. */
const values = async () => {
  const w = await stored();
  return [w.kg, ...earlierWeights(w).map((e) => e.kg)];
};

beforeEach(() => {
  db = new UserDb(`h-${uuidv7()}`);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('what is replaced is kept', () => {
  it('by a change, with the version that replaced it', async () => {
    await writeWeight(db, DAY, 82);
    const { record } = await writeWeight(db, DAY, 81);
    expect(await values()).toEqual([81, 82]);
    expect(record.updatedAt - record.history![0]!.replacedAt).toBeLessThan(1000);
  });

  it('deleted and entered again on the same day; restored from the trash it has its earlier values', async () => {
    await writeWeight(db, DAY, 82);
    await writeWeight(db, DAY, 81);
    await deleteRecord(db, 'weightEntries', id);
    await restoreRecord(db, 'weightEntries', id);
    expect(await values()).toEqual([81, 82]);
    await deleteRecord(db, 'weightEntries', id);
    await writeWeight(db, DAY, 80);
    expect(await values()).toEqual([80, 81, 82]);
  });

  it('but not after "Endgültig löschen"', async () => {
    await writeWeight(db, DAY, 82);
    await writeWeight(db, DAY, 81);
    await deleteRecord(db, 'weightEntries', id);
    await purgeTrash(db);
    await writeWeight(db, DAY, 80);
    expect(await values()).toEqual([80]);
  });

  it('nothing is left of a change taken back at once', async () => {
    await writeWeight(db, DAY, 82);
    const a = await writeWeight(db, DAY, 81);
    const b = await writeWeight(db, DAY, 80);
    expect(await undoChange(db, weightChange(b))).toBe(true);
    expect(await values()).toEqual([81, 82]);
    expect(await undoChange(db, weightChange(a))).toBe(true);
    expect(await values()).toEqual([82]);
  });

  it('by the assistant, whose undo leaves nothing, also after a value from after its turn was taken back', async () => {
    /** As an operation of a turn writes it, with its undo step. */
    const turn = async (kg: number): Promise<UndoStep[]> => [
      { kind: 'change', records: await changing(db, [db.weightEntries], () => writeWeight(db, DAY, kg)) },
    ];
    await writeWeight(db, DAY, 82);
    const first = await turn(81);
    const second = await turn(80);
    expect(await values()).toEqual([80, 81, 82]);
    await runUndo(db, second);
    expect(await values()).toEqual([81, 82]);
    await runUndo(db, first);
    expect(await values()).toEqual([82]);
    // Noted for the sync: the server would take an undone value for one this device never saw.
    expect((await stored()).history?.map((e) => [e.kg, e.hidden])).toEqual(
      expect.arrayContaining([
        [80, true],
        [81, true],
      ]),
    );

    const late = await turn(81);
    const own = await writeWeight(db, DAY, 79);
    expect(await runUndo(db, late)).toEqual({ undone: 0, left: 1 });
    expect(await undoChange(db, weightChange(own))).toBe(true);
    expect(await runUndo(db, late)).toEqual({ undone: 1, left: 0 });
    expect(await values()).toEqual([82]);
  });

  it('by the undo of a turn stored before the field existed, whatever the day holds by then', async () => {
    await writeWeight(db, DAY, 82);
    await writeWeight(db, DAY, 81);
    await runUndo(db, [
      { kind: 'patch', table: 'weightEntries', id, fields: { kg: 78, deleted: false, purgedAt: null } },
    ]);
    expect(await values()).toEqual([78, 81, 82]);
  });

  it('by a backup that wins, and a backup carries the earlier values', async () => {
    await writeWeight(db, DAY, 82);
    await writeWeight(db, DAY, 81);
    const file = parseBackup(JSON.stringify(await createBackup(db, 'x')));
    const other = new UserDb(`h-${uuidv7()}`);
    await restoreBackup(other, file);
    expect(await other.weightEntries.get(id)).toEqual(await stored());

    // The device holds an older version with a value the backup does not know.
    await other.weightEntries.put({ ...(await stored()), kg: 79, history: null, updatedAt: 5 });
    expect(await restoreBackup(other, file)).toMatchObject({ restored: 1 });
    const w = (await other.weightEntries.get(id))!;
    // 79 has the time of the backup's version, 82 one within the same moment: any order.
    expect([
      w.kg,
      ...earlierWeights(w)
        .map((e) => e.kg)
        .sort(),
    ]).toEqual([81, 79, 82]);
    expect(await other.outbox.get(`weightEntries:${id}`)).toMatchObject({ updatedAt: w.updatedAt });
  });
});

it('a server without the field does not take the earlier values from the device', async () => {
  await writeWeight(db, DAY, 82);
  await writeWeight(db, DAY, 81);
  const { history: _, ...echo } = await stored();
  expect(takeWeight(await stored(), echo, false)).toEqual(await stored());
  const newer = takeWeight(await stored(), { ...echo, kg: 80, updatedAt: echo.updatedAt + 9 }, false);
  expect(newer.updatedAt).toBe(echo.updatedAt + 9);
  expect(earlierWeights(newer).map((e) => e.kg)).toEqual([81, 82]);
});

it('the CSV names the earlier values in a column of their own', async () => {
  await writeWeight(db, DAY, 82.5);
  await writeWeight(db, DAY, 81);
  await writeWeight(db, DAY, 80.25);
  expect(weightsCsv([await stored()], 'excel-de')).toContain(`${DAY};80,25;81 / 82,5\r\n`);
  expect(weightsCsv([await stored()], 'standard')).toContain(`${DAY},80.25,81 / 82.5\r\n`);
});

describe('the dialog of an entry', () => {
  async function open() {
    weights = await db.weightEntries.toArray();
    render(<ProgressPage />);
    fireEvent.click(screen.getByRole('button', { name: /5\.12\.2026/ }));
  }

  it('shows nothing about earlier values when there are none', async () => {
    await writeWeight(db, DAY, 82);
    await open();
    expect(screen.getByRole('dialog', { name: 'Gewicht ändern' })).toBeTruthy();
    expect(screen.queryByText('Frühere Werte')).toBeNull();
  });

  it('puts an earlier value back, and that can be undone', async () => {
    await writeWeight(db, DAY, 82.5);
    await writeWeight(db, DAY, 81);
    await patchRecord(db, 'weightEntries', id, {
      history: [{ kg: 82.5, replacedAt: new Date(2026, 11, 5, 7, 4).getTime() }],
    });
    await open();
    const row = screen.getByRole('list', { name: 'Frühere Werte' });
    expect(row.textContent).toContain('82,5\u00a0kg');
    expect(row.textContent).toContain('ersetzt am\u00a005.12., 07:04');
    fireEvent.click(screen.getByRole('button', { name: '82,5 kg wiederherstellen' }));
    await waitFor(() =>
      expect(toasts.undo).toHaveBeenCalledWith(
        'Gewicht von 81 auf 82,5\u00a0kg geändert',
        expect.any(Function),
      ),
    );
    expect(await values()).toEqual([82.5, 81]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    (toasts.undo.mock.lastCall![1] as () => void)();
    await waitFor(async () => expect(await values()).toEqual([81, 82.5]));
  });
});
