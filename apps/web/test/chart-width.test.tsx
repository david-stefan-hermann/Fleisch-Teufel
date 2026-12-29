import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useChartWidth } from '@/hooks/useChartWidth';

let report: (width: number) => void = () => {};
const disconnect = vi.fn();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stub(clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
        report = (width) => act(() => cb([{ contentRect: { width } }]));
      }
      observe() {}
      disconnect = disconnect;
    },
  );
}

function Chart() {
  const [width, ref] = useChartWidth(900);
  return (
    <div ref={ref} style={{ paddingLeft: 8, paddingRight: 8 }}>
      {width}
    </div>
  );
}

it('draws at the content width of the box without waiting for the observer, then follows it', () => {
  stub(374);
  const { unmount } = render(<Chart />);
  expect(screen.getByText('358')).toBeTruthy();
  // The phone is turned.
  report(812.4);
  expect(screen.getByText('812')).toBeTruthy();
  // Hidden: the last real width stays.
  report(0);
  expect(screen.getByText('812')).toBeTruthy();
  disconnect.mockClear();
  unmount();
  expect(disconnect).toHaveBeenCalled();
});

it('keeps the initial width while the box has none', () => {
  stub(0);
  render(<Chart />);
  expect(screen.getByText('900')).toBeTruthy();
});
