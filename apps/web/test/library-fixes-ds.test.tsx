import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiscardDialog } from '@/components/DiscardDialog';
import { IngredientCard } from '@/components/IngredientCard';
import { NumberField, unitPaddingClass } from '@/components/NumberField';
import { DayStartPage } from '@/features/more/DayStartPage';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';

vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
vi.mock('@/hooks/data', () => ({
  useSettings: () => ({ dayStartHour: null }),
  useTrainingHistory: () => undefined,
  useCurrentWeight: () => null,
}));
vi.mock('@/features/exercise/training', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/exercise/training')>()),
  useTypeOptions: () => [],
}));
vi.mock('@/components/Page', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

afterEach(cleanup);

describe('NumberField unit padding', () => {
  it('reserves room after the unit by its length', () => {
    expect(unitPaddingClass('g')).toBe('pr-7');
    expect(unitPaddingClass('%')).toBe('pr-7');
    expect(unitPaddingClass('kg')).toBe('pr-10');
    expect(unitPaddingClass('kcal')).toBe('pr-14');
    expect(unitPaddingClass('Min.')).toBe('pr-14');
    expect(unitPaddingClass('Schritte')).toBe('pr-20');
  });

  it('gives a short unit less padding than a long one', () => {
    render(
      <>
        <NumberField label="Eiweiß" value={2500} onValueChange={() => {}} unit="g" />
        <NumberField label="Energie" value={2500} onValueChange={() => {}} unit="kcal" />
      </>,
    );
    const protein = screen.getByLabelText('Eiweiß');
    expect(protein.className).toContain('pr-7');
    expect(protein.className).not.toContain('pr-14');
    expect(screen.getByLabelText('Energie').className).toContain('pr-14');
  });
});

describe('IngredientCard', () => {
  it('removes with the red 44 px trash of EditableNameList and keeps its name', () => {
    const onRemove = vi.fn();
    render(
      <IngredientCard name="Honig" kcal={64} onRemove={onRemove}>
        <span />
      </IngredientCard>,
    );
    const button = screen.getByRole('button', { name: 'Honig entfernen' });
    expect(button.getAttribute('data-size')).toBe('icon-lg');
    expect(button.querySelector('svg')!.getAttribute('class')).toMatch(/text-destructive/);
    fireEvent.click(button);
    expect(onRemove).toHaveBeenCalledOnce();
  });
});

describe('DiscardDialog canSave', () => {
  const props = { open: true, name: 'die Ziele', onKeepEditing: () => {}, onDiscard: () => {} };

  it('disables only the save button while the form cannot be saved', () => {
    const onSave = vi.fn();
    render(<DiscardDialog {...props} onSave={onSave} canSave={false} />);
    const save = screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Verwerfen' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves by default', () => {
    render(<DiscardDialog {...props} onSave={() => {}} />);
    expect((screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('DayStartPage', () => {
  it('names the card like the steps minimum and the select by its aria-label', () => {
    render(<DayStartPage />);
    expect(screen.getByRole('heading', { name: 'Der Tag beginnt um' })).toBeTruthy();
    const select = screen.getByRole('combobox', { name: 'Der Tag beginnt um' });
    expect(select.textContent).toContain('5 Uhr');
    expect(document.querySelector('label')).toBeNull();
  });
});

describe('TrainingSuggestions', () => {
  it('reads "Zuletzt" like the meal suggestions', () => {
    render(<TrainingSuggestions date="2026-12-19" leading={<li>Wie gestern</li>} />);
    expect(screen.getByText('Zuletzt')).toBeTruthy();
    expect(screen.queryByText('Zuletzt & häufig')).toBeNull();
  });
});
