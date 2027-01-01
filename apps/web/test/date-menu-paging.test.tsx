import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DateMenu } from '@/components/desktop/DateMenu';

afterEach(cleanup);

it('pages the months of the calendar without applying anything', () => {
  const apply = vi.fn();
  render(
    <DateMenu
      kind="day"
      value={{ from: '2027-01-01', to: '2027-01-01' }}
      min="2015-01-01"
      max="2027-01-01"
      today="2027-01-01"
      onApply={apply}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Vorheriger Zeitraum' }));
  fireEvent.click(screen.getByRole('button', { name: 'Nächster Zeitraum' }));
  expect(apply).not.toHaveBeenCalled();
});
