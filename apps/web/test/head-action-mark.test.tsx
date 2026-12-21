import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { IngredientCard } from '@/components/IngredientCard';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/**
 * The heads the end line check (`e2e/rowEnds.ts`) reads by their mark `data-head-action`: the trash of
 * `IngredientCard` and `DialogHeader action`, each with the margin that puts its glyph centre on the line
 * (30 px before a card's edge, 38 px inside a dialog's border).
 */

afterEach(cleanup);

describe('head actions on the end line', () => {
  it('IngredientCard: the trash sits in a marked place that reaches 8 px further right', () => {
    render(
      <IngredientCard name="Apfel" kcal={52} onRemove={() => {}}>
        <p>x</p>
      </IngredientCard>,
    );
    const button = screen.getByRole('button', { name: 'Apfel entfernen' });
    const mark = button.closest('[data-head-action]')!;
    expect(mark).not.toBeNull();
    expect(mark.className).toMatch(/(^| )-mr-2( |$)/);
    // Tap target unchanged: the 44 px icon button.
    expect(button.className).toContain('size-11');
  });

  it('DialogHeader: the action sits in a marked place ending 20 px inside the border', () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader action={<button>Löschen</button>}>
            <DialogTitle>Gewicht</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    const mark = screen.getByRole('button', { name: 'Löschen' }).parentElement!;
    expect(mark.hasAttribute('data-head-action')).toBe(true);
    // A 36 px head icon (one `--head-icon-pitch`) ends 20 px inside: its glyph centre 38 px, the end line.
    expect(mark.className).toMatch(/(^| )-mr-1( |$)/);
    expect(mark.className).toMatch(/(^| )head-icons( |$)/);
    expect(mark.className).toMatch(/(^| )-mt-2\.5( |$)/);
  });
});
