import { summarizeDay } from '@ft/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CalorieCard } from '@/features/diary/CalorieCard';

// The diary's top card: the "Nährstoffe" row opens the nutrient overview below it and stays above it
// (the same `DisclosureRow` as "Weitere Nährstoffe"); there is no separate "Weniger" button.
const summary = summarizeDay({
  date: '2026-12-20',
  entries: [],
  exercises: [],
  goals: [],
  settings: undefined,
});

function renderCard() {
  render(<CalorieCard summary={summary} exerciseCredited={false} />);
  return screen.getByRole('region', { name: 'Kalorienübersicht des Tages' });
}

const precedes = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('CalorieCard nutrients toggle', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('keeps the "Nährstoffe" row above the content it opens and closes it again', () => {
    const card = renderCard();
    const toggle = within(card).getByRole('button', { name: 'Nährstoffe' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(card).queryByRole('img', { name: /^Energieverteilung/ })).toBeNull();
    const meters = () => within(card).queryAllByRole('meter', { name: 'Protein' }).length;
    const closedMeters = meters();
    expect(closedMeters).toBeGreaterThan(0);

    fireEvent.click(toggle);
    // The target bars stay while the overview is open (it adds its own protein meter).
    expect(meters()).toBeGreaterThan(closedMeters);
    // The same element, still there: the focus stays on it.
    expect(within(card).getByRole('button', { name: 'Nährstoffe' })).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const controls = toggle.getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    const content = document.getElementById(controls!)!;
    expect(content).not.toBeNull();
    const split = within(card).getByRole('img', { name: /^Energieverteilung/ });
    expect(content.contains(split)).toBe(true);
    expect(precedes(toggle, content)).toBe(true);
    expect(precedes(toggle, split)).toBe(true);
    expect(localStorage.getItem('ft.diary.detailsOpen')).toBe('1');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(card).queryByRole('img', { name: /^Energieverteilung/ })).toBeNull();
    expect(meters()).toBe(closedMeters);
    expect(localStorage.getItem('ft.diary.detailsOpen')).toBe('0');
  });

  it('has no "Weniger" button, closed or open', () => {
    const card = renderCard();
    expect(within(card).queryByRole('button', { name: 'Weniger' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Nährstoffe' }));
    expect(within(card).queryByRole('button', { name: 'Weniger' })).toBeNull();
    expect(within(card).queryByText('Weniger')).toBeNull();
  });

  it('opens remembered and uses the same row as "Weitere Nährstoffe"', () => {
    localStorage.setItem('ft.diary.detailsOpen', '1');
    const card = renderCard();
    const toggle = within(card).getByRole('button', { name: 'Nährstoffe' });
    const micros = within(card).getByRole('button', { name: 'Weitere Nährstoffe' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    // Both are the library's disclosure row (a foot row with the turning arrow on the end line).
    expect(toggle.hasAttribute('data-row-foot')).toBe(true);
    expect(micros.hasAttribute('data-row-foot')).toBe(true);
    expect(toggle.getAttribute('data-slot')).toBe(micros.getAttribute('data-slot'));
    expect(precedes(toggle, micros)).toBe(true);
  });

  it('shows "Woher kommen die Zielwerte?" only while "Weitere Nährstoffe" is open, after its content', () => {
    localStorage.setItem('ft.diary.detailsOpen', '1');
    const card = renderCard();
    const micros = within(card).getByRole('button', { name: 'Weitere Nährstoffe' });
    expect(micros.getAttribute('aria-expanded')).toBe('true');
    const link = within(card).getByRole('button', { name: 'Woher kommen die Zielwerte?' });
    expect(precedes(within(card).getByText('Ballaststoffe'), link)).toBe(true);

    fireEvent.click(link);
    expect(within(card).getByText('DGE-Referenzwert: mind. 30 g/Tag')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Quellen ausblenden' })).toBeTruthy();

    fireEvent.click(micros);
    expect(micros.getAttribute('aria-expanded')).toBe('false');
    expect(within(card).queryByRole('button', { name: 'Woher kommen die Zielwerte?' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Quellen ausblenden' })).toBeNull();

    fireEvent.click(micros);
    expect(within(card).getByRole('button', { name: 'Quellen ausblenden' })).toBeTruthy();
  });
});

// Plan 2026-12-tagebuch-koepfe, point 4: no badge "nicht angerechnet" anywhere; the calorie card's row
// "Training" is the state: it adds what counts, "+ 0" in grey while nothing does.
describe('the credit state without a badge', () => {
  afterEach(cleanup);

  it('shows "+ 0" grey in the row "Training" while nothing counts, no badge', () => {
    const card = renderCard();
    const row = within(card).getByText('Training').closest('div')!;
    expect(row.textContent).toBe('Training+ 0');
    expect(row.className).toContain('text-muted-foreground');
    expect(card.textContent).not.toContain('angerechnet');
  });

  it('no file of the app writes "nicht angerechnet"', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
      });
    const offenders = walk(join(__dirname, '../src')).filter((f) =>
      readFileSync(f, 'utf8').includes('nicht angerechnet'),
    );
    expect(offenders).toEqual([]);
  });
});
