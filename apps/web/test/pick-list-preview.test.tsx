import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PickList } from '@/components/desktop/PickList';

afterEach(cleanup);
Element.prototype.scrollIntoView ??= () => {};

const items = ['Alpha', 'Beta', 'Gamma'].map((label) => ({ key: label, label, onPick: vi.fn() }));
const list = (props: { initial?: string; onActive?: (key: string) => void }) =>
  render(
    <PickList
      label="Suche"
      placeholder="Suche"
      query=""
      onQuery={() => {}}
      items={items}
      empty=""
      {...props}
    />,
  );
const chosen = () => screen.getByRole('option', { selected: true }).textContent;

describe('PickList', () => {
  it('begins at `initial` and tells what keys and pointer reach', () => {
    const onActive = vi.fn();
    list({ initial: 'Beta', onActive });
    expect(chosen()).toBe('Beta');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    expect(onActive).toHaveBeenLastCalledWith('Gamma');
    fireEvent.pointerMove(screen.getByRole('option', { name: 'Alpha' }));
    expect(onActive).toHaveBeenLastCalledWith('Alpha');
    expect(chosen()).toBe('Alpha');
  });
});
