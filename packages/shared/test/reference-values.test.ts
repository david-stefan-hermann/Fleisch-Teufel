import { describe, expect, it } from 'vitest';
import catalog from '../src/nutrients-catalog.json';
import { REFERENCE_VALUES, referenceValue } from '../src/referenceValues.js';

describe('referenceValue', () => {
  it('goes by sex and age band', () => {
    expect(referenceValue('VITAA', 'male', 30)).toBe(850);
    expect(referenceValue('VITAA', 'female', 30)).toBe(700);
    expect(referenceValue('VITAA', 'male', 65)).toBe(800);
    expect(referenceValue('CA', 'female', 18)).toBe(1200);
    expect(referenceValue('CA', 'female', 19)).toBe(1000);
    expect(referenceValue('FE', 'female', 50)).toBe(16);
    expect(referenceValue('FE', 'female', 51)).toBe(14);
    expect(referenceValue('THIA', 'male', 70)).toBe(1.1);
  });

  it('is null without sex or age, under 15 and for components without one', () => {
    expect(referenceValue('VITC', null, 30)).toBeNull();
    expect(referenceValue('VITC', 'male', null)).toBeNull();
    expect(referenceValue('VITC', 'male', 14)).toBeNull();
    expect(referenceValue('CU', 'male', 30)).toBeNull();
    expect(referenceValue('toString', 'male', 30)).toBeNull();
  });

  it('uses components of the catalog with ascending bands', () => {
    for (const [code, { bands }] of Object.entries(REFERENCE_VALUES)) {
      expect(
        catalog.some((c) => c.code === code),
        code,
      ).toBe(true);
      expect(bands[0]![0]).toBe(15);
      expect(bands.map(([from]) => from)).toEqual(bands.map(([from]) => from).sort((a, b) => a - b));
    }
    // The units the values are written in.
    const unit = (code: string) => catalog.find((c) => c.code === code)!.unit;
    expect([unit('VITB6'), unit('NIAEQ'), unit('VITE'), unit('FOL')]).toEqual(['µg', 'mg', 'mg', 'µg']);
  });
});
