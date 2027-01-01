import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HeadMenu } from '@/components/HeadMenu';

afterEach(cleanup);

it('opens from outside, for a right click elsewhere', () => {
  const items = [{ kind: 'edit' as const, label: 'Notiz', onSelect: () => {} }];
  const view = render(<HeadMenu label="Aktionen" items={items} open={false} onOpenChange={() => {}} />);
  expect(screen.queryByRole('menuitem')).toBeNull();
  view.rerender(<HeadMenu label="Aktionen" items={items} open onOpenChange={() => {}} />);
  expect(screen.getByRole('menuitem', { name: 'Notiz' })).toBeTruthy();
});
