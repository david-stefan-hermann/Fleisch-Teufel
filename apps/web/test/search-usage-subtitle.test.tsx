import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UsageSubtitle } from '@/components/UsageSubtitle';

afterEach(cleanup);

// The subline of the food and the training search rows (twins): the badge always at its start, the
// parts break only between each other, so the amount or duration is never cut by the badge.
describe('UsageSubtitle', () => {
  it('puts the badge first and keeps each part whole as an item of its own', () => {
    const { container } = render(
      <UsageSubtitle count={2} parts={['Eigenmarke', null, '1 × Becher (250 g)']} />,
    );
    const line = container.querySelector('[data-slot=usage-subtitle]')!;
    expect(line.className).toContain('flex-wrap');
    expect(line.className).toContain('whitespace-normal');
    expect(line.firstElementChild!.textContent).toBe('2× eingetragen');
    const parts = [...line.querySelectorAll('[data-slot=usage-part]')];
    expect(parts.map((p) => p.textContent!.trim())).toEqual(['Eigenmarke ·', '1 × Becher (250 g)']);
    // Read in this order by a screen reader and by the E2E locators: badge, then the parts.
    expect(line.textContent).toBe('2× eingetragen Eigenmarke · 1 × Becher (250 g)');
  });

  it('without a count it is only the parts; with nothing it renders nothing', () => {
    const { container } = render(<UsageSubtitle count={0} parts={['30 Min.', 'Mittel']} />);
    expect(container.textContent).toBe('30 Min. · Mittel');
    cleanup();
    const empty = render(<UsageSubtitle count={0} parts={[null]} />);
    expect(empty.container.innerHTML).toBe('');
  });
});
