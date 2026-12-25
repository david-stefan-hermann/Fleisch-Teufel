import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AmountEditor } from '@/components/AmountEditor';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DateField, TimeField } from '@/components/DateField';
import { DurationField } from '@/components/DurationField';
import { EntryComposer } from '@/components/EntryComposer';
import { TextAreaField, TextField } from '@/components/Field';
import { HintField } from '@/components/HintField';
import { NameField } from '@/components/NameDialog';
import { NumberField } from '@/components/NumberField';
import { SearchField } from '@/components/SearchField';
import { UsernameHint } from '@/components/UsernameHint';
import { Input } from '@/components/ui/input';
import { basePortion } from '@/lib/amounts';

/**
 * Safari offers contacts and passwords over the keyboard for a field it guesses to be a name or a login, whatever
 * `autocomplete="off"` says (plan 2026-12-einkaufsliste, section 3). Every field of the library that wants no autofill
 * is named "search" and has a label Safari can read; the fields of a login keep theirs.
 */

afterEach(cleanup);

const none = () => {};
const GRAMS = basePortion('g');

const FIELDS: Record<string, ReactElement> = {
  TextField: <TextField label="Name" value="" onChange={none} />,
  TextAreaField: <TextAreaField label="Notiz" value="" onChange={none} />,
  'TextAreaField labelledBy': (
    <>
      <h2 id="notiz">Notiz</h2>
      <TextAreaField labelledBy="notiz" value="" onChange={none} />
    </>
  ),
  HintField: <HintField label="Hinweis" value="" onChange={none} />,
  NameField: <NameField value="" onChange={none} onEnter={none} />,
  NumberField: <NumberField label="Menge" value={1} onValueChange={none} />,
  DurationField: <DurationField value={45} onCommit={none} />,
  ComputedValueField: (
    <ComputedValueField
      label="Kalorien"
      unit="kcal"
      tone="neutral"
      computed={100}
      own={90}
      onOwnChange={none}
    />
  ),
  AmountEditor: (
    <AmountEditor
      name="Skyr"
      unit="g"
      onCommit={none}
      portions={[GRAMS]}
      value={{ portion: GRAMS, quantity: 1 }}
      onChange={none}
    />
  ),
  SearchField: <SearchField label="Lebensmittel suchen" value="" onChange={none} />,
  EntryComposer: (
    <EntryComposer
      label="Neuer Eintrag"
      placeholder="Neuer Eintrag"
      value=""
      onChange={none}
      onSubmit={none}
      canSubmit={false}
      submitLabel="Eintrag anlegen"
    />
  ),
};

describe('no autofill offer', () => {
  for (const [name, field] of Object.entries(FIELDS))
    it(`${name}: "off" goes with name="search" and a label in the page`, () => {
      const { container } = render(field);
      const inputs = [
        ...container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
      ];
      expect(inputs.length).toBeGreaterThan(0);
      for (const el of inputs) {
        expect(el.getAttribute('autocomplete')).toBe('off');
        expect(el.name).toBe('search');
        const title = document.getElementById(el.getAttribute('aria-labelledby') ?? '');
        expect(el.labels?.[0]?.textContent || title?.textContent).toBeTruthy();
      }
    });

  it('the words of the entry field never say "Name"', () => {
    const { container } = render(FIELDS.EntryComposer!);
    expect(container.innerHTML).not.toMatch(/name(?!="search")/i);
  });
});

describe('fields with a purpose keep their autofill', () => {
  it.each(['username', 'current-password', 'new-password', 'email', 'bday'])(
    '%s gets no other name',
    (purpose) => {
      const { container } = render(<TextField label="x" value="" onChange={none} autoComplete={purpose} />);
      const input = container.querySelector('input')!;
      expect(input.getAttribute('autocomplete')).toBe(purpose);
      expect(input.hasAttribute('name')).toBe(false);
    },
  );

  it('a name of its own wins, and dates, times and the hidden login name stay as they are', () => {
    const { container } = render(
      <>
        <Input autoComplete="off" name="eigener" />
        <DateField label="Geburtsdatum" value="" onChange={none} autoComplete="bday" />
        <TimeField label="Uhrzeit" value="12:00" onChange={none} />
        <UsernameHint email="a@example.com" />
      </>,
    );
    expect([...container.querySelectorAll('input')].map((el) => el.getAttribute('name'))).toEqual([
      'eigener',
      null,
      null,
      'username',
    ]);
  });
});
