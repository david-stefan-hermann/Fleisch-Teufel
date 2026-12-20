import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconAdd, IconDelete, IconShare } from '@/components/icons';
import { DashedAddButton } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { useSubmitting } from '@/hooks/useSubmitting';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
afterEach(() => cleanup());

/**
 * Busy buttons (design system, "Busy buttons", 2026-12-20): every button that works through
 * `useSubmitting` shows the spinner; where several share one guard only the pressed one does.
 */

const spinners = (el: HTMLElement) => el.querySelectorAll('[data-slot="spinner"]');

describe('useSubmitting with keys', () => {
  it('names the running key while it runs and forgets it afterwards', async () => {
    const { result } = renderHook(() => useSubmitting());
    expect(result.current.active).toBeNull();
    let finish!: () => void;
    let p!: Promise<void | undefined>;
    act(() => {
      p = result.current.run(() => new Promise<void>((r) => (finish = r)), 'delete');
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.active).toBe('delete');
    // A second key while the first runs is ignored and does not take over the spinner.
    act(() => void result.current.run(async () => {}, 'save'));
    expect(result.current.active).toBe('delete');
    await act(async () => {
      finish();
      await p;
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.active).toBeNull();
  });

  it('has no key for a run without one', () => {
    const { result } = renderHook(() => useSubmitting());
    act(() => void result.current.run(() => new Promise(() => {})));
    expect(result.current.busy).toBe(true);
    expect(result.current.active).toBeNull();
  });
});

describe('Button busy', () => {
  it('keeps the word and puts the spinner in front; a leading icon gives way', () => {
    render(
      <Button busy>
        <IconShare aria-hidden /> Teilen
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Teilen' });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(spinners(button)).toHaveLength(1);
    expect(button.firstElementChild?.getAttribute('data-slot')).toBe('spinner');
    expect(button.className).toContain('[&>svg:not([data-slot=spinner])]:hidden');
  });

  it('an icon button shows the spinner in place of its icon', () => {
    render(
      <Button variant="ghost" size="icon" aria-label="Eintrag löschen" busy>
        <IconDelete aria-hidden />
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Eintrag löschen' });
    expect(button.disabled).toBe(true);
    expect(button.querySelectorAll('svg')).toHaveLength(1);
    expect(spinners(button)).toHaveLength(1);
  });

  it('is an ordinary button when not busy', () => {
    render(
      <Button size="icon" aria-label="Hinzufügen">
        <IconAdd aria-hidden />
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Hinzufügen' });
    expect(button.disabled).toBe(false);
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(spinners(button)).toHaveLength(0);
    expect(button.className).not.toContain('hidden');
  });
});

describe('DashedAddButton busy', () => {
  it('shows the spinner in place of the plus, keeps its word and is disabled', () => {
    render(<DashedAddButton busy>Neues Training</DashedAddButton>);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Neues Training' });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelectorAll('svg')).toHaveLength(1);
    expect(spinners(button)).toHaveLength(1);
  });
});
