import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SuggestionTile } from '@/components/SuggestionTile';
import { FooterRow, rowClass, rowWithLinkClass } from '@/components/tappable';

/**
 * Findings M5, M6, N4 (Bausteine 2026-12-19): the chosen option of `RangeSwitch` carries a mark of
 * 3:1 (an inset ring in `--primary`, contrast pinned in `contrast.test.ts`), and keyboard focus on rows,
 * foot rows and suggestion tiles is a full 2 px ring drawn inside the element (never cut off by an
 * `overflow` of the card or the scrolling strip). Focus marks stay `focus-visible` only, so a finger
 * sees no difference.
 */

afterEach(cleanup);

const classes = (s: string) => s.split(/\s+/).filter(Boolean);

/** Classes that would show on a tap (`focus:`, not `focus-visible:`). */
const tapFocus = (s: string) => classes(s).filter((c) => /(^|:)focus:/.test(c));

describe('keyboard focus on rows (M6)', () => {
  it('rowClass draws a full inset ring on focus-visible', () => {
    expect(classes(rowClass)).toEqual(
      expect.arrayContaining([
        'focus-visible:ring-2',
        'focus-visible:ring-focus-ring',
        'focus-visible:ring-inset',
      ]),
    );
    expect(tapFocus(rowClass)).toEqual([]);
  });

  it('rowWithLinkClass draws it while its link has focus-visible', () => {
    expect(classes(rowWithLinkClass)).toEqual(
      expect.arrayContaining([
        'has-[a:focus-visible]:ring-2',
        'has-[a:focus-visible]:ring-focus-ring',
        'has-[a:focus-visible]:ring-inset',
      ]),
    );
    expect(tapFocus(rowWithLinkClass)).toEqual([]);
  });
});

describe('focus rings drawn inside (N4)', () => {
  it('FooterRow', () => {
    render(<FooterRow icon="right">Alle Einträge</FooterRow>);
    const c = classes(screen.getByRole('button', { name: 'Alle Einträge' }).className);
    expect(c).toEqual(
      expect.arrayContaining([
        'focus-visible:ring-2',
        'focus-visible:ring-focus-ring',
        'focus-visible:ring-inset',
      ]),
    );
    expect(c.some((x) => x.includes('ring-ring/'))).toBe(false);
  });

  it('SuggestionTile', () => {
    render(<SuggestionTile title="Banane" detail="120 g · 107 kcal" onClick={() => {}} />);
    const c = classes(screen.getByRole('button').className);
    expect(c).toEqual(
      expect.arrayContaining([
        'focus-visible:ring-2',
        'focus-visible:ring-focus-ring',
        'focus-visible:ring-inset',
      ]),
    );
    expect(c.some((x) => x.includes('ring-ring/'))).toBe(false);
  });
});

describe('chosen option of RangeSwitch (M5)', () => {
  it('carries an inset ring in --primary, the others do not differ in size', () => {
    render(
      <RangeSwitch
        label="Zeitraum"
        options={[
          { value: '7', label: '7 T' },
          { value: '30', label: '30 T' },
        ]}
        value="30"
        onChange={() => {}}
      />,
    );
    const chosen = screen.getByRole('radio', { name: '30 T' });
    const other = screen.getByRole('radio', { name: '7 T' });
    expect(chosen.getAttribute('data-state')).toBe('on');
    expect(other.getAttribute('data-state')).toBe('off');
    const c = classes(chosen.className);
    expect(c).toEqual(
      expect.arrayContaining(['data-[state=on]:inset-ring-2', 'data-[state=on]:inset-ring-primary']),
    );
    // Same geometry for both: height, text size and weight are no state classes.
    expect(c.filter((x) => x.startsWith('data-[state=on]:') && /(h-|text-sm|font-)/.test(x))).toEqual([]);
    expect(other.className).toBe(chosen.className);
  });
});
