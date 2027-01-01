import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDiaryKeys } from '@/features/desktop/diary/useDiaryKeys';

afterEach(cleanup);

it('outside the table only Delete deletes the open entry, once per press', () => {
  const remove = vi.fn(() => true);
  const nothing = () => false;
  function Page() {
    useDiaryKeys({ copy: nothing, paste: nothing, all: nothing, remove });
    return null;
  }
  render(<Page />);
  const press = (key: string, repeat = false) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true }));
  press('Backspace');
  press('Delete', true);
  expect(remove).not.toHaveBeenCalled();
  press('Delete');
  expect(remove).toHaveBeenCalledOnce();
});
