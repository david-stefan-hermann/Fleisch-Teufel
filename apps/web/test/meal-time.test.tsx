import { eatenAtOf } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimeTrigger } from '@/components/DateField';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { MealTime, nightAnswer, nightChoice } from '@/features/diary/MealTimeDialog';

const mocks = vi.hoisted(() => ({
  setDiaryMealTime: vi.fn(async (..._args: unknown[]) => {}),
  undo: vi.fn(),
}));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { undo: mocks.undo, error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
vi.mock('@/hooks/data', () => ({ useSettings: () => ({ dayStartHour: 5 }) }));
vi.mock('@/db/diaryMeals', () => ({ setDiaryMealTime: mocks.setDiaryMealTime }));

beforeEach(() => {
  mocks.setDiaryMealTime.mockReset();
  mocks.setDiaryMealTime.mockImplementation(async () => {});
  mocks.undo.mockClear();
});
afterEach(() => cleanup());

const DATE = '2026-12-10';
function meal(hour: number, minute: number, night = false): DiaryDayMeal {
  return {
    id: 'm1',
    date: DATE,
    name: 'Snack',
    eatenAt: eatenAtOf(DATE, hour, minute, night) + 17_000,
    slot: 3,
    virtual: false,
    timeEdited: false,
    night,
    bolus: null,
    entries: [],
    pending: [],
  };
}

describe('TimeTrigger', () => {
  it('reports a picker opened by a pointer and left unchanged, never one reached by tabbing', () => {
    const onCommit = vi.fn();
    const onUnchanged = vi.fn();
    render(<TimeTrigger label="Zeit" value="00:30" onCommit={onCommit} onUnchanged={onUnchanged} />);
    const input = screen.getByLabelText('Zeit');
    // Tabbing in and out: nothing.
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onUnchanged).not.toHaveBeenCalled();
    // A tap that leaves the time as it was.
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onUnchanged).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    // Escape takes it back: no answer either.
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.blur(input);
    expect(onUnchanged).toHaveBeenCalledTimes(1);
    // Another time is a commit, not "unchanged".
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '01:15' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith('01:15');
    expect(onUnchanged).toHaveBeenCalledTimes(1);
  });
});

describe('nightChoice', () => {
  it('saves nothing for the side the meal already has', () => {
    expect(nightChoice(meal(0, 30), { hour: 0, minute: 30 }, false)).toBeNull();
    expect(nightChoice(meal(0, 30, true), { hour: 0, minute: 30 }, true)).toBeNull();
  });

  it('moves the meal to the other side of midnight at the same time', () => {
    expect(nightChoice(meal(0, 30), { hour: 0, minute: 30 }, true)).toBe(eatenAtOf(DATE, 0, 30, true));
    expect(nightChoice(meal(0, 30, true), { hour: 0, minute: 30 }, false)).toBe(eatenAtOf(DATE, 0, 30));
    expect(nightChoice(meal(0, 30), { hour: 1, minute: 0 }, false)).toBe(eatenAtOf(DATE, 1, 0));
  });
});

