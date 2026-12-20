import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
  nutrients: { kcal: 67, protein: 12, carbs: 4, fat: 0.2 },
  portions: [{ label: 'Becher', grams: 250 }],
};

vi.mock('dexie-react-hooks', () => ({
  // existing food: deps [db, id, isNew]; the copied template and the barcode twin are null.
  useLiveQuery: (_fn: unknown, deps: unknown[]) => (deps[1] === 'f1' ? food : null),
}));
vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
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
});
