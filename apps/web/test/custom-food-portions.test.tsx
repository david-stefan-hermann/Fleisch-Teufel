import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The page reads the router, the session and the database through hooks; the test hands in one own
// food and captures the undo toasts that were shown and dismissed.
const undo = vi.fn((_message: unknown, _onUndo: () => void) => `toast-${undo.mock.calls.length}`);
const dismiss = vi.fn();

const food = {
  id: 'f1',
  updatedAt: 1,
  deleted: false,
  name: 'Magerquark',
  brand: null,
  barcode: null,
  unit: 'g',
  nutrients: { ENERCC: 67, PROT625: 12, CHO: 4, FAT: 0.2 },
  portions: [{ label: 'Becher', grams: 250 }],
};

vi.mock('dexie-react-hooks', () => ({
  // existing food: deps [db, id, isNew]; the copied template and the barcode twin are null.
  useLiveQuery: (_fn: unknown, deps: unknown[]) =>
    // `added` (the portions of the food page): deps [db, id].
    deps.length === 2 ? [] : deps[1] === 'f1' ? food : null,
}));
vi.mock('@/app/session', () => ({
  useDb: () => ({ transaction: (_mode: string, _tables: unknown, fn: () => unknown) => fn() }),
}));
vi.mock('@/hooks/data', () => ({ useGoals: () => [], useToday: () => '2026-12-19' }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useParams: () => ({ id: 'f1' }),
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { back: vi.fn(), length: 1 } }),
  useCanGoBack: () => true,
  useBlocker: () => ({ status: 'idle' }),
}));
vi.mock('@/components/Page', () => ({
  Page: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
    <main>
      {children}
      {footer}
    </main>
  ),
  PageMeta: () => null,
  Section: ({ children, title }: { children: ReactNode; title?: string }) => (
    <section aria-label={title}>{children}</section>
  ),
  SectionBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const upsert = vi.fn((_id: string, fields: object) => fields);
vi.mock('@/db/write', () => ({
  upsertRecord: (_db: unknown, _t: string, id: string, make: () => object) => upsert(id, make()),
  deleteRecord: vi.fn(),
  restoreRecord: vi.fn(),
  patchRecord: vi.fn(),
  saveRecord: vi.fn(),
}));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    undo: (message: unknown, onUndo: () => void) => undo(message, onUndo),
    dismiss: (id?: string | number) => dismiss(id),
  }),
}));

const { CustomFoodPage } = await import('@/features/foods/CustomFoodPage');

beforeEach(() => {
  undo.mockClear();
  upsert.mockClear();
  dismiss.mockClear();
});
afterEach(cleanup);

describe('CustomFoodPage portions', () => {
  it('removes a portion with the red trash and undo puts it back', () => {
    render(<CustomFoodPage />);
    const trash = screen.getByRole('button', { name: '„Becher“ löschen' });
    // The editor's way to remove a part: the red trash, as on the poses page (fotos.md 2.1).
    expect(trash.querySelector('svg')!.getAttribute('class')).toContain('text-destructive');
    fireEvent.click(trash);
    expect(screen.queryByText('Becher')).toBeNull();
    expect(undo).toHaveBeenCalledTimes(1);
    act(() => undo.mock.calls[0]![1]());
    expect(screen.getByText('Becher')).toBeTruthy();
  });

  it('closes the undo toast when the form is left, so it never acts on a form that is gone', () => {
    const { unmount } = render(<CustomFoodPage />);
    fireEvent.click(screen.getByRole('button', { name: '„Becher“ löschen' }));
    expect(dismiss).not.toHaveBeenCalled();
    unmount();
    expect(dismiss).toHaveBeenCalledWith('toast-1');
  });

  it('a toast already used for undo is not dismissed again', () => {
    const { unmount } = render(<CustomFoodPage />);
    fireEvent.click(screen.getByRole('button', { name: '„Becher“ löschen' }));
    act(() => undo.mock.calls[0]![1]());
    unmount();
    expect(dismiss).not.toHaveBeenCalled();
  });

  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;

  it('a tap on a portion changes it: "2,35" is saved with the food', async () => {
    render(<CustomFoodPage />);
    fireEvent.click(screen.getByRole('button', { name: /^Becher/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Eigene Portion' }));
    fireEvent.change(dialog.getByLabelText('Menge'), { target: { value: '2,35' } });
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Übernehmen' })));
    fireEvent.click(save());
    await waitFor(() =>
      expect(upsert).toHaveBeenCalledWith(
        'f1',
        expect.objectContaining({ portions: [{ label: 'Becher', grams: 2.35 }] }),
      ),
    );
  });

  it('a second portion of a name takes the place of the first', () => {
    render(<CustomFoodPage />);
    type('Bezeichnung', 'Becher');
    type('Menge', '2,35');
    fireEvent.click(screen.getByRole('button', { name: 'Portion speichern' }));
    expect(screen.getAllByText('Becher')).toHaveLength(1);
    expect(screen.getByText('2,35')).toBeTruthy();
  });

  it('a portion typed but not added with the plus is saved too', async () => {
    render(<CustomFoodPage />);
    expect(save().disabled).toBe(true);
    type('Bezeichnung', 'Bonbon');
    type('Menge', '2,35');
    fireEvent.click(save());
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(upsert.mock.calls[0]![1]).toMatchObject({
      portions: [
        { label: 'Becher', grams: 250 },
        { label: 'Bonbon', grams: 2.35 },
      ],
    });
  });

  it('half a portion is refused at its field, never dropped', () => {
    render(<CustomFoodPage />);
    type('Bezeichnung', 'Bonbon');
    fireEvent.click(save());
    expect(screen.getByText('Menge angeben')).toBeTruthy();
    expect(upsert).not.toHaveBeenCalled();
  });
});
