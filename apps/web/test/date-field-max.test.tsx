import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DateField } from '@/components/DateField';
import { Textarea } from '@/components/ui/textarea';
import { today } from '@/lib/day';

afterEach(cleanup);

function Harness({ max, start = '2026-12-10' }: { max?: string | null; start?: string }) {
  const [date, setDate] = useState(start);
  return (
    <>
      <DateField label="Tag" value={date} max={max} onChange={(v) => v && setDate(v)} />
      <output data-testid="date">{date}</output>
    </>
  );
}

const field = () => screen.getByLabelText('Tag') as HTMLInputElement;
const shown = () => screen.getByTestId('date').textContent;

describe('DateField max', () => {
  it('never passes a day after max on and says why under the field', () => {
    render(<Harness max="2026-12-18" />);
    fireEvent.change(field(), { target: { value: '2030-01-01' } });
    expect(shown()).toBe('2026-12-10');
    expect(field().value).toBe('2026-12-10');
    expect(screen.getByRole('alert').textContent).toBe('Bitte einen Tag bis 18.12.2026 wählen');
    expect(field().getAttribute('aria-invalid')).toBe('true');
  });

  it('takes max itself and clears the message with the next valid day', () => {
    render(<Harness max="2026-12-18" />);
    fireEvent.change(field(), { target: { value: '2030-01-01' } });
    fireEvent.change(field(), { target: { value: '2026-12-18' } });
    expect(shown()).toBe('2026-12-18');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('limits to today by default and names it', () => {
    render(<Harness />);
    fireEvent.change(field(), { target: { value: '9999-12-31' } });
    expect(shown()).toBe('2026-12-10');
    expect(screen.getByRole('alert').textContent).toBe('Bitte einen Tag bis heute wählen');
    expect(field().max).toBe(today());
  });

  it('lets any day through with max null', () => {
    render(<Harness max={null} />);
    fireEvent.change(field(), { target: { value: '2030-01-01' } });
    expect(shown()).toBe('2030-01-01');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Textarea text size', () => {
  it('keeps 16 px text on wide screens (no md:text-sm, iOS would zoom)', () => {
    render(<Textarea aria-label="Notiz" />);
    const cls = screen.getByLabelText('Notiz').className;
    expect(cls).toContain('text-base');
    expect(cls).not.toMatch(/(^|\s)md:text-sm(\s|$)/);
  });
});
