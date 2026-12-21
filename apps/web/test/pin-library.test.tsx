import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PinMark } from '@/components/PinMark';
import { PinToggleButton } from '@/components/PinToggleButton';
import { RecordPhoto } from '@/components/RecordPhoto';
import { SavedPicture } from '@/components/SavedPicture';
import { UserDb } from '@/db/dexie';
import { foodPin, type PinSource } from '@/db/pins';
import { pinCreatedMessage, usePinAction, usePinIndex } from '@/hooks/usePins';

const toasts = vi.hoisted(() => ({
  plain: [] as string[],
  undo: [] as [string, () => void][],
  error: [] as string[],
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: () => 0,
    error: (m: string) => void toasts.error.push(m),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: (name: string) => notify(`„${name}“ kopiert`) };
});
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`pinlib-${uuidv7()}`);
  toasts.plain.length = 0;
  toasts.undo.length = 0;
  toasts.error.length = 0;
});
afterEach(() => cleanup());

describe('PinMark', () => {
  it('is a sign hidden from screen readers (RowTitle speaks it), never an end sign of its row', () => {
    const { container } = render(<PinMark />);
    const mark = container.querySelector('[data-pin-mark]')!;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(mark.hasAttribute('data-row-picture')).toBe(true);
  });
});

describe('SavedPicture', () => {
  it('shows the placeholder of its kind without a photo, at row or hero size', () => {
    const { container, rerender } = render(<SavedPicture kind="training" photoId={null} alt="Training" />);
    const img = screen.getByRole('img', { name: 'Training' });
    expect(img.className).toContain('size-12');
    expect(container.querySelector('svg.lucide-dumbbell')).toBeTruthy();
    rerender(<SavedPicture kind="meal" photoId={null} size="hero" alt="Meal" />);
    expect(screen.getByRole('img', { name: 'Meal' }).className).toContain('aspect-[4/3]');
    expect(container.querySelector('svg.lucide-utensils')).toBeTruthy();
  });
});

describe('RecordPhoto', () => {
  it('offers both tiles without a photo, shows busy while the pick runs, then Ändern and remove', async () => {
    let finish!: () => void;
    const onPick = vi.fn(() => new Promise<void>((done) => (finish = done)));
    const onRemove = vi.fn();
    const { rerender } = render(
      <RecordPhoto name="Beintag" photoId={null} pending={null} onPick={onPick} onRemove={onRemove} />,
    );
    expect(screen.getByRole('button', { name: 'Foto aufnehmen' })).toBeTruthy();
    const input = document.querySelectorAll<HTMLInputElement>('input[type=file]')[1]!;
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Aus Mediathek' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    expect(document.querySelector('[data-slot=spinner]')).toBeTruthy();
    await act(async () => finish());
    expect(onPick).toHaveBeenCalledOnce();
    rerender(
      <RecordPhoto
        name="Beintag"
        photoId={null}
        pending={{ bytes: new ArrayBuffer(4), type: 'image/jpeg', key: 'k' }}
        onPick={onPick}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByRole('button', { name: 'Foto ändern' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Foto entfernen' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('a failed pick is the error toast', async () => {
    render(
      <RecordPhoto
        name="X"
        photoId={null}
        pending={null}
        onPick={() => Promise.reject(new Error('x'))}
        onRemove={() => {}}
      />,
    );
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg')] } });
    await waitFor(() => expect(toasts.error).toHaveLength(1));
  });
});

describe('PinToggleButton', () => {
  it('reports the state with aria-pressed and shows the Spinner while the toggle runs', async () => {
    let finish!: () => void;
    const onToggle = vi.fn(() => new Promise<void>((done) => (finish = done)));
    render(<PinToggleButton pin={{ pinned: true, label: '„Hafer“ nicht mehr anpinnen', onToggle }} />);
    const button = screen.getByRole('button', { name: 'Anpinnen' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true));
    expect(button.querySelector('[data-slot=spinner]')).toBeTruthy();
    await act(async () => finish());
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(onToggle).toHaveBeenCalledOnce();
  });
});

describe('notifyCopied', () => {
  it('says „…“ kopiert', async () => {
    const { notifyCopied } = await import('@/lib/notify');
    notifyCopied('Haferflocken');
    expect(toasts.plain).toEqual(['„Haferflocken“ kopiert']);
  });
});

describe('usePinAction', () => {
  it('pins a target with an undo toast, then offers to unpin', async () => {
    const { result } = renderHook(() => {
      const index = usePinIndex();
      return { index, action: usePinAction(index) };
    });
    await waitFor(() => expect(result.current.index).toBeDefined());
    const target = foodPin({ id: 'bls:C133000', name: 'Haferflocken' });
    const pin = result.current.action(target)!;
    expect(pin).toMatchObject({ pinned: false, label: '„Haferflocken“ anpinnen' });
    await act(async () => void (await pin.onToggle()));
    expect(toasts.undo[0]![0]).toBe('„Haferflocken“ angepinnt');
    await waitFor(() => expect(result.current.action(target)!.pinned).toBe(true));
    expect(result.current.action(target)!.label).toBe('„Haferflocken“ nicht mehr anpinnen');
    toasts.undo[0]![1]();
    await waitFor(() => expect(result.current.action(target)!.pinned).toBe(false));
  });

  it('gives no pin for null (D9) and while the index loads', () => {
    const { result } = renderHook(() => usePinAction(undefined));
    expect(result.current(foodPin({ id: 'x', name: 'x' }))).toBeUndefined();
  });

  it('words the toasts of a pin that saves first', () => {
    const meal: PinSource = {
      create: 'meal',
      from: 'group',
      name: 'Rührei',
      groupId: 'g',
      date: '2026-12-20',
    };
    const target = { kind: 'meal' as const, ref: 'm', name: 'Rührei mit Speck' };
    expect(pinCreatedMessage(meal, { target, outcome: 'created' })).toBe(
      '„Rührei mit Speck“ als Meal gespeichert und angepinnt',
    );
    expect(pinCreatedMessage(meal, { target, outcome: 'restored' })).toBe(
      '„Rührei mit Speck“ wiederhergestellt und angepinnt',
    );
    expect(pinCreatedMessage(meal, { target, outcome: 'reused' })).toBe('„Rührei mit Speck“ angepinnt');
    const food: PinSource = { create: 'food', from: 'quick', name: 'Kaffee to go', entryId: 'e' };
    expect(pinCreatedMessage(food, { target: { ...target, name: 'Kaffee to go' }, outcome: 'created' })).toBe(
      '„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt',
    );
  });
});
