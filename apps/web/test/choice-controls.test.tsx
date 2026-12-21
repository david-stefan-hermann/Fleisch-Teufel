import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Field, TextAreaField } from '@/components/Field';
import { HintField } from '@/components/HintField';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import { FooterRow } from '@/components/tappable';
import { TotalAmount } from '@/components/TotalAmount';
import { Badge } from '@/components/ui/badge';
import { SaveTrainingDialog } from '@/components/SaveTrainingDialog';

/** One component per task of the design system review (bibliothek.md M1, M2, M3, L10, L11). */

afterEach(cleanup);

const SEX = [
  { value: 'male', label: 'Männlich' },
  { value: 'female', label: 'Weiblich' },
] as const;

describe('RangeSwitch, the one small choice (M2)', () => {
  it('keeps the choice when the chosen option is tapped again', () => {
    const onChange = vi.fn();
    render(<RangeSwitch label="Geschlecht" options={SEX} value="male" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Männlich' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Weiblich' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('female');
  });

  it('shows no choice for a null value and is named by the label of its Field', () => {
    render(
      <Field label="Geschlecht">
        {(labelId) => (
          <RangeSwitch aria-labelledby={labelId} options={SEX} value={null} onChange={() => {}} />
        )}
      </Field>,
    );
    const group = screen.getByRole('radiogroup', { name: 'Geschlecht' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.getAttribute('aria-checked')),
    ).toEqual(['false', 'false']);
  });

  it('locks every option when disabled and offers the 48 px size next to pictures', () => {
    const { rerender } = render(
      <RangeSwitch label="Intensität" options={SEX} value="male" onChange={() => {}} disabled />,
    );
    for (const radio of screen.getAllByRole('radio'))
      expect((radio as HTMLButtonElement).disabled).toBe(true);
    rerender(<RangeSwitch label="Größe" size="lg" options={SEX} value="male" onChange={() => {}} />);
    for (const radio of screen.getAllByRole('radio')) expect(radio.className).toMatch(/(^| )h-12( |$)/);
  });

  it('renders option icons and hides them on a phone only when asked', () => {
    const options = [
      { value: 'a', label: 'Verlauf', icon: <svg data-testid="icon" /> },
      { value: 'b', label: 'Galerie' },
    ] as const;
    const { rerender } = render(
      <RangeSwitch label="Ansicht" options={options} value="a" onChange={() => {}} />,
    );
    expect(screen.getByTestId('icon')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Verlauf' }).className).not.toContain('max-sm:[&>svg]:hidden');
    rerender(<RangeSwitch label="Ansicht" options={options} value="a" onChange={() => {}} iconsFrom="sm" />);
    expect(screen.getByRole('radio', { name: 'Verlauf' }).className).toContain('max-sm:[&>svg]:hidden');
  });
});

describe('TextAreaField and HintField, labelled fields of several lines (M1)', () => {
  it('labels the field, reports the text and links hint or error', () => {
    function Note({ error }: { error?: string }) {
      const [v, setV] = useState('');
      return (
        <TextAreaField label="Notiz (optional)" value={v} onChange={setV} hint="Nur für dich" error={error}>
          <span>Chips</span>
        </TextAreaField>
      );
    }
    const { rerender } = render(<Note />);
    const field = screen.getByLabelText('Notiz (optional)') as HTMLTextAreaElement;
    expect(field.tagName).toBe('TEXTAREA');
    expect(field.className).toContain('min-h-20');
    fireEvent.change(field, { target: { value: 'Bankdrücken' } });
    expect(field.value).toBe('Bankdrücken');
    expect(document.getElementById(field.getAttribute('aria-describedby')!)!.textContent).toBe(
      'Nur für dich',
    );
    // What the field carries stands between the field and its note.
    expect(field.nextElementSibling!.textContent).toBe('Chips');
    rerender(<Note error="Zu lang" />);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const note = document.getElementById(field.getAttribute('aria-describedby')!)!;
    expect(note.getAttribute('role')).toBe('alert');
    expect(note.textContent).toBe('Zu lang');
  });

  it('starts the analysis hint as one line and links the count once it shows', () => {
    const { rerender } = render(
      <HintField label="Hinweis für die Analyse" value="kurz" onChange={() => {}} />,
    );
    const field = screen.getByLabelText('Hinweis für die Analyse') as HTMLTextAreaElement;
    expect(field.rows).toBe(1);
    expect(field.maxLength).toBe(1000);
    expect(field.getAttribute('aria-describedby')).toBeNull();
    rerender(<HintField label="Hinweis für die Analyse" value={'x'.repeat(850)} onChange={() => {}} />);
    expect(document.getElementById(field.getAttribute('aria-describedby')!)!.textContent).toBe(
      '850 von höchstens 1.000 Zeichen',
    );
  });
});

describe('Save dialogs choose with the ChoiceList (M3)', () => {
  it('moves between "aktualisieren" and "neu" with the arrow keys like every ChoiceList', () => {
    render(
      <SaveTrainingDialog
        open
        onOpenChange={() => {}}
        count={2}
        existing={{ name: 'Gym-Besuch' }}
        defaultName="Gym-Besuch"
        onConfirm={() => {}}
      />,
    );
    const update = screen.getByRole('radio', { name: '„Gym-Besuch“ aktualisieren' });
    fireEvent.keyDown(update, { key: 'ArrowDown' });
    expect(
      screen.getByRole('radio', { name: 'Als neues Training speichern' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByLabelText('Name')).toBeTruthy();
  });

  it('shows the two ways of the meal dialog as rows of one radiogroup', () => {
    render(
      <SaveMealDialog
        open
        onOpenChange={() => {}}
        count={2}
        defaultName="Curry vom Foto"
        existing={{ name: 'Curry' }}
        onConfirm={() => {}}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Speichern als' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['„Curry“ aktualisieren', 'Als neues Meal speichern']);
  });
});

describe('Library leftovers (L10, L11)', () => {
  it('draws the foot of a card itself: hairline above, 16 px in', () => {
    render(<FooterRow icon="right">Alle Fotos</FooterRow>);
    const row = screen.getByRole('button', { name: 'Alle Fotos' });
    expect(row.className).toMatch(/(^| )border-t( |$)/);
    expect(row.className).toMatch(/(^| )px-4( |$)/);
  });

  it('gives a Badge without a variant the secondary look', () => {
    render(<Badge>Neu</Badge>);
    expect(screen.getByText('Neu').getAttribute('data-variant')).toBe('secondary');
  });

  it('keeps the quick factors of the total amount', () => {
    const onCommit = vi.fn();
    render(<TotalAmount id="t" scale={1} baseGrams={200} label="Gegessen gesamt" onCommit={onCommit} />);
    const group = screen.getByRole('group', { name: 'Gesamtmenge schnell wählen' });
    expect(
      within(group)
        .getByRole('button', { name: /^100\s%$/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: /^150\s%$/ }));
    expect(onCommit).toHaveBeenCalledWith(1.5);
  });
});
