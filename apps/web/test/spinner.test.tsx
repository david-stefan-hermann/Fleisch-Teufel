import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Footnote } from '@/components/Footnote';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';

afterEach(cleanup);

const spinners = (root: ParentNode = document) => [...root.querySelectorAll('svg[data-slot="spinner"]')];

describe('Spinner', () => {
  it('is decoration without a label: hidden from assistive technology, no status', () => {
    const { container } = render(<Spinner />);
    const [svg] = spinners(container);
    expect(svg).toBeDefined();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.firstElementChild).toBe(svg);
  });

  it('turns, stands still with reduced motion, inherits its colour and takes the icon steps', () => {
    const { container } = render(
      <>
        <Spinner />
        <Spinner size={5} />
        <Spinner size={6} />
      </>,
    );
    const classes = spinners(container).map((s) => s.getAttribute('class') ?? '');
    for (const c of classes) {
      expect(c).toContain('animate-spin');
      expect(c).toContain('motion-reduce:animate-none');
      expect(c).not.toMatch(/(^|\s)(text|stroke|fill)-/);
    }
    expect(classes.map((c) => c.match(/size-\d/)?.[0])).toEqual(['size-4', 'size-5', 'size-6']);
  });

  it('with a label is a status that reads the label, the ring stays hidden', () => {
    render(<Spinner label="Wird geladen" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Wird geladen');
    expect(spinners(status)[0]!.getAttribute('aria-hidden')).toBe('true');
    expect(status.querySelector('.sr-only')!.textContent).toBe('Wird geladen');
  });
});

describe('Button busy', () => {
  it('disables the button and puts the spinner before the word, which stays', () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Speichern
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Speichern' });
    expect(button).toHaveProperty('disabled', true);
    expect(button.firstElementChild?.getAttribute('data-slot')).toBe('spinner');
    expect(button.textContent).toBe('Speichern');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('shows no spinner when idle and keeps its own disabled', () => {
    const { rerender } = render(<Button>Speichern</Button>);
    const button = screen.getByRole('button', { name: 'Speichern' });
    expect(spinners(button)).toHaveLength(0);
    expect(button).toHaveProperty('disabled', false);
    rerender(<Button disabled>Speichern</Button>);
    expect(button).toHaveProperty('disabled', true);
    expect(spinners(button)).toHaveLength(0);
  });

  it('with asChild only disables (Slot takes one child)', () => {
    render(
      <Button asChild busy>
        <span>Link</span>
      </Button>,
    );
    expect(spinners()).toHaveLength(0);
    expect(screen.getByText('Link').hasAttribute('disabled')).toBe(true);
  });
});

describe('Footnote busy', () => {
  it('puts the decorative spinner in front of the line', () => {
    const { container } = render(<Footnote busy>Suche Produkt</Footnote>);
    const p = container.querySelector('p')!;
    expect(p.firstElementChild?.getAttribute('data-slot')).toBe('spinner');
    expect(p.textContent).toBe('Suche Produkt');
  });
});
