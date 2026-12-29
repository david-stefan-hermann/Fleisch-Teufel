import { targetsForDate } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartLegend, type LegendEntry } from '@/components/ChartLegend';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Stat, StatGrid } from '@/components/StatGrid';
import { fmtDayDotYear } from '@/lib/format';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { weightDelta } from '@/features/progress/weightRow';

afterEach(cleanup);

const entries = (toggle: boolean): LegendEntry[] => [
  {
    key: 'w',
    swatch: 'point',
    color: 'red',
    label: 'Gewicht',
    value: '84 kg',
    onToggle: toggle ? () => {} : undefined,
  },
  {
    key: 'm',
    swatch: 'line',
    color: 'red',
    label: '7-Tage-Mittel',
    value: '84,2 kg',
    onToggle: toggle ? () => {} : undefined,
  },
  { key: 'p', swatch: 'region', color: 'grey', label: 'Kreatin-Phase', value: '–' },
];

describe('ChartLegend', () => {
  it('table: the entries flow side by side, each value right behind its label', () => {
    render(<ChartLegend layout="table" title="Fr., 18. Dez. 2026" items={entries(true)} data-testid="lg" />);
    const list = screen.getByRole('list', { name: 'Legende' });
    expect(list.className).toContain('flex-wrap');
    const mean = screen.getByRole('button', { name: /7-Tage-Mittel/ });
    expect(mean.textContent).toBe('7-Tage-Mittel84,2 kg');
    expect(mean.className).not.toContain('justify-between');
  });

  it('a legend with buttons gives its plain entries the same 44 px height', () => {
    render(<ChartLegend layout="table" items={entries(true)} />);
    const phase = screen.getByText('Kreatin-Phase').closest('li')!.firstElementChild!;
    expect(phase.className).toContain('min-h-11');
    expect(screen.getByRole('button', { name: /Gewicht/ }).className).toContain('min-h-11');
  });

  it('without buttons the entries stay compact', () => {
    render(<ChartLegend layout="inline" items={entries(false)} />);
    const phase = screen.getByText('Kreatin-Phase').closest('li')!.firstElementChild!;
    expect(phase.className).toContain('min-h-7');
  });

  it('rows: one row per entry with the value at the right end', () => {
    render(<ChartLegend layout="rows" items={entries(false)} />);
    const row = screen.getByText('Gewicht').closest('li')!.firstElementChild!;
    expect(row.className).toContain('justify-between');
  });
});

describe('Stat', () => {
  it('a list of sub lines is one line each, empty ones dropped, none cut off', () => {
    render(
      <StatGrid columns={3}>
        <Stat label="Trend" value="84,46" unit="kg" sub={['84 kg am 18.12.', null, 'BMI 25,4']} />
      </StatGrid>,
    );
    const lines = document.querySelectorAll('[data-slot=stat-sub]');
    expect([...lines].map((l) => l.textContent)).toEqual(['84 kg am 18.12.', 'BMI 25,4']);
    for (const l of lines) expect(l.className).not.toContain('truncate');
  });

  it('a single sub still wraps', () => {
    render(
      <StatGrid columns={2}>
        <Stat label="Ø kcal" value="1.112" sub="Budget Ø 2.200" />
      </StatGrid>,
    );
    expect(document.querySelector('[data-slot=stat-sub]')!.className).toContain('break-words');
  });
});

describe('fmtDayDotYear', () => {
  it('leaves the year of today out and keeps another one', () => {
    expect(fmtDayDotYear('2026-06-30', '2026-12-29')).toBe('30.06.');
    expect(fmtDayDotYear('2025-12-30', '2026-01-02')).toBe('30.12.2025');
  });
});

describe('NutrientBreakdown macro row', () => {
  const targets = {
    kcal: 2200,
    proteinG: 175,
    carbsG: 220,
    fatG: 70,
    micros: targetsForDate([], '2026-12-18').micros,
  };
  const nutrients = { ENERCC: 1112, PROT625: 65.6, CHO: 139, FAT: 29 };

  it('never cuts the label', () => {
    render(<NutrientBreakdown variant="day" nutrients={nutrients} targets={targets} />);
    const label = screen.getByText('Kohlenhydrate');
    expect(label.className).not.toContain('truncate');
    expect(label.parentElement!.className).toContain('shrink-0');
  });

  it('with a target the energy share gives way on a narrow card, the rest stays', () => {
    render(<NutrientBreakdown variant="day" nutrients={nutrients} targets={targets} />);
    const row = document.querySelector('[data-macro=carbs]')!;
    expect(row.className).toContain('@container');
    const parts = [...row.querySelectorAll('div > span:last-child > span')].slice(1);
    const hidden = parts.filter((p) => p.className.includes('@max-sm:hidden')).map((p) => p.textContent);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toMatch(/^ · \d+\s%$/);
  });

  it('without a target nothing is hidden', () => {
    render(<NutrientBreakdown nutrients={nutrients} targets={targets} />);
    expect(document.querySelector('[data-macro=carbs] .\\@max-sm\\:hidden')).toBeNull();
  });
});

describe('weight list row', () => {
  it('gives the change against the entry before as a signed delta', () => {
    expect(weightDelta(-0.2)).toBe('-0,2');
    expect(weightDelta(0.15)).toBe('+0,15');
    expect(weightDelta(0)).toBeUndefined();
    expect(weightDelta(null)).toBeUndefined();
  });

  it('shows the delta small and grey behind the unit, on the line of the value', () => {
    render(
      <ItemList>
        <ItemRow title="Mo. 1.12." value={{ value: '84,2', unit: 'kg', delta: weightDelta(-0.2) }} />
      </ItemList>,
    );
    const delta = screen.getByText('-0,2');
    const unit = screen.getByText('kg', { exact: false });
    expect(delta.className).toContain('text-xs');
    expect(delta.className).toContain('text-muted-foreground');
    // Same line: the unit and the delta share the value's line element.
    expect(delta.parentElement).toBe(unit.parentElement);
    expect(unit.textContent).toBe(' kg');
  });
});
