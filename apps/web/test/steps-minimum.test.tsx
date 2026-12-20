import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MinimumField } from '@/features/steps/StepsSettingsPage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => vi.useFakeTimers());

const field = () => screen.getByRole('textbox', { name: 'Eintragen ab' });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });

/** Lets the save promise settle. */
const settle = () => act(async () => {});

describe('MinimumField ("Eintragen ab")', () => {
  it('saves only when the field is left, never a value on the way', async () => {
    const save = vi.fn(() => Promise.resolve());
    render(<MinimumField stored={null} save={save} />);
    type('1');
    act(() => void vi.advanceTimersByTime(2000));
    type('15');
    type('150');
    type('1500');
    act(() => void vi.advanceTimersByTime(2000));
    expect(save).not.toHaveBeenCalled();
    fireEvent.blur(field());
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(1500);
  });

  it('saves the last value when the page is left', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { unmount } = render(<MinimumField stored={null} save={save} />);
    type('2500');
    unmount();
    await settle();
    expect(save).toHaveBeenCalledWith(2500);
  });

  it('tries a value again after a failed save', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined);
    render(<MinimumField stored={null} save={save} />);
    type('3000');
    fireEvent.blur(field());
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.blur(field());
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(3000);
  });

  it('follows a value set on another device while the field is untouched', () => {
    const save = vi.fn(() => Promise.resolve());
    const { rerender } = render(<MinimumField stored={null} save={save} />);
    expect(field()).toHaveProperty('value', '1000');
    rerender(<MinimumField stored={4000} save={save} />);
    expect(field()).toHaveProperty('value', '4000');
  });

  it('keeps what the person typed when another device changes the value meanwhile', () => {
    const save = vi.fn(() => Promise.resolve());
    const { rerender } = render(<MinimumField stored={null} save={save} />);
    type('2000');
    rerender(<MinimumField stored={4000} save={save} />);
    expect(field()).toHaveProperty('value', '2000');
  });

  it('follows the record again once its own value was saved', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { rerender } = render(<MinimumField stored={null} save={save} />);
    type('2000');
    fireEvent.blur(field());
    await settle();
    rerender(<MinimumField stored={2000} save={save} />);
    rerender(<MinimumField stored={5000} save={save} />);
    expect(field()).toHaveProperty('value', '5000');
  });

  it('stores the default as null and saves nothing for an invalid value', async () => {
    const save = vi.fn(() => Promise.resolve());
    render(<MinimumField stored={3000} save={save} />);
    type('200000');
    fireEvent.blur(field());
    await settle();
    expect(save).not.toHaveBeenCalled();
    type('1000');
    fireEvent.blur(field());
    await settle();
    expect(save).toHaveBeenCalledWith(null);
  });
});
