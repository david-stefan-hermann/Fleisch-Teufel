import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { isAsidePage, useAside } from '@/features/assistant/aside';
import { isDroppedAside } from '@/features/assistant/place';

beforeEach(() => localStorage.clear());

const LIST = '/shopping/0199c3a0-7f1e-7abc-8def-0123456789ab';
const visit = (path = '/') => {
  const { result, rerender } = renderHook(({ path }) => useAside(path), { initialProps: { path } });
  return {
    go: (path: string) => rerender({ path }),
    is: (noRoom = false) => result.current.is(noRoom),
    choose: (aside: boolean, noRoom = false) => act(() => result.current.choose(aside, noRoom)),
  };
};

describe('putting the assistant aside', () => {
  it('only the page of one list does it by itself', () => {
    expect([LIST, '/shopping', '/shopping/access', '/', '/photo'].map(isAsidePage)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('a list puts it aside, leaving brings it back; opened there it stays for this visit', () => {
    const a = visit();
    expect(a.is()).toBe(false);
    a.go(LIST);
    expect(a.is()).toBe(true);
    a.choose(false);
    expect(a.is()).toBe(false);
    a.go('/');
    expect(a.is()).toBe(false);
    a.go(LIST);
    expect(a.is()).toBe(true);
  });

  it('the person’s own choice holds everywhere and after a start, a list never changes it', () => {
    const a = visit();
    a.choose(true);
    a.go('/more');
    expect(a.is()).toBe(true);
    a.go(LIST);
    a.choose(false);
    a.go('/');
    expect(a.is()).toBe(true);
    expect(visit('/').is()).toBe(true);
    a.choose(false);
    a.go(LIST);
    a.choose(false);
    a.choose(true);
    a.go('/');
    expect(a.is()).toBe(false);
  });

  it('without room it is aside, never lost, and can be opened there', () => {
    const a = visit('/photo');
    expect(a.is(true)).toBe(true);
    a.choose(false, true);
    expect(a.is(true)).toBe(false);
    a.go('/');
    expect(a.is()).toBe(false);
  });
});

describe('isDroppedAside', () => {
  const drop = { size: 56, width: 390 };
  it('a swipe towards its edge, not away from it and not along it', () => {
    const right = { ...drop, edge: 'right', x: 340 } as const;
    expect(isDroppedAside({ ...right, dx: 24, dy: 5 })).toBe(true);
    expect(isDroppedAside({ ...right, dx: 24, dy: 40 })).toBe(false);
    expect(isDroppedAside({ ...right, dx: -24, dy: 0 })).toBe(false);
    expect(isDroppedAside({ ...drop, edge: 'left', x: 0, dx: -30, dy: 5 })).toBe(true);
  });

  it('carried to either edge it has to be pushed over it', () => {
    const carried = { ...drop, edge: 'right', dy: 100 } as const;
    expect(isDroppedAside({ ...carried, x: 0, dx: -318 })).toBe(false);
    expect(isDroppedAside({ ...carried, x: -24, dx: -340 })).toBe(true);
    expect(isDroppedAside({ ...drop, edge: 'left', x: 360, dx: 340, dy: 250 })).toBe(true);
  });
});
