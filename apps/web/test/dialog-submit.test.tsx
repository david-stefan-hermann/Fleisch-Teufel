import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiscardDialog } from '@/components/DiscardDialog';
import { NameDialog } from '@/components/NameDialog';
import { SaveMealDialog } from '@/components/SaveMealDialog';

const notifyMock = vi.hoisted(() => ({ error: vi.fn<(message: string) => void>() }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { ...notifyMock, success: vi.fn(), undo: vi.fn(), dismiss: vi.fn() }),
}));

beforeEach(() => notifyMock.error.mockClear());
afterEach(() => cleanup());

/** A promise the test settles by hand, so a button can be looked at while its action runs. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

const busyIcon = (button: HTMLElement) => button.querySelector('svg');

describe('DiscardDialog (N13)', () => {
  const props = { open: true, name: 'das Meal', onKeepEditing: () => {} };

  it('turns a failing discard into a toast instead of an unhandled rejection', async () => {
    const onDiscard = vi.fn(() => Promise.reject(new Error('Speicher voll')));
    render(<DiscardDialog {...props} onDiscard={onDiscard} onSave={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));
      await Promise.resolve();
    });
    expect(onDiscard).toHaveBeenCalledOnce();
    expect(notifyMock.error).toHaveBeenCalledOnce();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verwerfen' }).disabled).toBe(false);
  });

  it('shows the busy icon on the running button only and disables all three', async () => {
    const save = deferred();
    render(<DiscardDialog {...props} onDiscard={() => {}} onSave={() => save.promise} />);
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    const saveButton = screen.getByRole('button', { name: 'Speichern' });
    expect(busyIcon(saveButton)).not.toBeNull();
    expect(busyIcon(screen.getByRole('button', { name: 'Verwerfen' }))).toBeNull();
    for (const b of screen.getAllByRole<HTMLButtonElement>('button')) expect(b.disabled).toBe(true);
    await act(async () => {
      save.resolve();
      await save.promise;
    });
    expect(busyIcon(screen.getByRole('button', { name: 'Speichern' }))).toBeNull();
  });

  it('keeps the apply wording and a refused form', () => {
    render(<DiscardDialog {...props} apply canSave={false} onDiscard={() => {}} onSave={() => {}} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Übernehmen' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Verwerfen' }).disabled).toBe(false);
  });
});

describe('NameDialog and SaveMealDialog busy button (N13)', () => {
  it('NameDialog shows the busy icon while confirming', async () => {
    const done = deferred();
    render(
      <NameDialog
        open
        onOpenChange={() => {}}
        title="Als Training speichern"
        confirmLabel="Training speichern"
        defaultName="Laufen"
        onConfirm={() => done.promise}
      />,
    );
    const button = screen.getByRole('button', { name: 'Training speichern' });
    expect(busyIcon(button)).toBeNull();
    fireEvent.click(button);
    expect(busyIcon(screen.getByRole('button', { name: 'Training speichern' }))).not.toBeNull();
    await act(async () => {
      done.resolve();
      await done.promise;
    });
  });

  it('SaveMealDialog shows the busy icon while confirming', async () => {
    const done = deferred();
    render(
      <SaveMealDialog
        open
        onOpenChange={() => {}}
        count={2}
        defaultName="Frühstück"
        onConfirm={() => done.promise}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Meal speichern' }));
    expect(busyIcon(screen.getByRole('button', { name: 'Meal speichern' }))).not.toBeNull();
    await act(async () => {
      done.resolve();
      await done.promise;
    });
  });
});

describe('the typed name stays while the dialog fades out (N13)', () => {
  // jsdom has no animations, so Radix unmounts at once. Report an enter and an exit animation by the
  // element's state, as the browser does, so the closing content stays mounted like during the fade.
  const original = window.getComputedStyle;
  beforeEach(() => {
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      const style = original(el, pseudo);
      // Radix keeps the declaration and reads it again later, so the name follows the live state.
      const name = () => {
        const state = el.getAttribute('data-state');
        return state === 'open' ? 'enter' : state === 'closed' ? 'exit' : 'none';
      };
      return new Proxy(style, {
        get(target, key) {
          if (key === 'animationName') return name();
          const value: unknown = Reflect.get(target, key);
          return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
        },
      });
    }) as typeof window.getComputedStyle;
  });
  afterEach(() => {
    window.getComputedStyle = original;
  });

  function NameHarness({ onConfirm }: { onConfirm: (name: string) => void }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          öffnen
        </button>
        <NameDialog
          open={open}
          onOpenChange={setOpen}
          title="Name ändern"
          confirmLabel="Übernehmen"
          defaultName="Frühstück"
          onConfirm={onConfirm}
        />
      </>
    );
  }

  it('NameDialog keeps the confirmed name on screen and starts from the default name when opened again', async () => {
    const onConfirm = vi.fn();
    render(<NameHarness onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Brunch' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
      await Promise.resolve();
    });
    expect(onConfirm).toHaveBeenCalledWith('Brunch');
    const dialog = document.querySelector('[data-slot="dialog-content"]')!;
    expect(dialog.getAttribute('data-state')).toBe('closed');
    expect(within(dialog as HTMLElement).getByLabelText<HTMLInputElement>('Name').value).toBe('Brunch');

    // Opened again while it still fades out: a fresh form with the default name.
    fireEvent.click(screen.getByRole('button', { name: 'öffnen', hidden: true }));
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Frühstück');
  });

  it('SaveMealDialog keeps the confirmed name on screen', async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <SaveMealDialog
          open={open}
          onOpenChange={setOpen}
          count={1}
          defaultName="Frühstück"
          onConfirm={() => {}}
        />
      );
    }
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Brunch' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Meal speichern' }));
      await Promise.resolve();
    });
    const dialog = document.querySelector('[data-slot="dialog-content"]')!;
    expect(dialog.getAttribute('data-state')).toBe('closed');
    expect(within(dialog as HTMLElement).getByLabelText<HTMLInputElement>('Name').value).toBe('Brunch');
  });
});
