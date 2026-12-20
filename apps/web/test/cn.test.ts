import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn', () => {
  it('keeps the own text sizes next to a text colour', () => {
    expect(cn('text-micro text-on-photo')).toBe('text-micro text-on-photo');
    expect(cn('text-stat-md font-bold', 'text-over')).toBe('text-stat-md font-bold text-over');
  });
  it('lets a later text size win', () => {
    expect(cn('text-sm', 'text-caption')).toBe('text-caption');
  });
});
