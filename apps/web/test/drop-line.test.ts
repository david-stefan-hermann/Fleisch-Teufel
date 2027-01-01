import { describe, expect, it } from 'vitest';
import { betweenColumns, betweenRows, staysPut } from '@/components/desktop/dropLine';

/** Where a dragged column or row lands: a line between two neighbours, the half under the pointer decides. */

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('between columns', () => {
  const columns = [rect(0, 10, 100, 200), rect(112, 10, 100, 260)];

  it('stands upright in the middle between two columns, as high as the highest', () => {
    expect(betweenColumns(columns, 120)).toEqual({
      at: 1,
      line: { left: 104.5, top: 10, width: 3, height: 260 },
    });
  });

  it('stands as far outside at the front and at the end', () => {
    expect(betweenColumns(columns, 10)!.line.left).toBe(-7.5);
    expect(betweenColumns(columns, 200)).toMatchObject({ at: 2, line: { left: 216.5 } });
  });

  it('is nowhere without columns', () => expect(betweenColumns([], 0)).toBeNull());
});

describe('between rows', () => {
  const list = rect(10, 0, 112, 300);
  const rows = [rect(10, 0, 112, 40), rect(10, 40, 112, 40)];

  it('lies flat between two rows', () => {
    expect(betweenRows(rows, list, 45)).toEqual({
      at: 1,
      line: { left: 16, top: 38.5, width: 100, height: 3 },
    });
  });

  it('lies under the last row at the end and at the top of an empty list', () => {
    expect(betweenRows(rows, list, 70)).toMatchObject({ at: 2, line: { top: 78.5 } });
    expect(betweenRows([], list, 70)).toMatchObject({ at: 0, line: { top: 2.5 } });
  });
});

it('draws no line where nothing would change', () => {
  expect(staysPut(1, 1)).toBe(true);
  expect(staysPut(1, 2)).toBe(true);
  expect(staysPut(1, 0)).toBe(false);
  expect(staysPut(-1, 0)).toBe(false);
});
