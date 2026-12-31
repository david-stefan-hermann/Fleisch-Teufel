import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AmountField } from '@/components/desktop/AmountField';
import { InlineName } from '@/components/desktop/InlineName';

/* What was typed in place is saved whatever takes the field away, unless Esc gave it up. */

afterEach(cleanup);
const field = () => screen.getByRole<HTMLInputElement>('textbox');
const typeIn = (value: string) => {
  act(() => field().focus());
  fireEvent.input(field(), { target: { value } });
};

describe('an amount in place', () => {
  const amount = (value: number, onCommit: (v: number) => Promise<boolean>) => (
    <StrictMode>
      <AmountField label="Menge" value={value} unit="g" onCommit={onCommit} />
    </StrictMode>
  );

  it('is saved when its table goes away while typing, not after Esc and not twice', () => {
    const save = vi.fn(async () => true);
    const first = render(amount(100, save));
    typeIn('250');
    expect(save).not.toHaveBeenCalled();
    first.unmount();
    expect(save.mock.calls).toEqual([[250]]);

    const second = render(amount(100, save));
    typeIn('300');
    fireEvent.keyDown(field(), { key: 'Escape' });
    second.unmount();
    const third = render(amount(100, save));
    typeIn('400');
    act(() => field().blur());
    third.unmount();
    expect(save.mock.calls).toEqual([[250], [400]]);
  });

  it('keeps what is typed when a sync brings another one, and saves what it shows', async () => {
    const save = vi.fn(async () => true);
    const { rerender } = render(amount(100, save));
    typeIn('250');
    rerender(amount(180, save));
    expect(field().value).toBe('250');
    act(() => field().blur());
    expect(save.mock.calls).toEqual([[250]]);
    expect(field().value).toBe('250');
    await act(async () => rerender(amount(250, save)));
    // From here on the row says it again.
    rerender(amount(90, save));
    expect(field().value).toBe('90');
  });

  it('shows the synced one after Esc and after a refused write', async () => {
    const { rerender } = render(amount(100, async () => false));
    typeIn('250');
    rerender(amount(180, async () => false));
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(field().value).toBe('180');
    typeIn('260');
    act(() => field().blur());
    await waitFor(() => expect(field().value).toBe('180'));
  });
});

describe('a name in place', () => {
  const name = (onSave: (v: string) => void) => (
    <StrictMode>
      <InlineName name="Mittagessen" onSave={onSave} onClose={() => {}} />
    </StrictMode>
  );
  it('is saved when its page goes away while typing, not after Esc, not unchanged and not twice', () => {
    const save = vi.fn();
    const first = render(name(save));
    typeIn(' Vesper ');
    first.unmount();
    expect(save.mock.calls).toEqual([['Vesper']]);
    const second = render(name(save));
    typeIn('Imbiss');
    fireEvent.keyDown(field(), { key: 'Escape' });
    second.unmount();
    render(name(save)).unmount();
    const last = render(name(save));
    typeIn('Brotzeit');
    fireEvent.keyDown(field(), { key: 'Enter' });
    last.unmount();
    expect(save.mock.calls).toEqual([['Vesper'], ['Brotzeit']]);
  });
});
