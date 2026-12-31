import { act, cleanup, render, screen } from '@testing-library/react';
import { Toaster } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTION_MS, notify, TOASTER_PROPS } from '@/lib/notify';

/** H2: the undo toast is big enough to hit, German, in tokens, and stays while focus is inside. */
describe('toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      notify.dismiss();
      vi.advanceTimersByTime(1_000);
    });
    cleanup();
    vi.useRealTimers();
  });

  function mount() {
    render(
      <>
        <button type="button">Draußen</button>
        <Toaster {...TOASTER_PROPS} />
      </>,
    );
  }

  it('has a quiet "Rückgängig" (44 px to hit) in token colours, German labels and no close button', () => {
    mount();
    act(() => {
      notify.undo('„Apfel“ gelöscht', () => {});
      vi.advanceTimersByTime(0);
    });
    const undo = screen.getByRole('button', { name: 'Rückgängig' });
    // A ghost `Button size="sm"`: 32 px to see, its `after:` area makes it 46 px to hit.
    expect(undo.className).toContain('h-8');
    expect(undo.className).toContain('after:-inset-y-[7px]');
    expect(undo.className).toContain('text-sm');
    expect(undo.className).toContain('text-foreground');
    expect(undo.className).not.toContain('bg-primary');
    expect(screen.queryByRole('button', { name: /close|schließen/i })).toBeNull();
    expect(screen.getByRole('region', { name: 'Mitteilungen' })).toBeTruthy();
    const toastEl = undo.closest('[data-sonner-toast]')!;
    expect(toastEl.getAttribute('data-styled')).toBe('false');
    expect(toastEl.className).toContain('bg-card');
  });

  it('can be taken back without its button: the latest first, each once, only while its toast stands', () => {
    mount();
    const undone: string[] = [];
    const say = (what: string) =>
      act(() => {
        notify.undo(`${what} gelöscht`, () => undone.push(what));
        vi.advanceTimersByTime(20);
      });
    const back = () => {
      let done = false;
      act(() => {
        done = notify.undoLast();
        vi.advanceTimersByTime(1_000);
      });
      return done;
    };
    expect(back()).toBe(false);
    say('Alt');
    act(() => void vi.advanceTimersByTime(ACTION_MS + 1_000));
    say('Apfel');
    say('Brot');
    act(() => {
      notify('Hinweis');
      vi.advanceTimersByTime(20);
    });
    expect([back(), back(), back()]).toEqual([true, true, false]);
    expect(undone).toEqual(['Brot', 'Apfel']);
    expect(screen.queryByText('Brot gelöscht')).toBeNull();
    say('Kaffee');
    act(() => screen.getByRole('button', { name: 'Rückgängig' }).click());
    expect(back()).toBe(false);
    expect(undone).toEqual(['Brot', 'Apfel', 'Kaffee']);
  });

  it('stays while keyboard focus is on "Rückgängig" and runs its full time after', () => {
    mount();
    act(() => {
      notify.undo('„Apfel“ gelöscht', () => {});
      vi.advanceTimersByTime(0);
    });
    act(() => screen.getByRole('button', { name: 'Rückgängig' }).focus());
    act(() => {
      vi.advanceTimersByTime(ACTION_MS * 3);
    });
    expect(screen.queryByText('„Apfel“ gelöscht')).not.toBeNull();

    act(() => screen.getByRole('button', { name: 'Draußen' }).focus());
    act(() => {
      vi.advanceTimersByTime(ACTION_MS - 1_000);
    });
    expect(screen.queryByText('„Apfel“ gelöscht')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.queryByText('„Apfel“ gelöscht')).toBeNull();
  });

  it('runs out as before when nobody focuses it', () => {
    mount();
    act(() => {
      notify.undo('„Brot“ gelöscht', () => {});
      vi.advanceTimersByTime(0);
    });
    act(() => {
      vi.advanceTimersByTime(ACTION_MS + 1_000);
    });
    expect(screen.queryByText('„Brot“ gelöscht')).toBeNull();
  });

  it('lets the other toasts run again after "Rückgängig" was pressed from the keyboard', () => {
    mount();
    const onUndo = vi.fn();
    act(() => {
      notify.undo('„Käse“ gelöscht', () => {});
      notify.undo('„Milch“ gelöscht', onUndo);
      vi.advanceTimersByTime(0);
    });
    const milk = screen
      .getByText('„Milch“ gelöscht')
      .closest('[data-sonner-toast]')!
      .querySelector('button')!;
    act(() => milk.focus());
    act(() => milk.click());
    expect(onUndo).toHaveBeenCalledOnce();
    // Sonner takes the toast away after 200 ms (one act, so React renders it), then the check runs.
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByText('„Milch“ gelöscht')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    act(() => {
      vi.advanceTimersByTime(ACTION_MS + 1_000);
    });
    expect(screen.queryByText('„Käse“ gelöscht')).toBeNull();
  });
});
