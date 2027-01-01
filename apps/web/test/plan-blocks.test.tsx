import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DateMenu } from '@/components/desktop/DateMenu';
import { startNearClick } from '@/components/desktop/nearClick';
import { SideNavItem } from '@/components/desktop/SideNav';
import { StepTabs } from '@/components/desktop/StepTabs';
import { IconDiary } from '@/components/icons';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

/** What the training plan adds to building blocks of the desktop variant. */

afterEach(cleanup);

it('marks the days it is given in the calendar', () => {
  render(
    <DateMenu
      kind="day"
      value={{ from: '2026-03-10', to: '2026-03-10' }}
      min="2026-01-01"
      max="2026-03-20"
      today="2026-03-20"
      marked={['2026-03-03']}
      onApply={() => {}}
    />,
  );
  const day = (d: string) => document.querySelector(`[data-date="${d}"]`)!.textContent;
  expect(day('2026-03-03')).toContain('Training');
  expect(day('2026-03-04')).not.toContain('Training');
});

it('opens a window in the middle when it says so, otherwise at the click', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const stop = startNearClick();
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
  window.innerHeight = 700;
  fireEvent.pointerDown(document.body, { clientX: 40, clientY: 50, button: 0, isPrimary: true });
  const at = async (place?: 'center') => {
    const view = render(
      <Dialog open>
        <DialogContent place={place} aria-describedby={undefined}>
          <DialogTitle>Fenster</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    await vi.waitFor(() => expect(screen.getByRole('dialog').style.left).not.toBe(''));
    const { left, top } = screen.getByRole('dialog').style;
    view.unmount();
    return [left, top];
  };
  expect(await at()).toEqual(['52px', '50px']);
  expect(await at('center')).toEqual(['400px', '300px']);
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows one row of steps with their second line, the mark and the pause', () => {
  const change = vi.fn();
  render(
    <StepTabs
      label="Ablauf"
      value="a"
      onChange={change}
      steps={[
        { id: 'a', title: 'A1', meta: '12.03.', sub: 'Beine', mark: 'Heute' },
        { id: 'p', pause: 'Pause' },
        { id: 'b', title: 'B1', meta: 'noch nie', sub: 'Rücken' },
      ]}
    />,
  );
  const [first, second] = screen.getAllByRole('tab');
  expect(screen.getAllByRole('tab')).toHaveLength(2);
  expect(first!.getAttribute('aria-selected')).toBe('true');
  expect(first!.textContent).toBe('A112.03.HeuteBeine');
  expect(screen.getByText('Pause')).toBeTruthy();
  fireEvent.click(second!);
  expect(change).toHaveBeenCalledWith('b');
  fireEvent.keyDown(first!, { key: 'ArrowRight' });
  expect(change).toHaveBeenLastCalledWith('b');
  expect(document.activeElement).toBe(second);
});

it('puts a small text at the end of a navigation entry', async () => {
  const root = createRootRoute({
    component: () => <SideNavItem to="/" title="Plan" icon={IconDiary} narrow={false} active end="12:30" />,
  });
  render(
    <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() }) as never} />,
  );
  const link = await screen.findByRole('link');
  expect(link.querySelector('[data-nav-end]')?.textContent).toBe('12:30');
});
