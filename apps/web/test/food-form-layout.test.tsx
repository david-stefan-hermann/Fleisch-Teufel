import { targetsForDate } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ComputedValueField } from '@/components/ComputedValueField';
import { NutrientEditor } from '@/components/NutrientEditor';
import { initFromFood } from '@/features/foods/customFoodForm';

afterEach(cleanup);

describe('ComputedValueField layout="field"', () => {
  it('is a plain field: label above, no frame, the quiet mark when typed', () => {
    render(
      <ComputedValueField
        layout="field"
        label="Kalorien"
        computed={113}
        own={120}
        onOwnChange={() => {}}
        unit="kcal"
        tone="neutral"
      />,
    );
    const input = screen.getByLabelText('Kalorien');
    expect(input.closest('.bg-card')).toBeNull();
    expect(input.closest('div.grid')!.firstElementChild!.tagName).toBe('LABEL');
    // No light ink ring (a glaring double outline in dark mode).
    expect(input.className).not.toMatch(/border-foreground|ring-foreground/);
    expect(input.className).toContain('border-muted-foreground');
    expect(screen.getByRole('button', { name: 'Berechneten Wert verwenden (113 kcal)' })).toBeTruthy();
  });
});

describe('NutrientEditor micro rows', () => {
  it('stand in one grid, so every field starts in the same column', () => {
    render(
      <NutrientEditor
        state={initFromFood(null)}
        onChange={() => {}}
        onResetKcal={() => {}}
        targets={{ micros: targetsForDate([], '2026-12-19').micros }}
        defaultMicrosOpen
      />,
    );
    const rows = document.querySelectorAll('[data-micro]');
    expect(rows).toHaveLength(4);
    const list = rows[0]!.parentElement!;
    expect(list.className).toContain('grid-cols-[minmax(0,1fr)_auto_auto]');
    for (const row of rows) {
      expect(row.className).toContain('grid-cols-subgrid');
      expect(row.className).toContain('col-span-3');
    }
    // The long name wraps with the normal line height, not a tight one.
    const label = screen.getByText('Gesättigte Fettsäuren');
    expect(label.className).not.toContain('leading-5');
  });
});
