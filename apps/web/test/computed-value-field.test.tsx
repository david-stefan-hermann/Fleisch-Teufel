import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ComputedValueField } from '@/components/ComputedValueField';

afterEach(cleanup);

function Harness({ computed, start = null }: { computed: number | null; start?: number | null }) {
  const [own, setOwn] = useState<number | null>(start);
  return (
    <>
      <ComputedValueField
        label="Wasser"
        computed={computed}
        own={own}
        onOwnChange={setOwn}
        unit="kg"
        decimals={1}
        tone="neutral"
        note="aus den Wiegungen"
      />
      <output data-testid="own">{own === null ? 'null' : String(own)}</output>
    </>
  );
}

const input = () => screen.getByLabelText('Wasser');
const own = () => screen.getByTestId('own').textContent;

describe('ComputedValueField', () => {
  it('shows the computed value and the note until something is typed', () => {
    render(<Harness computed={1.2} />);
    expect(input()).toHaveProperty('value', '1,2');
    expect(screen.getByText('aus den Wiegungen')).toBeTruthy();
    fireEvent.change(input(), { target: { value: '1,2' } });
    expect(own()).toBe('null');
    fireEvent.change(input(), { target: { value: '1,54' } });
    expect(own()).toBe('1.5');
    expect(screen.queryByText('aus den Wiegungen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Berechneten Wert verwenden (1,2 kg)' }));
    expect(own()).toBe('null');
    expect(input()).toHaveProperty('value', '1,2');
  });

  it('marks an emptied field as NaN while there is a computed value', () => {
    render(<Harness computed={1.2} start={1.5} />);
    fireEvent.change(input(), { target: { value: '' } });
    expect(own()).toBe('NaN');
    expect(screen.getByRole('button', { name: /Berechneten Wert verwenden/ })).toBeTruthy();
  });

  it('without a computed value: empty is nothing typed, the link has no number', () => {
    render(<Harness computed={null} />);
    expect(input()).toHaveProperty('value', '');
    fireEvent.change(input(), { target: { value: '2' } });
    expect(own()).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Berechneten Wert verwenden' }));
    expect(own()).toBe('null');
    fireEvent.change(input(), { target: { value: '2' } });
    fireEvent.change(input(), { target: { value: '' } });
    expect(own()).toBe('null');
  });

  it('renders no empty line without a note', () => {
    const { container } = render(
      <ComputedValueField label="Wasser" computed={1.2} onOwnChange={() => {}} unit="kg" tone="neutral" />,
    );
    expect(container.querySelectorAll('p')).toHaveLength(0);
    cleanup();
    const empty = render(
      <ComputedValueField label="Wasser" computed={1.2} unit="kg" tone="neutral" note="" />,
    );
    expect(empty.container.querySelectorAll('p')).toHaveLength(0);
  });

  it('shows the link once a value is typed, also without a note', () => {
    function NoNote() {
      const [value, setValue] = useState<number | null>(null);
      return (
        <ComputedValueField
          label="Wasser"
          computed={1.2}
          own={value}
          onOwnChange={setValue}
          unit="kg"
          decimals={1}
          tone="neutral"
        />
      );
    }
    render(<NoNote />);
    fireEvent.change(input(), { target: { value: '2' } });
    expect(screen.getByRole('button', { name: 'Berechneten Wert verwenden (1,2 kg)' })).toBeTruthy();
  });
});
