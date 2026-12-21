import { describe, expect, it } from 'vitest';
import { headActions } from '../e2e/tapTargets';

/**
 * The pure part of the one action check (`headActions` in `e2e/tapTargets.ts`, plan 2026-12-koepfe-ein-menue
 * H1): a head holds at most one action; status signs and values (`data-head-indicator`) are left out by the
 * collector, so they never appear here.
 */

describe('headActions', () => {
  it('passes a head with one action icon', () => {
    expect(headActions([{ label: 'Schritte', actions: ['"Schritte löschen"'] }])).toEqual([]);
  });

  it('passes a head with only the menu beside its signs (syringe, cloud, picker left out)', () => {
    expect(headActions([{ label: 'Frühstück', actions: ['"Aktionen für Frühstück"'] }])).toEqual([]);
  });

  it('passes a head without actions', () => {
    expect(headActions([{ label: 'Lebensmittel', actions: [] }])).toEqual([]);
  });

  it('reports a head with two or more action icons', () => {
    expect(
      headActions([
        { label: 'Mittagessen', actions: ['"Einfügen"', '"Aktionen für Mittagessen"', '"Essen eintragen"'] },
        { label: 'Meal', actions: ['"Anpinnen"', '"Meal löschen"'] },
      ]),
    ).toEqual([
      'head "Mittagessen": 3 actions ("Einfügen", "Aktionen für Mittagessen", "Essen eintragen"), put them into HeadMenu',
      'head "Meal": 2 actions ("Anpinnen", "Meal löschen"), put them into HeadMenu',
    ]);
  });
});
