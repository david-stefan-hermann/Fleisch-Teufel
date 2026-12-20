import { describe, expect, it } from 'vitest';
import { comparePinned } from '../src/pins.js';
import { exerciseTemplateSchema, pinId, pinSchema, requiredId, SYNC_SCHEMAS } from '../src/schemas.js';

describe('pins', () => {
  it('has a fixed id per kind and ref', () => {
    expect(pinId('food', 'bls:B123')).toBe('p:food:bls:B123');
    expect(pinId('sport', 'running')).toBe('p:sport:running');
    expect(requiredId('pins', { kind: 'meal', ref: 'abc' })).toBe('p:meal:abc');
  });

  it('refuses a ref that makes the id too long', () => {
    expect(() => pinId('food', 'x'.repeat(62))).toThrow();
  });

  it('round-trips through its schema and is registered for sync', () => {
    const pin = {
      id: pinId('food', 'off:4001'),
      updatedAt: 1,
      deleted: false,
      kind: 'food',
      ref: 'off:4001',
      name: 'Skyr',
    };
    expect(pinSchema.parse(pin)).toEqual(pin);
    expect(SYNC_SCHEMAS.pins).toBe(pinSchema);
    expect(pinSchema.safeParse({ ...pin, kind: 'training' }).success).toBe(false);
    expect(pinSchema.safeParse({ ...pin, name: ' ' }).success).toBe(false);
  });

  it('gives saved trainings a nullable photo that older records lack', () => {
    const t = exerciseTemplateSchema.parse({
      id: 't1',
      updatedAt: 1,
      deleted: false,
      name: 'Push',
      typeKey: 'running',
      typeName: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      note: null,
    });
    expect(t.photoId).toBeNull();
  });

  it('orders pinned things by use, then recency, then name', () => {
    const rows = [
      { name: 'Zucchini', uses: 0, lastAt: null },
      { name: 'apfel', uses: 0, lastAt: null },
      { name: 'Brot', uses: 2, lastAt: 100 },
      { name: 'Käse', uses: 2, lastAt: 200 },
      { name: 'Milch', uses: 5, lastAt: 50 },
      { name: 'Ei', uses: 0, lastAt: 300 },
    ];
    expect([...rows].sort(comparePinned).map((r) => r.name)).toEqual([
      'Milch',
      'Käse',
      'Brot',
      'Ei',
      'apfel',
      'Zucchini',
    ]);
  });
});