describe('MealTime', () => {
  const open = () => {
    const input = screen.getByLabelText('Snack um 00:30, Uhrzeit ändern');
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    fireEvent.blur(input);
  };

  it('asks day or night when a night time is tapped and left unchanged; the same side saves nothing', async () => {
    render(<MealTime meal={meal(0, 30)} label="Snack um 00:30, Uhrzeit ändern" />);
    open();
    fireEvent.click(await screen.findByRole('radio', { name: /^Do\.?,? 10\./ }));
    expect(mocks.setDiaryMealTime).not.toHaveBeenCalled();
    expect(mocks.undo).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('switches the meal to the night after its day', async () => {
    render(<MealTime meal={meal(0, 30)} label="Snack um 00:30, Uhrzeit ändern" />);
    open();
    fireEvent.click(await screen.findByRole('radio', { name: /^Nacht auf Fr/ }));
    await vi.waitFor(() => expect(mocks.setDiaryMealTime).toHaveBeenCalledTimes(1));
    expect(mocks.setDiaryMealTime.mock.calls[0]).toEqual([
      {},
      expect.anything(),
      eatenAtOf(DATE, 0, 30, true),
    ]);
    expect(mocks.undo).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a day time left unchanged', () => {
    render(<MealTime meal={meal(12, 5)} label="Snack um 00:30, Uhrzeit ändern" />);
    open();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('nightAnswer', () => {
  it('is the day for a time after the day start', () => {
    expect(nightAnswer(meal(4, 0, true), { hour: 12, minute: 0 }, 5)).toBe('day');
  });
  it('keeps the side of a meal already before the day start', () => {
    expect(nightAnswer(meal(4, 0, true), { hour: 3, minute: 0 }, 5)).toBe('night');
    expect(nightAnswer(meal(4, 0), { hour: 3, minute: 0 }, 5)).toBe('day');
  });
  it('asks when the time moves into the night range from outside', () => {
    expect(nightAnswer(meal(12, 0), { hour: 3, minute: 0 }, 5)).toBe('ask');
    expect(nightAnswer(meal(5, 0), { hour: 4, minute: 59 }, 5)).toBe('ask');
  });
});

describe('MealTime keeps the chosen time on screen', () => {
  const LABEL = 'Snack, Uhrzeit ändern';
  /** Every text the time showed, one per render of the tree. */
  function renderTracked(m: DiaryDayMeal) {
    const seen: string[] = [];
    const tree = (x: DiaryDayMeal) => (
      <Profiler id="t" onRender={() => seen.push(document.querySelector('label span')?.textContent ?? '')}>
        <MealTime meal={x} label={LABEL} />
      </Profiler>
    );
    const view = render(tree(m));
    return { seen, rerender: (x: DiaryDayMeal) => view.rerender(tree(x)) };
  }
  function pick(value: string) {
    const input = screen.getByLabelText(LABEL);
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }
  function deferredSave() {
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    mocks.setDiaryMealTime.mockImplementationOnce(
      () =>
        new Promise<void>((res, rej) => {
          resolve = res;
          reject = rej;
        }),
    );
    return { resolve: () => resolve(), reject: (e: Error) => reject(e) };
  }
  const text = () => document.querySelector('label span')?.textContent;

  it('never shows the old time between the commit and the saved value', async () => {
    const save = deferredSave();
    const { seen, rerender } = renderTracked(meal(11, 0));
    expect(text()).toBe('11:00');
    pick('10:00');
    const from = seen.length;
    expect(text()).toBe('10:00');
    await act(async () => save.resolve());
    expect(text()).toBe('10:00');
    // The live query delivers the new time later.
    rerender(meal(10, 0));
    expect(text()).toBe('10:00');
    // Every render after the blur (the blur's own render included) showed the new time.
    const after = seen.slice(from - 1);
    expect(after.length).toBeGreaterThan(1);
    expect(after.every((t) => t === '10:00')).toBe(true);
    // "Rückgängig" brings the old time back.
    rerender(meal(11, 0));
    expect(text()).toBe('11:00');
  });

  it('falls back to the old time when the save fails', async () => {
    const save = deferredSave();
    renderTracked(meal(11, 0));
    pick('10:00');
    expect(text()).toBe('10:00');
    await act(async () => save.reject(new Error('quota')));
    expect(text()).toBe('11:00');
  });

  it('falls back when the night question is cancelled', async () => {
    renderTracked(meal(12, 0));
    pick('03:00');
    expect(text()).toBe('03:00');
    fireEvent.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    expect(text()).toBe('12:00');
    expect(mocks.setDiaryMealTime).not.toHaveBeenCalled();
  });

  it('keeps the chosen night time after the answer until the diary shows it', async () => {
    const save = deferredSave();
    const { seen, rerender } = renderTracked(meal(12, 0));
    pick('03:00');
    fireEvent.click(await screen.findByRole('radio', { name: /^Nacht auf Fr/ }));
    const from = seen.length;
    await act(async () => save.resolve());
    rerender(meal(3, 0, true));
    expect(seen.slice(from - 1).every((t) => t === '03:00')).toBe(true);
    expect(mocks.setDiaryMealTime.mock.calls[0]?.[2]).toBe(eatenAtOf(DATE, 3, 0, true));
  });
});

describe('MealTime night rule', () => {
  const LABEL = 'Snack, Uhrzeit ändern';
  function pick(value: string) {
    const input = screen.getByLabelText(LABEL);
    fireEvent.pointerDown(input);
    fireEvent.focus(input);
    if (value) fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }

  it('04:00 at night, then 03:00 stays night without a question', async () => {
    render(<MealTime meal={meal(4, 0, true)} label={LABEL} />);
    pick('03:00');
    expect(screen.queryByRole('dialog')).toBeNull();
    await vi.waitFor(() => expect(mocks.setDiaryMealTime).toHaveBeenCalledTimes(1));
    expect(mocks.setDiaryMealTime.mock.calls[0]?.[2]).toBe(eatenAtOf(DATE, 3, 0, true));
  });

  it('04:00 on the day, then 03:00 stays on the day without a question', async () => {
    render(<MealTime meal={meal(4, 0)} label={LABEL} />);
    pick('03:00');
    expect(screen.queryByRole('dialog')).toBeNull();
    await vi.waitFor(() => expect(mocks.setDiaryMealTime).toHaveBeenCalledTimes(1));
    expect(mocks.setDiaryMealTime.mock.calls[0]?.[2]).toBe(eatenAtOf(DATE, 3, 0));
  });

  it('12:00, then 03:00 asks', async () => {
    render(<MealTime meal={meal(12, 0)} label={LABEL} />);
    pick('03:00');
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(mocks.setDiaryMealTime).not.toHaveBeenCalled();
  });

  it('a tap that closes the picker unchanged on a night time still asks', async () => {
    render(<MealTime meal={meal(4, 0, true)} label={LABEL} />);
    pick('');
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /^Do\.?,? 10\./ }));
    await vi.waitFor(() => expect(mocks.setDiaryMealTime).toHaveBeenCalledTimes(1));
    expect(mocks.setDiaryMealTime.mock.calls[0]?.[2]).toBe(eatenAtOf(DATE, 4, 0));
  });
});
