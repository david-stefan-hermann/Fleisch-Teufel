import { buildDayMeals, eatenAtOf, summarizeDay, targetsForDate, uuidv7 } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BarcodeScanner, TorchButton, type TorchState } from '@/components/BarcodeScanner';
import { CalorieRing } from '@/components/CalorieRing';
import { labelErrorMessage } from '@/components/LabelCaptureSheet';
import { ApiError } from '@/lib/api';
import { notify } from '@/lib/notify';
import { MacroBars } from '@/components/MacroBars';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { MacroSummary } from '@/features/diary/MacroSummary';
import { DayShareImage, type DayShareData } from '@/features/diary/share/DayShareImage';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { MarqueeText } from '@/components/MarqueeText';
import { AddMealLink, EmptyMealCard, MealCard } from '@/features/diary/MealCard';
import { NutrientsDisclosure } from '@/components/NutrientsDisclosure';
import { NutrientEditor } from '@/components/NutrientEditor';
import { initFromFood, resetKcal, setField } from '@/features/foods/customFoodForm';
import { MealPhoto, PHOTO_DECODE_ATTEMPTS, useObjectUrl, usePhotoBlobFrom } from '@/components/MealPhoto';
import { NameDialog } from '@/components/NameDialog';
import { HintCount, HintField } from '@/components/HintField';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import { SaveTrainingDialog } from '@/features/exercise/SaveTrainingDialog';
import { ClipboardMenu } from '@/features/diary/ClipboardMenu';
import { TrainingCardMenu } from '@/features/diary/TrainingCardMenu';
import { logTrainings } from '@/db/entries';
import { CLIPBOARD_TTL_MS, readClipboard, trainingParts } from '@/db/clipboard';
import { useClipboard } from '@/hooks/data';
import { NumberField } from '@/components/NumberField';
import { TotalAmount } from '@/components/TotalAmount';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { TeufelIcon } from '@/components/TeufelIcon';
import { TapeMeasure } from '@/components/TapeMeasure';
import { Wheel } from '@/components/Wheel';
import { DurationField } from '@/components/DurationField';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { ViewportVars } from '@/hooks/useVisualViewport';
import { fmtGrams, fmtPercent, NO_VALUE } from '@/lib/format';
import { MealItemCard } from '@/features/meals/IngredientCard';
import type { ExerciseEntry, FoodEntry, MealItem } from '@ft/shared';

// MealPhoto reads the database from the session; components here only need a throwaway one.
vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useFeatures: () => ({ bolus: false }) }));
// The row of a waiting analysis follows the running session; the cards only place it.
vi.mock('@/features/diary/PendingAnalysisRow', () => ({ PendingAnalysisRow: () => null }));
let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Harness({ initial }: { initial: number | null }) {
  const [v, setV] = useState<number | null>(initial);
  return (
    <>
      <NumberField label="Menge" value={v} onValueChange={setV} />
      <button onClick={() => setV((v ?? 0) + 1)}>plus</button>
      <output data-testid="value">{String(v)}</output>
    </>
  );
}

describe('NumberField', () => {
  it('accepts decimal commas and reports numbers', () => {
    render(<Harness initial={null} />);
    fireEvent.change(screen.getByLabelText('Menge'), { target: { value: '1,5' } });
    expect(screen.getByTestId('value').textContent).toBe('1.5');
    fireEvent.change(screen.getByLabelText('Menge'), { target: { value: '' } });
    expect(screen.getByTestId('value').textContent).toBe('null');
  });

  it('follows external value changes without clobbering typing', () => {
    render(<Harness initial={2} />);
    const input = screen.getByLabelText('Menge') as HTMLInputElement;
    expect(input.value).toBe('2');
    fireEvent.click(screen.getByText('plus'));
    expect(input.value).toBe('3');
    fireEvent.change(input, { target: { value: '3,' } });
    expect(input.value).toBe('3,');
  });
});

describe('NameDialog', () => {
  function Host({ onConfirm }: { onConfirm: (name: string) => Promise<void> | void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>öffnen</button>
        <output data-testid="open">{String(open)}</output>
        <NameDialog
          open={open}
          onOpenChange={setOpen}
          title="Als Meal speichern"
          description="3 Einträge werden als wiederverwendbares Meal gespeichert."
          confirmLabel="Meal speichern"
          defaultName="Mittagessen 8.10.2026"
          onConfirm={onConfirm}
        />
      </>
    );
  }

  it('prefills the name, refuses an empty one and confirms the trimmed name with Enter', async () => {
    const onConfirm = vi.fn();
    render(<Host onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText('öffnen'));
    const dialog = await screen.findByRole('dialog', { name: 'Als Meal speichern' });
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    expect(input.value).toBe('Mittagessen 8.10.2026');
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Meal speichern' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '  Bowl ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('false'));
    expect(onConfirm).toHaveBeenCalledWith('Bowl');
    expect(dialog.isConnected).toBe(false);
  });

  it('starts again from the default name after cancelling, and stays open when saving fails', async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error('boom'));
    render(<Host onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText('öffnen'));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Anders' } });
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('false'));
    fireEvent.click(screen.getByText('öffnen'));
    expect(((await screen.findByLabelText('Name')) as HTMLInputElement).value).toBe('Mittagessen 8.10.2026');
    fireEvent.click(screen.getByRole('button', { name: 'Meal speichern' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Meal speichern' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    expect(screen.getByTestId('open').textContent).toBe('true');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Mittagessen 8.10.2026');
  });
});

describe('ViewportVars', () => {
  it('mirrors the visual viewport as CSS variables and cleans up', () => {
    const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal('visualViewport', vv);
    const style = document.documentElement.style;
    const { unmount } = render(<ViewportVars />);
    expect(style.getPropertyValue('--vvh')).toBe('844px');
    expect(style.getPropertyValue('--vvt')).toBe('0px');
    // Keyboard open on iOS: the visual viewport shrinks and scrolls down.
    vv.height = 480;
    vv.offsetTop = 120;
    act(() => void vv.dispatchEvent(new Event('resize')));
    expect(style.getPropertyValue('--vvh')).toBe('480px');
    expect(style.getPropertyValue('--vvt')).toBe('120px');
    unmount();
    expect(style.getPropertyValue('--vvh')).toBe('');
  });
});

describe('NumberField with fixed decimals', () => {
  function Fixed({ initial }: { initial: number }) {
    const [v, setV] = useState<number | null>(initial);
    return (
      <>
        <NumberField label="Genauer Wert" value={v} onValueChange={setV} decimals={2} />
        <button onClick={() => setV(84.55)}>tape</button>
      </>
    );
  }

  it('shows two decimals, keeps typing free and formats again on blur', () => {
    render(<Fixed initial={80} />);
    const input = screen.getByLabelText('Genauer Wert') as HTMLInputElement;
    expect(input.value).toBe('80,00');
    fireEvent.change(input, { target: { value: '84,3' } });
    expect(input.value).toBe('84,3');
    fireEvent.blur(input);
    expect(input.value).toBe('84,30');
    fireEvent.click(screen.getByText('tape'));
    expect(input.value).toBe('84,55');
  });
});

describe('MarqueeText', () => {
  /** jsdom has no layout: the box is 100 px wide, the text as wide as given. */
  function layout(textWidth: number) {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: ResizeObserverCallback) {}
        observe() {
          this.cb([], this as unknown as ResizeObserver);
        }
        disconnect() {}
        unobserve() {}
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { width: this.classList.contains('marquee') ? 100 : textWidth } as DOMRect;
    });
  }
  const reduceMotion = (matches: boolean) =>
    vi.stubGlobal('matchMedia', () => ({
      matches,
      addEventListener() {},
      removeEventListener() {},
    }));
  const box = (c: HTMLElement) => c.querySelector<HTMLElement>('.marquee')!;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a name that fits stands still, once', () => {
    layout(80);
    const { container } = render(<MarqueeText text="Snacks" />);
    expect(box(container).hasAttribute('data-running')).toBe(false);
    expect(screen.getAllByText('Snacks')).toHaveLength(1);
  });

  it('a name that does not fit runs with a copy that is not read out', () => {
    layout(240);
    const { container } = render(<MarqueeText text="Kuchen bei Oma" />);
    expect(box(container).hasAttribute('data-running')).toBe(true);
    const [first, copy] = screen.getAllByText('Kuchen bei Oma');
    expect(first!.getAttribute('aria-hidden')).toBeNull();
    expect(copy!.getAttribute('aria-hidden')).toBe('true');
    expect(box(container).style.getPropertyValue('--marquee-distance')).toBe('272px');
    expect(box(container).style.getPropertyValue('--marquee-duration')).toBe('12.5s');
  });

  it('runs two rounds and then stands cut off; a tap runs it once more and still reaches the control', () => {
    layout(240);
    const onOuter = vi.fn();
    const { container } = render(
      <button type="button" onClick={onOuter}>
        <MarqueeText text="Kuchen bei Oma" />
      </button>,
    );
    const track = () => container.querySelector<HTMLElement>('.marquee-track')!;
    expect(box(container).hasAttribute('data-running')).toBe(true);
    expect(box(container).hasAttribute('data-again')).toBe(false);

    // A tap while it runs changes nothing but still reaches the button.
    fireEvent.click(screen.getByText('Kuchen bei Oma', { selector: ':not([aria-hidden])' }));
    expect(onOuter).toHaveBeenCalledTimes(1);
    expect(box(container).hasAttribute('data-again')).toBe(false);

    // The end of both rounds (the CSS runs two iterations): cut off, no copy.
    fireEvent.animationEnd(track());
    expect(box(container).hasAttribute('data-running')).toBe(false);
    expect(screen.getAllByText('Kuchen bei Oma')).toHaveLength(1);

    // A tap runs one more round, and the button gets its click too.
    fireEvent.click(screen.getByText('Kuchen bei Oma'));
    expect(onOuter).toHaveBeenCalledTimes(2);
    expect(box(container).hasAttribute('data-running')).toBe(true);
    expect(box(container).hasAttribute('data-again')).toBe(true);
    fireEvent.animationEnd(track());
    expect(box(container).hasAttribute('data-running')).toBe(false);
  });

  it('an animation ending inside the text does not stop it; a new name runs its two rounds', () => {
    layout(240);
    const { container, rerender } = render(<MarqueeText text="Kuchen bei Oma" />);
    fireEvent.animationEnd(screen.getAllByText('Kuchen bei Oma')[0]!);
    expect(box(container).hasAttribute('data-running')).toBe(true);
    fireEvent.animationEnd(container.querySelector('.marquee-track')!);
    expect(box(container).hasAttribute('data-running')).toBe(false);
    rerender(<MarqueeText text="Zweites Frühstück im Garten" />);
    expect(box(container).hasAttribute('data-running')).toBe(true);
    expect(box(container).hasAttribute('data-again')).toBe(false);
  });

  it('with reduced motion a long name is cut off: no run, no copy', () => {
    layout(240);
    reduceMotion(true);
    const { container } = render(<MarqueeText text="Kuchen bei Oma" />);
    expect(box(container).hasAttribute('data-running')).toBe(false);
    expect(screen.getAllByText('Kuchen bei Oma')).toHaveLength(1);
  });
});

describe('TapeMeasure', () => {
  // jsdom has no layout: the tape is 340 px wide, ±1 kg visible → 170 px per kg.
  function stubWidth(width: number) {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: ResizeObserverCallback) {}
        observe(el: Element) {
          this.cb([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
          void el;
        }
        disconnect() {}
        unobserve() {}
      },
    );
  }
  function Tape({ initial = 84.5, step, range = 1 }: { initial?: number; step?: number; range?: number }) {
    const [v, setV] = useState(initial);
    return (
      <TapeMeasure value={v} onChange={setV} step={step} visibleRange={range} label="Gewicht in Kilogramm" />
    );
  }
  const slider = () => screen.getByRole('slider', { name: 'Gewicht in Kilogramm' });

  it('is an accessible slider with keyboard steps of 0,05 and 1 kg', () => {
    stubWidth(340);
    render(<Tape />);
    expect(slider().getAttribute('aria-valuenow')).toBe('84.5');
    expect(slider().getAttribute('aria-valuetext')).toBe('84,50 kg');
    expect(slider().getAttribute('aria-valuemin')).toBe('20');
    expect(slider().getAttribute('aria-valuemax')).toBe('400');
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('84.55');
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(slider().getAttribute('aria-valuenow')).toBe('84.45');
    fireEvent.keyDown(slider(), { key: 'PageUp' });
    expect(slider().getAttribute('aria-valuenow')).toBe('85.45');
    fireEvent.keyDown(slider(), { key: 'PageDown' });
    fireEvent.keyDown(slider(), { key: 'PageDown' });
    expect(slider().getAttribute('aria-valuenow')).toBe('83.45');
    fireEvent.keyDown(slider(), { key: 'End' });
    expect(slider().getAttribute('aria-valuenow')).toBe('400');
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('400');
    fireEvent.keyDown(slider(), { key: 'Home' });
    expect(slider().getAttribute('aria-valuenow')).toBe('20');
  });

  it('follows a drag (one kg per 170 px) on the 0,05 raster', () => {
    stubWidth(340);
    render(<Tape />);
    const el = slider();
    el.setPointerCapture = () => undefined;
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 300 });
    // Dragging left by 170 px brings one more kilogram under the pointer.
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 130 });
    expect(el.getAttribute('aria-valuenow')).toBe('85.5');
    // In between it stays on the raster (never 85,53 in the display) ...
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 125 });
    expect(el.getAttribute('aria-valuenow')).toBe('85.55');
    expect(el.getAttribute('aria-valuetext')).toBe('85,55 kg');
    // ... and so after the release.
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 125 });
    expect(el.getAttribute('aria-valuenow')).toBe('85.55');
    // Dragging right lowers the value and stops at the minimum.
    fireEvent.pointerDown(el, { pointerId: 2, button: 0, clientX: 0 });
    fireEvent.pointerMove(el, { pointerId: 2, clientX: 100_000 });
    fireEvent.pointerUp(el, { pointerId: 2 });
    expect(el.getAttribute('aria-valuenow')).toBe('20');
  });

  it('adds up small trackpad deltas', () => {
    stubWidth(340);
    render(<Tape />);
    // 3 px are less than half a mark (8,5 px per 0,05 kg) ...
    fireEvent.wheel(slider(), { deltaX: 3 });
    expect(slider().getAttribute('aria-valuenow')).toBe('84.5');
    // ... but two of them together reach the next mark.
    fireEvent.wheel(slider(), { deltaX: 3 });
    expect(slider().getAttribute('aria-valuenow')).toBe('84.55');
    // Vertical scrolling is left to the page.
    fireEvent.wheel(slider(), { deltaY: 200 });
    expect(slider().getAttribute('aria-valuenow')).toBe('84.55');
  });

  it('renders only the visible window: marks every 0,05, longer every 0,5, labels per kg', () => {
    stubWidth(340);
    render(<Tape initial={84.37} />);
    const marks = [...document.querySelectorAll('[data-mark]')];
    // ±1,2 kg around the nearest mark (84,35): 49 marks, labels 84 and 85 (83,15 to 85,55).
    expect(marks).toHaveLength(49);
    expect(marks.filter((m) => m.getAttribute('data-mark') === 'unit').map((m) => m.textContent)).toEqual([
      '84',
      '85',
    ]);
    expect(marks.filter((m) => m.getAttribute('data-mark') === 'half')).toHaveLength(3);
    // An off-raster value stays as it is; the tape shows the nearest mark under the pointer.
    expect(slider().getAttribute('aria-valuenow')).toBe('84.37');
    const centre = marks.find((m) => (m as HTMLElement).style.left === 'calc(50% + 0px)');
    expect(centre).toBeTruthy();
  });

  it('0,01 raster over ±0,5 kg: steps of 0,01, marks every 0,05, labels at the half kilograms', () => {
    stubWidth(340);
    render(<Tape initial={80} step={0.01} range={0.5} />);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('80.01');
    expect(slider().getAttribute('aria-valuetext')).toBe('80,01 kg');
    // 340 px for 1 kg: 0,01 kg would be 3,4 px apart, so the marks sit at 0,05 (17 px).
    const marks = [...document.querySelectorAll('[data-mark]')];
    // ±0,7 kg around 80,01: 79,30 to 80,75 on the 0,05 raster.
    expect(marks).toHaveLength(30);
    expect(marks.filter((m) => m.getAttribute('data-mark') === 'unit').map((m) => m.textContent)).toEqual([
      '80',
    ]);
    expect(marks.filter((m) => m.getAttribute('data-mark') === 'half').map((m) => m.textContent)).toEqual([
      '79,5',
      '80,5',
    ]);
    // The marks sit where their value is, 3,4 px left of the pointer for the 80,00 mark.
    const unit = marks.find((m) => m.getAttribute('data-mark') === 'unit') as HTMLElement;
    expect(unit.style.left).toBe('calc(50% - 3.4px)');
    // Dragging by 11 px is 0,03 kg on this raster.
    const el = slider();
    el.setPointerCapture = () => undefined;
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 200 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 189 });
    expect(el.getAttribute('aria-valuenow')).toBe('80.04');
  });

  it('0,1 raster shows one decimal', () => {
    stubWidth(340);
    render(<Tape initial={80} step={0.1} range={2} />);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(slider().getAttribute('aria-valuenow')).toBe('80.1');
    expect(slider().getAttribute('aria-valuetext')).toBe('80,1 kg');
    // No half-kilogram labels when more than 1,5 kg is visible.
    expect([...document.querySelectorAll('[data-mark="half"]')].every((m) => m.textContent === '')).toBe(
      true,
    );
  });
});

describe('CalorieRing', () => {
  it('shows remaining and over-budget states', () => {
    const { rerender } = render(<CalorieRing eaten={1500} budget={2000} />);
    expect(screen.getByText('500')).toBeTruthy();
    expect(screen.getByText('kcal übrig')).toBeTruthy();
    rerender(<CalorieRing eaten={2300} budget={2000} />);
    expect(screen.getByText('kcal zu viel')).toBeTruthy();
  });
});

describe('MacroBars', () => {
  const width = (el: Element | null) => Number.parseFloat((el as HTMLElement).style.width);

  it('exposes values as accessible meters', () => {
    render(<MacroBars macros={[{ key: 'protein', label: 'Protein', value: 80, target: 150 }]} />);
    const meter = screen.getByRole('meter', { name: 'Protein' });
    expect(meter.getAttribute('aria-valuenow')).toBe('80');
    expect(width(meter.querySelector('[data-part=fill]'))).toBeCloseTo(53.3, 1);
    expect(meter.querySelector('[data-part=excess]')).toBeNull();
  });

  it('lays the excess over a full bar in red', () => {
    render(<MacroBars macros={[{ key: 'fat', label: 'Fett', value: 76, target: 55 }]} />);
    const meter = screen.getByRole('meter', { name: 'Fett' });
    expect(width(meter.querySelector('[data-part=fill]'))).toBe(100);
    const excess = meter.querySelector('[data-part=excess]')!;
    expect(excess.className).toContain('bg-over');
    expect(width(excess)).toBeCloseTo(38.2, 1);
    expect(screen.getByText('76').className).toContain('text-over');
  });

  it('caps the excess at the full width and ignores rounding noise', () => {
    render(
      <MacroBars
        macros={[
          { key: 'carbs', label: 'Kohlenhydrate', value: 400, target: 100 },
          { key: 'protein', label: 'Protein', value: 55.3, target: 55 },
        ]}
      />,
    );
    const carbs = screen.getByRole('meter', { name: 'Kohlenhydrate' });
    expect(width(carbs.querySelector('[data-part=excess]'))).toBe(100);
    // "55 / 55 g" is on target, not over.
    expect(screen.getByRole('meter', { name: 'Protein' }).querySelector('[data-part=excess]')).toBeNull();
  });

  it('fills a darker second step once the red bar is full', () => {
    render(
      <MacroBars
        macros={[
          { key: 'protein', label: 'Protein', value: 66, target: 55 },
          { key: 'carbs', label: 'Kohlenhydrate', value: 137.5, target: 55 },
          { key: 'fat', label: 'Fett', value: 165, target: 55 },
        ]}
      />,
    );
    const part = (name: string, p: string) =>
      screen.getByRole('meter', { name }).querySelector(`[data-part=${p}]`);
    // 120 % (protein: green, see below).
    expect(width(part('Protein', 'excess'))).toBeCloseTo(20, 5);
    expect(part('Protein', 'excess2')).toBeNull();
    // 250 %: red full, dark red half.
    expect(width(part('Kohlenhydrate', 'excess'))).toBe(100);
    expect(width(part('Kohlenhydrate', 'excess2'))).toBeCloseTo(50, 5);
    expect(part('Kohlenhydrate', 'excess2')!.className).toContain('bg-over-2');
    // 300 %: both full.
    expect(width(part('Fett', 'excess2'))).toBe(100);
    // The text stays in the normal red.
    expect(screen.getByText('165').className).toContain('text-over');
    expect(screen.getByText('165').className).not.toContain('over-2');
  });

  it('shows protein above the target in green, bar and grams; fat stays red', () => {
    render(
      <MacroBars
        macros={[
          { key: 'protein', label: 'Protein', value: 182, target: 140 },
          { key: 'fat', label: 'Fett', value: 96, target: 80 },
        ]}
      />,
    );
    const excess = (name: string) => screen.getByRole('meter', { name }).querySelector('[data-part=excess]')!;
    expect(excess('Protein').className).toContain('bg-over-good');
    expect(excess('Protein').getAttribute('data-tone')).toBe('good');
    expect(width(excess('Protein'))).toBeCloseTo(30, 5);
    expect(screen.getByText('182').className).toContain('text-over-good');
    expect(excess('Fett').className).toContain('bg-over');
    expect(excess('Fett').className).not.toContain('over-good');
    expect(screen.getByText('96').className).toContain('text-over');
    expect(screen.getByText('96').className).not.toContain('over-good');
  });

  it('keeps protein green above twice the target, without a second step', () => {
    render(<MacroBars macros={[{ key: 'protein', label: 'Protein', value: 300, target: 140 }]} />);
    const meter = screen.getByRole('meter', { name: 'Protein' });
    expect(width(meter.querySelector('[data-part=excess]'))).toBe(100);
    expect(meter.querySelector('[data-part=excess2]')).toBeNull();
  });

  it('caps the second step at the full width (400 %)', () => {
    render(<MacroBars macros={[{ key: 'fat', label: 'Fett', value: 220, target: 55 }]} />);
    const meter = screen.getByRole('meter', { name: 'Fett' });
    expect(width(meter.querySelector('[data-part=excess]'))).toBe(100);
    expect(width(meter.querySelector('[data-part=excess2]'))).toBe(100);
  });
});

describe('NutrientBreakdown', () => {
  const targets = {
    kcal: 1700,
    proteinG: 130,
    carbsG: 170,
    fatG: 55,
    micros: targetsForDate([], '2026-10-07').micros,
  };
  const meters = () =>
    ['Protein', 'Kohlenhydrate', 'Fett'].map((name) => screen.getByRole('meter', { name }));
  const macroLine = (key: string) => document.querySelector(`[data-macro=${key}] > div`)!.textContent!;
  const norm = (t: string) => t.replace(/\u00a0/g, ' ');

  it('splits the energy into whole percents that sum to 100', () => {
    render(<NutrientBreakdown nutrients={{ ENERCC: 200, PROT625: 10, CHO: 20, FAT: 5 }} targets={targets} />);
    const now = meters().map((m) => Number(m.getAttribute('aria-valuenow')));
    expect(now).toEqual([24, 49, 27]);
    expect(now.reduce((a, b) => a + b, 0)).toBe(100);
    expect(meters()[0]!.getAttribute('aria-valuetext')).toBe('24\u00a0% der Energie, 40 kcal');
    expect(screen.getByRole('img', { name: /^Energieverteilung: Protein 24/ })).toBeTruthy();
    expect(norm(macroLine('protein'))).toBe('Protein10 g · 24 % · 40 kcal');
  });

  it('gives a single macro the whole bar', () => {
    render(<NutrientBreakdown nutrients={{ ENERCC: 100, CHO: 25 }} targets={targets} />);
    expect(meters().map((m) => m.getAttribute('aria-valuenow'))).toEqual(['0', '100', '0']);
    const bar = screen.getByRole('img', { name: /Energieverteilung/ });
    expect((bar.querySelector('[data-part=fill]') as HTMLElement).style.width).toBe('100%');
    expect(
      [...bar.querySelector('[data-part=fill]')!.children].map((c) => (c as HTMLElement).style.width),
    ).toEqual(['0%', '100%', '0%']);
  });

  it('shows zeros and placeholders for an empty map, never NaN', async () => {
    render(<NutrientBreakdown nutrients={{}} targets={targets} />);
    expect(document.body.textContent).not.toContain('NaN');
    expect(
      screen
        .getByRole('img', { name: 'Energieverteilung: keine Makronährstoffe' })
        .querySelector('[data-part=fill]')!.children,
    ).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Weitere Nährstoffe' }));
    const fiber = await screen.findByRole('meter', { name: 'Ballaststoffe' });
    expect(fiber.getAttribute('aria-valuetext')).toBe('keine Angabe');
    expect(fiber.parentElement!.textContent).toContain(NO_VALUE);
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('switches to the share of the daily target on a tap on the kcal number, and back', () => {
    render(
      <NutrientBreakdown
        title="Summe"
        nutrients={{ ENERCC: 620, PROT625: 35, CHO: 60, FAT: 25 }}
        targets={targets}
      />,
    );
    const kcal = screen.getByRole('button', { name: /Anteil am Tagesziel/ });
    expect(kcal.getAttribute('aria-pressed')).toBe('false');
    expect(kcal.textContent).not.toContain('/');
    expect(norm(macroLine('protein'))).toBe('Protein35 g · 23 % · 140 kcal');
    fireEvent.click(kcal);
    expect(kcal.getAttribute('aria-pressed')).toBe('true');
    expect(norm(kcal.textContent!)).toBe('620 / 1.700 kcal');
    expect(screen.getByText('Anteil am Tagesziel')).toBeTruthy();
    expect(norm(macroLine('protein'))).toBe('Protein35 g / 130 g · 27 %');
    // Bars now measure against the daily target.
    const protein = screen.getByRole('meter', { name: 'Protein' });
    expect(protein.getAttribute('aria-valuemax')).toBe('130');
    expect(protein.getAttribute('aria-valuenow')).toBe('35');
    // The energy split bar fills only the share of the daily target (620 of 1.700 kcal), split as before.
    const split = screen.getByRole('img', { name: /^Energieverteilung, 36\s% des Tagesziels: Protein 23/ });
    const fill = split.querySelector('[data-part=fill]') as HTMLElement;
    expect(parseFloat(fill.style.width)).toBeCloseTo((620 / 1700) * 100, 5);
    const widths = [...fill.children].map((c) => parseFloat((c as HTMLElement).style.width));
    expect(widths[0]).toBeCloseTo((140 / 605) * 100, 5);
    expect(widths[1]).toBeCloseTo((240 / 605) * 100, 5);
    expect(widths[2]).toBeCloseTo((225 / 605) * 100, 5);
    fireEvent.click(kcal);
    expect(kcal.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('Anteil am Tagesziel')).toBeNull();
    const full = screen.getByRole('img', { name: /^Energieverteilung: Protein 23/ });
    expect((full.querySelector('[data-part=fill]') as HTMLElement).style.width).toBe('100%');
  });

  it('day mode above the daily target: full bar, the label names the real share', () => {
    render(
      <NutrientBreakdown nutrients={{ ENERCC: 2000, PROT625: 100, CHO: 200, FAT: 80 }} targets={targets} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Anteil am Tagesziel/ }));
    const split = screen.getByRole('img', { name: /^Energieverteilung, 118\s% des Tagesziels/ });
    expect((split.querySelector('[data-part=fill]') as HTMLElement).style.width).toBe('100%');
  });

  it('day variant never scales the split bar', () => {
    render(
      <NutrientBreakdown
        variant="day"
        nutrients={{ ENERCC: 620, PROT625: 35, CHO: 60, FAT: 25 }}
        targets={targets}
      />,
    );
    const split = screen.getByRole('img', { name: /^Energieverteilung: Protein/ });
    expect((split.querySelector('[data-part=fill]') as HTMLElement).style.width).toBe('100%');
  });

  it('day variant: no switch, target in the head, bars against the target with excess', () => {
    render(
      <NutrientBreakdown
        variant="day"
        nutrients={{ ENERCC: 1640, PROT625: 110, CHO: 168, FAT: 76 }}
        targets={targets}
      />,
    );
    expect(screen.queryByRole('button', { name: /Anteil am Tagesziel/ })).toBeNull();
    expect(norm(document.body.textContent!)).toContain('1.640 / 1.700 kcal');
    expect(norm(macroLine('fat'))).toBe('Fett76 g / 55 g · 38 % · 684 kcal');
    const fat = screen.getByRole('meter', { name: 'Fett' });
    expect(fat.querySelector('[data-part=excess]')).not.toBeNull();
    expect(screen.getByText('76 g').className).toContain('text-over');
  });

  it('day variant: protein above the target is green, the rest stays red', () => {
    render(
      <NutrientBreakdown
        variant="day"
        nutrients={{ ENERCC: 1900, PROT625: targets.proteinG + 40, CHO: 100, FAT: 76 }}
        targets={targets}
      />,
    );
    const protein = screen.getByRole('meter', { name: 'Protein' }).querySelector('[data-part=excess]')!;
    expect(protein.className).toContain('bg-over-good');
    const proteinGrams = screen.getByText(`${targets.proteinG + 40} g`);
    expect(proteinGrams.className).toContain('text-over-good');
    expect(screen.getByText('76 g').className).not.toContain('over-good');
  });

  it('shows micros with their daily target only after opening "Weitere Nährstoffe"', async () => {
    render(<NutrientBreakdown nutrients={{ ENERCC: 620, FIBT: 6.2, NACL: 1.8 }} targets={targets} />);
    expect(screen.queryByText('Ballaststoffe')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Weitere Nährstoffe' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const fiber = await screen.findByRole('meter', { name: 'Ballaststoffe' });
    expect(norm(fiber.parentElement!.firstElementChild!.textContent!)).toBe(
      'Ballaststoffe6,2 g von mind. 30 g',
    );
    expect(norm(screen.getByRole('meter', { name: 'Salz' }).parentElement!.textContent!)).toContain(
      '1,8 g von max. 6 g',
    );
    // Only a few catalog codes: no "Alle N Nährstoffe".
    expect(screen.queryByRole('button', { name: /^Alle \d+ Nährstoffe$/ })).toBeNull();
  });

  it('stacks micros above their maximum like the macros, minimums keep their own bar', async () => {
    render(
      <NutrientBreakdown
        nutrients={{ ENERCC: 1700, SUGAR: targets.micros.SUGAR.grams * 2.5, NACL: 6.3, FASAT: 10, FIBT: 34 }}
        targets={targets}
        defaultMicrosOpen
      />,
    );
    const sugar = await screen.findByRole('meter', { name: 'Zucker' });
    // 2,5 × the maximum: red full, dark red 50 %.
    const max = targets.micros.SUGAR.grams;
    expect(sugar.querySelector('[data-part=fill]')!.className).toContain('bg-foreground/40');
    expect(Number.parseFloat((sugar.querySelector('[data-part=excess]') as HTMLElement).style.width)).toBe(
      100,
    );
    expect(
      Number.parseFloat((sugar.querySelector('[data-part=excess2]') as HTMLElement).style.width),
    ).toBeCloseTo(50, 5);
    expect(sugar.getAttribute('aria-valuetext')).toBe(`${fmtGrams(max * 2.5)} von max. ${fmtGrams(max)}`);
    // Decimals count: 6,3 g of max. 6 g is over although both round to 6.
    const salt = screen.getByRole('meter', { name: 'Salz' });
    expect(salt.querySelector('[data-part=excess]')).not.toBeNull();
    expect(salt.querySelector('[data-part=excess2]')).toBeNull();
    // Below the maximum: grey only.
    const sat = screen.getByRole('meter', { name: 'Gesättigte Fettsäuren' });
    expect(sat.querySelector('[data-part=excess]')).toBeNull();
    // Fibre (minimum) reached: green, never an excess layer.
    const fiber = screen.getByRole('meter', { name: 'Ballaststoffe' });
    expect(fiber.querySelector('[data-part=excess]')).toBeNull();
    expect(fiber.firstElementChild!.className).toContain('bg-good');
  });

  it('lists all catalog nutrients of the shown amount when there are more than the main ones', async () => {
    const full = Object.fromEntries(
      ['ENERCC', 'ENERCJ', 'PROT625', 'FAT', 'CHO', 'FIBT', 'SUGAR', 'FASAT', 'NACL', 'VITC', 'CA'].map(
        (c, i) => [c, i + 1],
      ),
    );
    render(<NutrientBreakdown nutrients={full} targets={targets} defaultMicrosOpen />);
    const all = await screen.findByRole('button', { name: 'Alle 11 Nährstoffe' });
    fireEvent.click(all);
    expect(await screen.findByText('Vitamin C')).toBeTruthy();
  });

  it('can be controlled and shows target sources', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <NutrientBreakdown nutrients={{}} targets={targets} microsOpen={false} onMicrosOpenChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Weitere Nährstoffe' }));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('meter', { name: 'Ballaststoffe' })).toBeNull();
    rerender(
      <NutrientBreakdown
        nutrients={{}}
        targets={targets}
        microsOpen
        onMicrosOpenChange={onChange}
        showMicroSources
      />,
    );
    expect(screen.getByRole('meter', { name: 'Ballaststoffe' })).toBeTruthy();
    expect(screen.getByText('DGE-Referenzwert: mind. 30 g/Tag')).toBeTruthy();
  });
});

describe('NutrientsDisclosure', () => {
  const targets = {
    kcal: 1700,
    proteinG: 130,
    carbsG: 170,
    fatG: 55,
    micros: targetsForDate([], '2026-10-07').micros,
  };

  it('starts closed and shows the overview of the amount on a tap', async () => {
    render(
      <NutrientsDisclosure
        title="100 g"
        nutrients={{ ENERCC: 250, PROT625: 20, CHO: 0, FAT: 18.5 }}
        targets={targets}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Nährwerte' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('meter', { name: 'Protein' })).toBeNull();
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('meter', { name: 'Protein' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^250 kcal, Anteil am Tagesziel/ })).toBeTruthy();
    expect(screen.getByText('100 g')).toBeTruthy();
  });

  it('follows new values while open (slider, gram field)', async () => {
    const { rerender } = render(
      <NutrientsDisclosure title="50 g" nutrients={{ ENERCC: 100, CHO: 25 }} targets={targets} open />,
    );
    expect(await screen.findByRole('button', { name: /^100 kcal/ })).toBeTruthy();
    rerender(
      <NutrientsDisclosure title="100 g" nutrients={{ ENERCC: 200, CHO: 50 }} targets={targets} open />,
    );
    expect(screen.getByRole('button', { name: /^200 kcal/ })).toBeTruthy();
    expect(screen.getByText('100 g')).toBeTruthy();
  });
});

describe('NutrientEditor', () => {
  const micros = targetsForDate([], '2026-10-07').micros;
  function Editor({ open = false }: { open?: boolean }) {
    const [state, setState] = useState(() => initFromFood(null));
    return (
      <NutrientEditor
        state={state}
        onChange={(code, v) => setState((s) => setField(s, code, v))}
        onResetKcal={() => setState(resetKcal)}
        targets={{ micros }}
        defaultMicrosOpen={open}
      />
    );
  }
  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
  const macroLine = (key: string) =>
    document.querySelector(`[data-macro=${key}] > div`)!.textContent!.replace(/\u00a0/g, ' ');

  it('computes kcal, split and percents live from the macros', () => {
    render(<Editor open />);
    expect(screen.getByText('aus den Makros berechnet')).toBeTruthy();
    type('nf-protein', '4');
    type('nf-carbs', '38');
    type('nf-fat', '13');
    type('nf-fiber', '1,8');
    expect(input('nf-kcal').value).toBe('289');
    expect(macroLine('protein')).toContain('· 6 % · 16 kcal');
    expect(macroLine('fat')).toContain('· 41 % · 117 kcal');
    const bar = screen.getByRole('img', { name: /^Energieverteilung: Protein 6/ });
    expect(bar.querySelector('[data-part=fill]')!.children).toHaveLength(3);
  });

  it('typed kcal win; kJ follow the kcal, "aus Makros berechnen" resets', async () => {
    render(<Editor open />);
    type('nf-protein', '10');
    type('nf-kcal', '175');
    expect(screen.getByText(/eigene Eingabe/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Alle 10 Nährstoffe' }));
    expect(((await screen.findByLabelText('Energie (Kilojoule)')) as HTMLInputElement).value).toBe('732');
    expect(screen.getByText('wird aus kcal berechnet')).toBeTruthy();
    type('nf-kj-all', '1000');
    expect(input('nf-kcal').value).toBe('239');
    expect(screen.getByText(/aus deinen kJ/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'aus Makros berechnen' }));
    expect(input('nf-kcal').value).toBe('40');
    expect(input('nf-kj-all').value).toBe('167');
  });

  it('couples salt and sodium and shows the error in place of the source line', async () => {
    render(
      <NutrientEditor
        state={setField(initFromFood(null), 'salt', 0.2)}
        onChange={() => {}}
        onResetKcal={() => {}}
        targets={{ micros }}
        error="Kalorien oder Makros angeben"
        defaultMicrosOpen
      />,
    );
    expect(screen.getByText('Kalorien oder Makros angeben')).toBeTruthy();
    expect(screen.queryByText('aus den Makros berechnet')).toBeNull();
    expect(input('nf-kcal').getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Alle 10 Nährstoffe' }));
    expect(((await screen.findByLabelText('Natrium')) as HTMLInputElement).value).toBe('80');
    expect(screen.getByText('wird aus Salz berechnet')).toBeTruthy();
  });
});

describe('SwipeToDelete', () => {
  function Row({
    onDelete,
    onOpen,
    disabled,
  }: {
    onDelete: () => void;
    onOpen: () => void;
    disabled?: boolean;
  }) {
    return (
      <SwipeToDelete label="Kaffee löschen" onDelete={onDelete} disabled={disabled}>
        <button type="button" onClick={onOpen}>
          Kaffee
        </button>
      </SwipeToDelete>
    );
  }
  const swipe = (el: Element, dx: number, dy = 0) => {
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 200, clientY: 100, button: 0, pointerType: 'touch' });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx / 2, clientY: 100 + dy / 2 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 + dy });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 + dy });
  };

  it('blocks the native drag of links, so a mouse swipe over a link works', () => {
    render(
      <SwipeToDelete label="Meal löschen" onDelete={() => {}}>
        <a href="/meals/1">Meal</a>
      </SwipeToDelete>,
    );
    const link = screen.getByText('Meal');
    expect(fireEvent.dragStart(link)).toBe(false); // default prevented
    expect(link.closest('[data-slot=swipe-content]')!.className).toContain('bg-card');
  });

  it('on the page ground: see-through at rest, the page background only while moved', () => {
    render(
      <SwipeToDelete label="Meal löschen" onDelete={() => {}} onPage>
        <a href="/meals/1">Meal</a>
      </SwipeToDelete>,
    );
    const link = screen.getByText('Meal');
    const layer = () => link.closest('[data-slot=swipe-content]')!.className;
    expect(layer()).not.toContain('bg-background');
    expect(layer()).not.toContain('bg-card');
    swipe(link, -120);
    expect(layer()).toContain('bg-background');
  });

  it('reveals the delete button on a left swipe without opening the row', () => {
    let deleted = 0;
    let opened = 0;
    render(<Row onDelete={() => deleted++} onOpen={() => opened++} />);
    const row = screen.getByText('Kaffee');
    const action = screen.getByLabelText('Kaffee löschen', { selector: 'button' });
    expect(action.tabIndex).toBe(-1);
    swipe(row, -120);
    fireEvent.click(row); // the click that follows the gesture
    expect(opened).toBe(0);
    expect(action.tabIndex).toBe(0);
    fireEvent.click(action);
    expect(deleted).toBe(1);
  });

  it('keeps taps and vertical scrolls as normal interactions', () => {
    let opened = 0;
    render(<Row onDelete={() => {}} onOpen={() => opened++} />);
    const row = screen.getByText('Kaffee');
    swipe(row, 0, 80);
    fireEvent.click(row);
    expect(opened).toBe(1);
    expect(screen.getByLabelText('Kaffee löschen', { selector: 'button' }).tabIndex).toBe(-1);
  });

  it('snaps back on a short swipe and closes an open row on tap', () => {
    let opened = 0;
    render(<Row onDelete={() => {}} onOpen={() => opened++} />);
    const row = screen.getByText('Kaffee');
    const action = screen.getByLabelText('Kaffee löschen', { selector: 'button' });
    swipe(row, -20);
    fireEvent.click(row);
    expect(action.tabIndex).toBe(-1);
    swipe(row, -120);
    fireEvent.click(row);
    expect(action.tabIndex).toBe(0);
    fireEvent.pointerDown(row, { pointerId: 2, clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerUp(row, { pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.click(row);
    expect(action.tabIndex).toBe(-1);
    expect(opened).toBe(0);
  });
});

describe('SwipeToDelete with copy (swipe right)', () => {
  const swipe = (el: Element, dx: number) => {
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 200, clientY: 100, button: 0, pointerType: 'touch' });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx / 2, clientY: 100 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 });
  };
  const content = (el: Element) => el.closest<HTMLElement>('[data-slot=swipe-content]')!;

  it('copies once beyond the threshold and springs back, without opening the row', () => {
    let copied = 0;
    let opened = 0;
    let deleted = 0;
    render(
      <SwipeToDelete label="Kaffee löschen" onDelete={() => deleted++} onCopy={() => copied++}>
        <button type="button" onClick={() => opened++}>
          Kaffee
        </button>
      </SwipeToDelete>,
    );
    const row = screen.getByText('Kaffee');
    swipe(row, 120);
    fireEvent.click(row);
    expect(copied).toBe(1);
    expect(opened).toBe(0);
    expect(content(row).style.transform).toBe('');
    // A short swipe does nothing; left still reveals the delete button.
    swipe(row, 20);
    expect(copied).toBe(1);
    swipe(row, -120);
    expect(screen.getByLabelText('Kaffee löschen', { selector: 'button' }).tabIndex).toBe(0);
    expect(deleted).toBe(0);
  });

  it('does not move right without onCopy, and ignores the gesture while disabled', () => {
    let copied = 0;
    const { rerender } = render(
      <SwipeToDelete label="Kaffee löschen" onDelete={() => {}}>
        <span>Kaffee</span>
      </SwipeToDelete>,
    );
    const row = screen.getByText('Kaffee');
    fireEvent.pointerDown(row, { pointerId: 1, clientX: 200, clientY: 100, button: 0 });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 260, clientY: 100 });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 320, clientY: 100 });
    expect(content(row).style.transform).toBe('');
    fireEvent.pointerUp(row, { pointerId: 1, clientX: 320, clientY: 100 });
    rerender(
      <SwipeToDelete label="Kaffee löschen" onDelete={() => {}} onCopy={() => copied++} disabled>
        <span>Kaffee</span>
      </SwipeToDelete>,
    );
    swipe(row, 120);
    expect(copied).toBe(0);
  });
});

describe('SwipeToDelete while disabled', () => {
  const swipe = (el: Element, dx: number) => {
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 200, clientY: 100, button: 0, pointerType: 'touch' });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx / 2, clientY: 100 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 200 + dx, clientY: 100 });
  };
  function Row({ disabled }: { disabled: boolean }) {
    return (
      <SwipeToDelete label="Kaffee löschen" onDelete={() => {}} disabled={disabled}>
        <span>Kaffee</span>
      </SwipeToDelete>
    );
  }
  const action = () => screen.getByLabelText('Kaffee löschen', { selector: 'button' });

  it('ignores gestures when disabled', () => {
    render(<Row disabled />);
    swipe(screen.getByText('Kaffee'), -120);
    expect(action().tabIndex).toBe(-1);
    expect(action().className).toContain('invisible');
  });

  it('closes an open row when it gets disabled (a drag starts)', () => {
    const { rerender } = render(<Row disabled={false} />);
    swipe(screen.getByText('Kaffee'), -120);
    expect(action().tabIndex).toBe(0);
    rerender(<Row disabled />);
    expect(action().tabIndex).toBe(-1);
    rerender(<Row disabled={false} />);
    swipe(screen.getByText('Kaffee'), -120);
    expect(action().tabIndex).toBe(0);
  });
});

describe('useObjectUrl', () => {
  let created: string[];
  let revoked: string[];
  beforeEach(() => {
    created = [];
    revoked = [];
    let n = 0;
    // jsdom has no object URLs.
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:test/${++n}`;
      created.push(url);
      return url;
    });
    URL.revokeObjectURL = vi.fn((url: string) => void revoked.push(url));
  });

  function Img({ blob, k }: { blob: Blob | null; k?: string }) {
    const url = useObjectUrl(blob, k);
    return url ? <img alt="Foto" src={url} /> : <span>leer</span>;
  }
  const src = () => screen.getByRole('img').getAttribute('src');

  it('keeps a valid URL after the StrictMode double mount', () => {
    const blob = new Blob(['a'], { type: 'image/jpeg' });
    render(
      <StrictMode>
        <Img blob={blob} />
      </StrictMode>,
    );
    expect(created.length).toBeGreaterThan(0);
    expect(src()).toBe(created.at(-1));
    expect(revoked).not.toContain(src());
  });

  it('revokes the old URL on a new blob and on unmount', () => {
    const { rerender, unmount } = render(<Img blob={new Blob(['a'])} />);
    const first = src();
    rerender(<Img blob={new Blob(['bb'])} />);
    expect(src()).not.toBe(first);
    expect(revoked).toEqual([first]);
    const second = src();
    rerender(<Img blob={null} />);
    expect(screen.getByText('leer')).toBeTruthy();
    expect(revoked).toEqual([first, second]);
    rerender(<Img blob={new Blob(['c'])} />);
    unmount();
    expect(revoked).toHaveLength(3);
  });

  it('treats a re-read blob with the same key as unchanged (no flicker)', () => {
    const { rerender } = render(<Img blob={new Blob(['abc'], { type: 'image/jpeg' })} k="ai:1" />);
    const first = src();
    // IndexedDB hands out a new Blob object on every live query run.
    rerender(<Img blob={new Blob(['abc'], { type: 'image/jpeg' })} k="ai:1" />);
    rerender(<Img blob={new Blob(['abc'], { type: 'image/jpeg' })} k="ai:1" />);
    expect(src()).toBe(first);
    expect(created).toHaveLength(1);
    expect(revoked).toEqual([]);
    // Another key (or content of another size) is a new image.
    rerender(<Img blob={new Blob(['abc'], { type: 'image/jpeg' })} k="ai:2" />);
    expect(src()).not.toBe(first);
    expect(revoked).toEqual([first]);
  });
});

describe('MealPhoto', () => {
  let created: string[];
  beforeEach(() => {
    created = [];
    URL.createObjectURL = vi.fn(() => {
      created.push(`blob:test/${created.length + 1}`);
      return created.at(-1)!;
    });
    URL.revokeObjectURL = vi.fn();
  });

  it('re-creates the image once when it fails to decode, then shows "not readable"', () => {
    expect(PHOTO_DECODE_ATTEMPTS).toBe(2);
    const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
    render(<MealPhoto blob={blob} blobKey="ai:1" alt="Foto" className="size-12" />);
    const img = () => screen.getByRole('img', { name: 'Foto' });
    expect(img().getAttribute('src')).toBe('blob:test/1');
    // WebKit: the blob read earlier is unreadable; the retry uses a new Blob object and URL.
    fireEvent.error(img());
    expect(created).toHaveLength(2);
    expect(img().getAttribute('src')).toBe('blob:test/2');
    expect((URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[1]![0]).not.toBe(blob);
    fireEvent.error(img());
    expect(screen.getByRole('img', { name: 'Foto (nicht lesbar)' }).tagName).toBe('DIV');
    expect(created).toHaveLength(2);
  });

  it('starts over for another photo', () => {
    const { rerender } = render(<MealPhoto blob={new Blob(['a'])} blobKey="ai:1" alt="Foto" />);
    fireEvent.error(screen.getByRole('img'));
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img', { name: 'Foto (nicht lesbar)' })).toBeTruthy();
    rerender(<MealPhoto blob={new Blob(['b'])} blobKey="ai:2" alt="Foto" />);
    expect(screen.getByRole('img', { name: 'Foto' }).tagName).toBe('IMG');
  });

  it('shows a stored meal photo (bytes) from the device database', async () => {
    await sessionDb.photos.put({
      id: 'p1',
      bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer,
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 1,
    });
    render(<MealPhoto photoId="p1" alt="Foto von Bowl" />);
    expect((await screen.findByRole('img', { name: 'Foto von Bowl' })).tagName).toBe('IMG');
    const blob = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Blob;
    expect(blob).toMatchObject({ size: 3, type: 'image/jpeg' });
  });
});

describe('usePhotoBlob', () => {
  function Probe({ db, id, fetchFn }: { db: UserDb; id: string; fetchFn: typeof fetch }) {
    const blob = usePhotoBlobFrom(db, id, fetchFn);
    return (
      <output>{blob === undefined ? 'loading' : blob === null ? 'missing' : `size ${blob.size}`}</output>
    );
  }

  it('retries a failed download when the device comes back online', async () => {
    const db = new UserDb(`c-${uuidv7()}`);
    const id = uuidv7();
    let online = false;
    const fetchFn = vi.fn(async () => {
      if (!online) throw new TypeError('offline');
      // (a jsdom Blob cannot be a Node Response body)
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2]), {
        headers: { 'content-type': 'image/jpeg' },
      });
    });
    render(<Probe db={db} id={id} fetchFn={fetchFn as unknown as typeof fetch} />);
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status').textContent).toBe('missing');
    online = true;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('size 5'));
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect((await db.photos.get(id))?.uploaded).toBe(1);
  });

  it('shares one attempt between components and waits before retrying', async () => {
    const db = new UserDb(`c-${uuidv7()}`);
    const id = uuidv7();
    const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
    render(
      <>
        <Probe db={db} id={id} fetchFn={fetchFn as unknown as typeof fetch} />
        <Probe db={db} id={id} fetchFn={fetchFn as unknown as typeof fetch} />
      </>,
    );
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('torch', () => {
  function fakeCamera(torch: boolean, refuse = false) {
    const applyConstraints = vi.fn(async () => {
      if (refuse) throw new Error('OverconstrainedError');
    });
    const track = { getCapabilities: () => ({ torch }), applyConstraints, stop: vi.fn() };
    const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn(async () => stream) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    return applyConstraints;
  }

  function Overlay() {
    const [torch, setTorch] = useState<TorchState>(null);
    return (
      <BarcodeScanner frame="photo" onDetected={() => {}} onError={() => {}} onTorchState={setTorch}>
        {torch ? <TorchButton torch={torch} /> : <span>kein Licht</span>}
      </BarcodeScanner>
    );
  }

  it('hands the torch to the parent overlay as an icon toggle', async () => {
    const applyConstraints = fakeCamera(true);
    render(<Overlay />);
    const button = await screen.findByRole('button', { name: 'Licht' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByRole('button')).toHaveLength(1); // no second toggle from the scanner
    // The on-photo variant draws the pressed state (inverted white circle) from aria-pressed.
    expect(button.className).toContain('bg-scrim/55');
    expect(button.className).toContain('aria-pressed:bg-on-photo');
    expect(button.className).toContain('rounded-full');
    fireEvent.click(button);
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    // Same name and the same flashlight icon in both states (the icon shows the state, not the action).
    const on = screen.getByRole('button', { name: 'Licht', pressed: true });
    expect(on.querySelector('.lucide-flashlight')).not.toBeNull();
    expect(on.querySelector('.lucide-flashlight-off')).toBeNull();
    fireEvent.click(on);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Licht' }).getAttribute('aria-pressed')).toBe('false'),
    );
  });

  it('stays off when the camera refuses the torch', async () => {
    const applyConstraints = fakeCamera(true, true);
    render(<Overlay />);
    const button = await screen.findByRole('button', { name: 'Licht' });
    fireEvent.click(button);
    await waitFor(() => expect(applyConstraints).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Licht' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('reports no torch when the camera has none', async () => {
    fakeCamera(false);
    render(<Overlay />);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled());
    expect(screen.getByText('kein Licht')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows its own toggle top right without a parent overlay', async () => {
    fakeCamera(true);
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    const button = await screen.findByRole('button', { name: 'Licht' });
    expect(button.className).toContain('top-3');
  });
});

describe('camera fade-in', () => {
  function fakeCamera() {
    const track = { getCapabilities: () => ({}), stop: vi.fn(), readyState: 'live' };
    const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
    const getUserMedia = vi.fn(async () => stream);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    return getUserMedia;
  }

  it('keeps the video transparent over a placeholder until the first frame', async () => {
    fakeCamera();
    const onReady = vi.fn();
    const { container } = render(
      <BarcodeScanner frame="photo" onDetected={() => {}} onError={() => {}} onReady={onReady} />,
    );
    const video = screen.getByLabelText('Kamerabild');
    expect(video.className).toContain('opacity-0');
    expect(video.className).not.toContain('opacity-100');
    expect(container.querySelector('.lucide-camera')).not.toBeNull();
    fireEvent.loadedData(video);
    fireEvent.playing(video); // a second event does not report twice
    await waitFor(() => expect(video.className).toContain('opacity-100'));
    expect(video.className).toContain('motion-reduce:transition-none');
    expect(container.querySelector('.lucide-camera')).toBeNull();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('waits for a painted frame when the browser can tell', async () => {
    fakeCamera();
    let frame: (() => void) | undefined;
    Object.defineProperty(HTMLVideoElement.prototype, 'requestVideoFrameCallback', {
      configurable: true,
      value: (cb: () => void) => {
        frame = cb;
        return 1;
      },
    });
    try {
      render(<BarcodeScanner frame="photo" onDetected={() => {}} onError={() => {}} />);
      const video = screen.getByLabelText('Kamerabild');
      fireEvent.loadedData(video);
      await act(async () => {});
      expect(video.className).not.toContain('opacity-100');
      act(() => frame?.());
      expect(video.className).toContain('opacity-100');
    } finally {
      delete (HTMLVideoElement.prototype as { requestVideoFrameCallback?: unknown })
        .requestVideoFrameCallback;
    }
  });

  it('uses a warmed-up stream instead of asking again', async () => {
    const { warmUpCamera } = await import('@/components/cameraWarmup');
    const getUserMedia = fakeCamera();
    warmUpCamera();
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    await waitFor(() =>
      expect((screen.getByLabelText('Kamerabild') as HTMLVideoElement).srcObject).toBeTruthy(),
    );
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});

describe('main camera', () => {
  const devices = [
    { kind: 'videoinput', deviceId: 'front', label: 'camera2 1, facing front' },
    { kind: 'videoinput', deviceId: 'main', label: 'camera2 0, facing back' },
    { kind: 'videoinput', deviceId: 'wide', label: 'camera2 2, facing back' },
  ];
  const streamOf = (label: string, deviceId: string) => {
    const track = {
      label,
      getCapabilities: () => ({}),
      getSettings: () => ({ deviceId }),
      stop: vi.fn(),
      readyState: 'live',
    };
    return { getVideoTracks: () => [track], getTracks: () => [track] };
  };
  function fakeCamera(opts: { mainFails?: boolean; label?: string }) {
    const getUserMedia = vi.fn(async (c: MediaStreamConstraints) => {
      const id = (c.video as MediaTrackConstraints).deviceId as
        { exact?: string; ideal?: string } | undefined;
      if (id?.exact === 'main' || id?.ideal === 'main') {
        if (opts.mainFails) throw new DOMException('busy', 'NotReadableError');
        return streamOf('camera2 0, facing back', 'main');
      }
      return streamOf(opts.label ?? 'camera2 2, facing back', 'wide');
    });
    const enumerateDevices = vi.fn(async () => devices);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia, enumerateDevices } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    return { getUserMedia, enumerateDevices };
  }
  const shows = async (id: string) =>
    waitFor(() => {
      const s = (screen.getByLabelText('Kamerabild') as HTMLVideoElement).srcObject as unknown as {
        getVideoTracks: () => { getSettings: () => { deviceId: string } }[];
      } | null;
      expect(s?.getVideoTracks()[0]?.getSettings().deviceId).toBe(id);
    });

  beforeEach(() => localStorage.removeItem('ft.camera.main'));

  it('switches to the lowest "camera2 N, facing back" and remembers it once it opened', async () => {
    fakeCamera({});
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    await shows('main');
    expect(localStorage.getItem('ft.camera.main')).toBe('main');
  });

  it('keeps the picked camera and remembers nothing when the main one cannot be opened', async () => {
    const onError = vi.fn();
    fakeCamera({ mainFails: true });
    render(<BarcodeScanner onDetected={() => {}} onError={onError} />);
    await shows('wide');
    expect(localStorage.getItem('ft.camera.main')).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it('a remembered main camera that fails is dropped and the camera starts without it', async () => {
    localStorage.setItem('ft.camera.main', 'main');
    const onError = vi.fn();
    const { getUserMedia } = fakeCamera({ mainFails: true });
    render(<BarcodeScanner onDetected={() => {}} onError={onError} />);
    await shows('wide');
    expect(localStorage.getItem('ft.camera.main')).toBeNull();
    expect(onError).not.toHaveBeenCalled();
    expect(getUserMedia.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('never looks at the device list for cameras not named by Chrome (iPhone)', async () => {
    const { enumerateDevices, getUserMedia } = fakeCamera({ label: 'Rückseitige Kamera' });
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    await shows('wide');
    expect(enumerateDevices).not.toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ft.camera.main')).toBeNull();
  });
});

describe('ingredient amount wheel', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  const oats: MealItem = {
    foodId: 'oats',
    source: 'bls',
    name: 'Haferflocken',
    brand: null,
    grams: 80,
    portionLabel: '1 g',
    portionGrams: 1,
    quantity: 80,
    per100: { kcal: 368 },
    nutrients: { kcal: 294.4 },
  };

  function Card({ onCommit, grams }: { onCommit: (q: number) => void; grams?: number }) {
    const [item, setItem] = useState(grams ? { ...oats, quantity: grams, grams } : oats);
    return (
      <>
        <MealItemCard
          item={item}
          removable
          targets={targetsForDate([], '2026-10-09')}
          onChange={setItem}
          onCommit={(next) => {
            setItem(next);
            onCommit(next.quantity);
          }}
          onRemove={() => {}}
        />
        <button onClick={() => setItem((it) => ({ ...it, quantity: 300, grams: 300 }))}>scale</button>
      </>
    );
  }

  const wheel = () => screen.getByRole('slider', { name: 'Menge Haferflocken' });

  it('turns in 5 g steps and saves where it stops', () => {
    const onCommit = vi.fn();
    render(<Card onCommit={onCommit} />);
    expect(wheel().getAttribute('aria-valuenow')).toBe('80');
    fireEvent.keyDown(wheel(), { key: 'ArrowUp' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('85');
    expect(onCommit).toHaveBeenLastCalledWith(85);
    expect((screen.getByLabelText('Menge') as HTMLInputElement).value).toBe('85');
    fireEvent.keyDown(wheel(), { key: 'End' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('1000');
    fireEvent.keyDown(wheel(), { key: 'Home' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('5');
  });

  it('a typed amount off the raster gets its own place on the wheel and keeps it', () => {
    render(<Card onCommit={() => {}} />);
    fireEvent.change(screen.getByLabelText('Menge'), { target: { value: '137' } });
    expect(wheel().getAttribute('aria-valuenow')).toBe('137');
    expect(wheel().getAttribute('aria-valuetext')).toBe('137');
    fireEvent.keyDown(wheel(), { key: 'ArrowUp' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('140');
    fireEvent.keyDown(wheel(), { key: 'ArrowDown' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('137');
    fireEvent.keyDown(wheel(), { key: 'ArrowDown' });
    expect(wheel().getAttribute('aria-valuenow')).toBe('135');
    // Beyond the raster of the wheel: typed only, shown as its last row.
    fireEvent.change(screen.getByLabelText('Menge'), { target: { value: '3050' } });
    expect(wheel().getAttribute('aria-valuetext')).toBe('3.050');
  });

  it('switching the unit keeps the grams of a start amount, on the raster of the new unit', () => {
    const onCommit = vi.fn();
    render(<Card onCommit={onCommit} />);
    const units = screen.getByRole('listbox', { name: 'Einheit für Haferflocken' });
    fireEvent.click(within(units).getByRole('option', { name: /Esslöffel/ }));
    // 80 g / 15 g = 5,33 → quarter spoons (round 14 D1).
    expect(onCommit).toHaveBeenLastCalledWith(5.25);
    expect((screen.getByLabelText('Menge') as HTMLInputElement).value).toBe('5,25');
    expect(screen.getByText('= 78,8 g')).toBeTruthy();
    // Portions turn in halves.
    fireEvent.keyDown(wheel(), { key: 'ArrowUp' });
    expect(onCommit).toHaveBeenLastCalledWith(5.5);
  });

  it('does not accept more than 9.999 g', () => {
    const onCommit = vi.fn();
    render(<Card onCommit={onCommit} />);
    fireEvent.change(screen.getByLabelText('Menge'), { target: { value: '12000' } });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText('Höchstens 9.999 g')).toBeTruthy();
  });

  it('follows an amount changed from outside (Gesamtmenge)', () => {
    render(<Card onCommit={() => {}} />);
    fireEvent.click(screen.getByText('scale'));
    expect(wheel().getAttribute('aria-valuenow')).toBe('300');
  });

  // The wheels of the two units differ (200 gram rows, 20 half portions). A scroll event the browser
  // fires after the switch (re-snapping, the old scroll position) must not count as a turn: it once
  // logged the row the old position landed on in the new list (2 portions became 20 g).
  describe('a unit switch keeps the grams, whatever the browser scrolls afterwards', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const bar: MealItem = {
      ...oats,
      name: 'Riegel',
      grams: 100,
      portionLabel: 'Portion (50 g)',
      portionGrams: 50,
      quantity: 2,
      nutrients: { kcal: 368 },
    };
    const portions = () => screen.getByRole('listbox', { name: 'Einheit für Riegel' });
    const field = () => screen.getByLabelText('Menge') as HTMLInputElement;
    function Bar({ onCommit }: { onCommit: (q: number, label: string | null) => void }) {
      const [item, setItem] = useState(bar);
      return (
        <MealItemCard
          item={item}
          removable
          targets={targetsForDate([], '2026-10-09')}
          onChange={setItem}
          onCommit={(next) => {
            setItem(next);
            onCommit(next.quantity, next.portionLabel);
          }}
          onRemove={() => {}}
        />
      );
    }
    const strayScroll = (el: HTMLElement, row: number) => {
      act(() => {
        el.scrollTop = row * 44;
        fireEvent.scroll(el);
      });
      act(() => {
        vi.advanceTimersByTime(400);
      });
    };

    it('2 × Portion (50 g) → Gramm stays 100 g', () => {
      const onCommit = vi.fn();
      render(<Bar onCommit={onCommit} />);
      fireEvent.click(within(portions()).getByRole('option', { name: 'Gramm' }));
      expect(onCommit).toHaveBeenLastCalledWith(100, '1 g');
      expect(field().value).toBe('100');
      const amount = screen.getByRole('slider', { name: 'Menge Riegel' });
      // The old position (row 3, "2") in the new list is "20 g": not a turn.
      strayScroll(amount, 3);
      strayScroll(amount, 19);
      expect(field().value).toBe('100');
      expect(onCommit).toHaveBeenCalledTimes(1);
      // Turning by hand still works: a finger, then scroll events, then it stops.
      fireEvent.pointerDown(amount);
      strayScroll(amount, 20);
      expect(onCommit).toHaveBeenLastCalledWith(105, '1 g');
    });

    it('300 g → Esslöffel (15 g) is 20 spoons', () => {
      const onCommit = vi.fn();
      // A start amount: a typed 300 would keep its number (round 14 D1).
      render(<Card onCommit={onCommit} grams={300} />);
      const units = screen.getByRole('listbox', { name: 'Einheit für Haferflocken' });
      fireEvent.click(within(units).getByRole('option', { name: /Esslöffel/ }));
      expect(onCommit).toHaveBeenLastCalledWith(20);
      // The old position (row 59, "300 g") does not exist in the list of half portions: clamped.
      strayScroll(wheel(), 19);
      expect(field().value).toBe('20');
      expect(screen.getByText('= 300 g')).toBeTruthy();
      expect(onCommit).toHaveBeenCalledTimes(1);
    });
  });
});

describe('DurationField', () => {
  function Duration({ initial, onCommit }: { initial: number; onCommit: (m: number | null) => void }) {
    const [m, setM] = useState<number | null>(initial);
    return (
      <DurationField
        name="Radfahren"
        value={m}
        onCommit={(v) => {
          setM(v);
          onCommit(v);
        }}
      />
    );
  }
  const chip = (name: string) =>
    within(screen.getByRole('group', { name: 'Dauer Radfahren schnell wählen' })).getByRole('button', {
      name,
    });

  it('a chip sets the duration and shows as chosen; the field follows', () => {
    const onCommit = vi.fn();
    render(<Duration initial={45} onCommit={onCommit} />);
    expect(chip('45 Min.').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip('120 Min.'));
    expect(onCommit).toHaveBeenLastCalledWith(120);
    expect(chip('120 Min.').getAttribute('aria-pressed')).toBe('true');
    expect(chip('45 Min.').getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByLabelText('Dauer') as HTMLInputElement).value).toBe('120');
  });

  it('the field takes any duration and refuses one that is too long', () => {
    const onCommit = vi.fn();
    render(<Duration initial={45} onCommit={onCommit} />);
    const field = screen.getByLabelText('Dauer');
    fireEvent.change(field, { target: { value: '47' } });
    expect(onCommit).toHaveBeenLastCalledWith(47);
    expect(chip('45 Min.').getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(field, { target: { value: '2000' } });
    expect(onCommit).toHaveBeenLastCalledWith(null);
    fireEvent.blur(field);
    expect(screen.getByText('Höchstens 1.440 Minuten')).toBeTruthy();
    fireEvent.click(chip('10 Min.'));
    expect(screen.queryByText('Höchstens 1.440 Minuten')).toBeNull();
  });
});

describe('Wheel', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reports turns by hand, not scrolls from outside', () => {
    const onSettle = vi.fn();
    const onChange = vi.fn();
    const items = ['5', '10', '15', '20', '25'];
    const { rerender } = render(
      <Wheel label="Menge" items={items} index={1} onChange={onChange} onSettle={onSettle} />,
    );
    const el = screen.getByRole('listbox', { name: 'Menge' });
    // Mounting scrolled to row 1; the browser reports it: no turn.
    expect(el.scrollTop).toBe(44);
    fireEvent.scroll(el);
    act(() => void vi.advanceTimersByTime(400));
    expect(onChange).not.toHaveBeenCalled();
    expect(onSettle).not.toHaveBeenCalled();
    // The list changes under the old position: the scroll the browser fires is no turn either.
    rerender(
      <Wheel
        label="Menge"
        items={[...items, '30', '35']}
        index={5}
        onChange={onChange}
        onSettle={onSettle}
      />,
    );
    expect(el.scrollTop).toBe(5 * 44);
    act(() => {
      el.scrollTop = 44;
      fireEvent.scroll(el);
    });
    act(() => void vi.advanceTimersByTime(400));
    expect(onSettle).not.toHaveBeenCalled();
    // A finger on the wheel, then scrolling: a turn, reported live and when it stops.
    fireEvent.touchStart(el);
    act(() => {
      el.scrollTop = 2 * 44;
      fireEvent.scroll(el);
    });
    expect(onChange).toHaveBeenLastCalledWith(2);
    fireEvent.touchEnd(el);
    act(() => void vi.advanceTimersByTime(200));
    expect(onSettle).toHaveBeenLastCalledWith(2);
    // After the stop the next scroll from outside is no turn again.
    act(() => {
      el.scrollTop = 3 * 44;
      fireEvent.scroll(el);
    });
    act(() => void vi.advanceTimersByTime(400));
    expect(onSettle).toHaveBeenCalledTimes(1);
  });

  const items = ['5', '10', '15', '20', '25', '30'];
  /** The wheel as its users hold it: the row it reports becomes its `index`. */
  function Held({ onSettle, onChange }: { onSettle: (i: number) => void; onChange: (i: number) => void }) {
    const [index, setIndex] = useState(1);
    return (
      <Wheel
        label="Menge"
        items={items}
        index={index}
        onChange={(i) => {
          setIndex(i);
          onChange(i);
        }}
        onSettle={(i) => {
          setIndex(i);
          onSettle(i);
        }}
      />
    );
  }
  const scrollTo = (el: HTMLElement, row: number) =>
    act(() => {
      el.scrollTop = row * 44;
      fireEvent.scroll(el);
    });

  it('a finger that rests and turns on reports the row it ends on', () => {
    const onSettle = vi.fn();
    const onChange = vi.fn();
    render(<Held onSettle={onSettle} onChange={onChange} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.touchStart(el);
    scrollTo(el, 3);
    // The finger still lies on the wheel: no stop yet, whatever the pause.
    act(() => void vi.advanceTimersByTime(200));
    expect(onSettle).not.toHaveBeenCalled();
    scrollTo(el, 4);
    fireEvent.touchEnd(el);
    act(() => void vi.advanceTimersByTime(200));
    expect(onChange).toHaveBeenLastCalledWith(4);
    expect(onSettle).toHaveBeenLastCalledWith(4);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(el.scrollTop).toBe(4 * 44);
  });

  it('letting go without another scroll reports the row', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} onChange={() => {}} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.touchStart(el);
    scrollTo(el, 3);
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSettle).not.toHaveBeenCalled();
    fireEvent.touchEnd(el);
    act(() => void vi.advanceTimersByTime(200));
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenLastCalledWith(3);
  });

  it('a tap that turns nothing reports nothing', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} onChange={() => {}} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.touchStart(el);
    fireEvent.touchEnd(el);
    act(() => void vi.advanceTimersByTime(400));
    expect(onSettle).not.toHaveBeenCalled();
  });

  it('waits for the snap: a stop between two rows is reported once the wheel sits on one', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} onChange={() => {}} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.touchStart(el);
    act(() => {
      el.scrollTop = 3 * 44 + 15;
      fireEvent.scroll(el);
    });
    fireEvent.touchEnd(el);
    // Still between the rows after the pause: the snap is running.
    act(() => void vi.advanceTimersByTime(200));
    expect(onSettle).not.toHaveBeenCalled();
    scrollTo(el, 4);
    act(() => void vi.advanceTimersByTime(200));
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenLastCalledWith(4);
  });

  it('a wheel that never snaps still reports after a second', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} onChange={() => {}} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.touchStart(el);
    act(() => {
      el.scrollTop = 3 * 44 + 15;
      fireEvent.scroll(el);
    });
    fireEvent.touchEnd(el);
    act(() => void vi.advanceTimersByTime(1500));
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenLastCalledWith(3);
  });

  it('a scroll from outside reports nothing and the wheel returns to its value', () => {
    const onSettle = vi.fn();
    const onChange = vi.fn();
    render(<Held onSettle={onSettle} onChange={onChange} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    // The mount scroll is reported and done.
    fireEvent.scroll(el);
    act(() => void vi.advanceTimersByTime(400));
    scrollTo(el, 4);
    act(() => void vi.advanceTimersByTime(400));
    expect(onChange).not.toHaveBeenCalled();
    expect(onSettle).not.toHaveBeenCalled();
    expect(el.scrollTop).toBe(44);
    // The scroll back is no turn either.
    fireEvent.scroll(el);
    act(() => void vi.advanceTimersByTime(400));
    expect(onSettle).not.toHaveBeenCalled();
    expect(el.scrollTop).toBe(44);
  });

  it('a tap on the chosen row leaves no turn behind: a later scroll nobody turned reports nothing', () => {
    const onSettle = vi.fn();
    const onChange = vi.fn();
    const items = ['5', '10', '15', '20', '25', '30'];
    render(<Wheel label="Menge" items={items} index={1} onChange={onChange} onSettle={onSettle} />);
    const el = screen.getByRole('listbox', { name: 'Menge' });
    fireEvent.scroll(el);
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.pointerDown(el);
    fireEvent.touchStart(el);
    fireEvent.touchEnd(el);
    fireEvent.click(within(el).getAllByRole('option')[1]!);
    act(() => {
      el.scrollTop = 3 * 44;
      fireEvent.scroll(el);
    });
    act(() => void vi.advanceTimersByTime(400));
    expect(onChange).not.toHaveBeenCalled();
    expect(onSettle).not.toHaveBeenCalled();
  });
});

describe('HintField (analysis hint growing with its text)', () => {
  it('follows the content height where field-sizing is missing, also for values set from outside', () => {
    // jsdom claims `field-sizing` support; older iOS Safari has none.
    const supports = vi.spyOn(CSS, 'supports').mockReturnValue(false);
    const scroll = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(120);
    function Field() {
      const [v, setV] = useState('');
      return (
        <>
          <HintField label="Hinweis" value={v} onChange={setV} />
          <button type="button" onClick={() => setV('x'.repeat(300))}>
            Chip
          </button>
        </>
      );
    }
    render(<Field />);
    const field = screen.getByLabelText('Hinweis') as HTMLTextAreaElement;
    expect(field.tagName).toBe('TEXTAREA');
    expect(field.maxLength).toBe(1000);
    expect(field.style.height).toBe('120px');
    scroll.mockReturnValue(200);
    fireEvent.click(screen.getByRole('button', { name: 'Chip' }));
    expect(field.value).toHaveLength(300);
    expect(field.style.height).toBe('200px');
    scroll.mockRestore();
    supports.mockRestore();
  });

  it('counts characters only near the limit', () => {
    const { container, rerender } = render(<HintCount length={799} />);
    expect(container.textContent).toBe('');
    rerender(<HintCount length={850} />);
    expect(container.textContent).toBe('850 von höchstens 1.000 Zeichen');
  });
});

describe('ClipboardMenu with copied trainings', () => {
  it('names the trainings with kcal and activities, offers only clearing', async () => {
    render(
      <ClipboardMenu
        clipboard={{
          kind: 'training',
          name: 'Gym-Besuch',
          copiedAt: 1,
          parts: [
            {
              typeKey: 'strength',
              name: 'Krafttraining',
              minutes: 60,
              intensity: 'vigorous',
              met: 6,
              note: null,
              kcal: 400,
              auto: true,
              templateId: 't',
              group: 'g',
            },
            {
              typeKey: 'stretching',
              name: 'Dehnen',
              minutes: 15,
              intensity: 'light',
              met: 2.3,
              note: null,
              kcal: 30,
              auto: true,
              templateId: 't',
              group: 'g',
            },
          ],
        }}
      />,
    );
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Zwischenablage' }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole('menu');
    expect(menu.textContent).toContain('Gym-Besuch');
    expect(menu.textContent).toContain('430 kcal · 2 Aktivitäten');
    expect(within(menu).queryByText('Als Meal speichern')).toBeNull();
    expect(within(menu).getByText('Zwischenablage leeren')).toBeTruthy();
  });
});

describe('useClipboard', () => {
  function Shown() {
    const clip = useClipboard();
    return <p>{clip === undefined ? 'lädt' : (clip?.name ?? 'leer')}</p>;
  }

  it('deletes the content once 30 minutes have passed since copying and shows nothing', async () => {
    await sessionDb.kv.put({
      key: 'clipboard',
      value: {
        kind: 'training',
        name: 'Radfahren',
        parts: [],
        // 2.5 s left: enough for the first render to show it even on a loaded machine (200 ms was not).
        copiedAt: Date.now() - CLIPBOARD_TTL_MS + 2500,
      },
    });
    render(<Shown />);
    expect(await screen.findByText('Radfahren')).toBeTruthy();
    await waitFor(async () => expect(await sessionDb.kv.get('clipboard')).toBeUndefined(), {
      timeout: 10_000,
    });
    expect(await screen.findByText('leer')).toBeTruthy();
  }, 15_000);

  it('removes content that had expired before the app opened', async () => {
    await sessionDb.kv.put({
      key: 'clipboard',
      value: { kind: 'training', name: 'Alt', parts: [], copiedAt: Date.now() - CLIPBOARD_TTL_MS - 1 },
    });
    render(<Shown />);
    expect(await screen.findByText('leer')).toBeTruthy();
    await waitFor(async () => expect(await sessionDb.kv.get('clipboard')).toBeUndefined());
  });
});

describe('TrainingCardMenu', () => {
  const training = (typeKey: string, group?: string) => ({
    typeKey,
    name: typeKey,
    minutes: 30,
    intensity: 'moderate' as const,
    met: 6,
    weightKg: 80,
    kcal: 240,
    note: null,
    ...(group && { group, templateId: 'gym' }),
  });
  const openMenu = async () => {
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Aktionen für Training' }), {
      button: 0,
      ctrlKey: false,
    });
    return screen.findByRole('menu');
  };
  const day = async (date: string) =>
    (await sessionDb.exerciseEntries.where('date').equals(date).sortBy('loggedAt')).filter((e) => !e.deleted);

  it('copies all trainings of the day and deletes them all', async () => {
    await logTrainings(sessionDb, '2026-11-08', [
      training('strength', 'a'),
      training('stretching', 'a'),
      training('running'),
    ]);
    const trainings = await day('2026-11-08');
    render(<TrainingCardMenu date="2026-11-08" trainings={trainings} yesterdayParts={[]} weightKg={80} />);
    let menu = await openMenu();
    expect(within(menu).queryByText('Wie gestern eintragen')).toBeNull();
    fireEvent.click(within(menu).getByText('Kopieren'));
    await waitFor(async () => expect(await readClipboard(sessionDb)).not.toBeNull());
    const clip = await readClipboard(sessionDb);
    expect(clip).toMatchObject({ kind: 'training', name: 'Training 08.11.2026' });
    expect(clip?.kind === 'training' && clip.parts.map((p) => p.typeKey)).toEqual([
      'strength',
      'stretching',
      'running',
    ]);
    menu = await openMenu();
    fireEvent.click(within(menu).getByText('Alle Trainings löschen'));
    await waitFor(async () => expect(await day('2026-11-08')).toEqual([]));
  });

  it('logs yesterday again when yesterday has trainings', async () => {
    await logTrainings(sessionDb, '2026-11-07', [training('running')]);
    const yesterday = trainingParts(await day('2026-11-07'));
    render(<TrainingCardMenu date="2026-11-08" trainings={[]} yesterdayParts={yesterday} weightKg={70} />);
    const menu = await openMenu();
    expect(within(menu).getByText('Kopieren').closest('[role=menuitem]')?.hasAttribute('data-disabled')).toBe(
      true,
    );
    fireEvent.click(within(menu).getByText('Wie gestern eintragen'));
    await waitFor(async () => expect(await day('2026-11-08')).toHaveLength(1));
    expect((await day('2026-11-08'))[0]).toMatchObject({ typeKey: 'running', weightKg: 70 });
  });
});

describe('SaveTrainingDialog', () => {
  it('preselects updating the saved training it comes from; a new one asks for a name', async () => {
    const onConfirm = vi.fn();
    render(
      <SaveTrainingDialog
        open
        onOpenChange={() => {}}
        existing={{ name: 'Gym-Besuch' }}
        defaultName="Gym-Besuch"
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Als Training speichern' });
    const update = screen.getByRole('radio', { name: '„Gym-Besuch“ aktualisieren' });
    expect(update.getAttribute('aria-checked')).toBe('true');
    expect(dialog.textContent).toContain('ersetzen die von „Gym-Besuch“');
    expect(screen.queryByLabelText('Name')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Als neues Training speichern' }));
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Gym kurz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Training speichern' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Gym kurz', 'new'));
  });

  it('without a saved training it only asks for the name', () => {
    render(<SaveTrainingDialog open onOpenChange={() => {}} defaultName="Radfahren" onConfirm={() => {}} />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Radfahren');
  });
});

describe('SaveMealDialog', () => {
  it('offers to update the meal a group came from and fills in its name', async () => {
    const onConfirm = vi.fn();
    render(
      <SaveMealDialog
        open
        onOpenChange={() => {}}
        count={3}
        defaultName="Curry vom Foto"
        existing={{ name: 'Curry' }}
        dirty
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Als Meal speichern' });
    expect(dialog.textContent).toContain('Alle 3 Zutaten werden einzeln');
    expect(dialog.textContent).toContain('Übernimmt auch deine Änderungen');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Curry vom Foto');
    fireEvent.click(screen.getByRole('radio', { name: '„Curry“ aktualisieren' }));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Curry');
    expect(dialog.textContent).toContain('Bereits eingetragene Tage bleiben');
    fireEvent.click(screen.getByRole('button', { name: 'Meal speichern' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Curry', 'update'));
  });
});

describe('MacroSummary', () => {
  const widths = () =>
    [...document.querySelectorAll('[data-part=split] > div')].map((d) =>
      parseFloat((d as HTMLElement).style.width),
    );

  it('numbers: the plain line, no bar', () => {
    render(<MacroSummary nutrients={{ ENERCC: 165, PROT625: 10, CHO: 20, FAT: 5 }} variant="numbers" />);
    expect(screen.getByText('P 10 · K 20 · F 5')).toBeTruthy();
    expect(document.querySelector('[data-part=split]')).toBeNull();
  });

  it('bar: dots before the numbers and the energy split under them', () => {
    render(<MacroSummary nutrients={{ ENERCC: 165, PROT625: 10, CHO: 20, FAT: 5 }} variant="bar" />);
    expect(document.body.textContent).toContain('P 10');
    const bar = document.querySelector('[data-part=split]')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    const w = widths();
    expect(w[0]).toBeCloseTo((40 / 165) * 100, 5);
    expect(w[1]).toBeCloseTo((80 / 165) * 100, 5);
    expect(w[2]).toBeCloseTo((45 / 165) * 100, 5);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });

  it('bar without macros: empty segments, never NaN', () => {
    render(<MacroSummary nutrients={{ ENERCC: 120 }} variant="bar" />);
    expect(widths()).toEqual([0, 0, 0]);
    expect(document.body.innerHTML).not.toContain('NaN');
  });
});

describe('DayShareImage', () => {
  const entry = (
    id: string,
    meal: number,
    name: string,
    kcal: number,
    extra: Partial<FoodEntry> = {},
  ): FoodEntry => ({
    id,
    date: '2026-11-02',
    meal,
    loggedAt: Number(id.replace(/\D/g, '')) || 1,
    foodId: null,
    name,
    source: 'quick',
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: kcal, PROT625: 10 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    updatedAt: 1,
    deleted: false,
    ...extra,
  });
  const MEAL_NAMES = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
  const entries = [
    entry('e1', 0, 'Skyr', 200, { groupId: 'g1', groupName: 'Skyr mit Beeren' }),
    entry('e2', 0, 'Beeren', 60, { groupId: 'g1', groupName: 'Skyr mit Beeren' }),
    entry('e3', 2, 'Hühner Frikassee', 695),
  ];
  const exercises: ExerciseEntry[] = [
    {
      id: 'x1',
      date: '2026-11-02',
      loggedAt: 1,
      typeKey: 'cycling',
      name: 'Radfahren',
      minutes: 45,
      intensity: 'moderate',
      met: 6.8,
      weightKg: 80,
      kcal: 312,
      note: null,
      templateId: null,
      groupId: null,
      steps: null,
      distanceM: null,
      purgedAt: null,
      updatedAt: 1,
      deleted: false,
    },
    // Logged from a saved training: its name is the title, the sport stands below.
    {
      id: 'x2',
      date: '2026-11-02',
      loggedAt: 2,
      typeKey: 'strength',
      name: 'Krafttraining',
      minutes: 60,
      intensity: 'vigorous',
      met: 6,
      weightKg: 80,
      kcal: 400,
      note: 'Beine',
      templateId: 't1',
      groupId: null,
      steps: null,
      distanceM: null,
      purgedAt: null,
      updatedAt: 1,
      deleted: false,
    },
  ];
  const data = (parts: DayShareData['parts']): DayShareData => ({
    date: '2026-11-02',
    summary: summarizeDay({ date: '2026-11-02', entries, exercises, goals: [], settings: undefined }),
    exerciseCredited: true,
    meals: buildDayMeals({ date: '2026-11-02', entries, records: [], names: MEAL_NAMES }),
    exercises,
    note: 'Viel Hunger.\nWenig Schlaf.',
    savedMeals: new Map(),
    savedTrainings: new Map([['t1', 'Push Day']]),
    photos: new Map(),
    parts,
  });

  it('shows the date, the calorie overview and only meals with entries, without buttons or links', () => {
    render(<DayShareImage data={data({ food: true, training: false, note: false })} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Montag, 2. November 2026' })).toBeTruthy();
    expect(screen.getByText('Ziel')).toBeTruthy();
    // Title and its `meta` (the kcal) share the header line of the card.
    const meals = screen.getAllByRole('heading', { level: 2 }).map((h) => h.parentElement?.textContent);
    expect(meals).toEqual(['Frühstück260 kcal', 'Abendessen695 kcal']);
    // The group is closed: its name and the count, not its items.
    expect(screen.getByText('Skyr mit Beeren')).toBeTruthy();
    expect(screen.getByText('2 Zutaten')).toBeTruthy();
    expect(screen.queryByText('Beeren')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByText('Radfahren')).toBeNull();
    expect(screen.queryByText('Notiz')).toBeNull();
    expect(screen.getByText('Fleisch-Teufel')).toBeTruthy();
  });

  it('puts the time above every meal, the moon on a night meal, two snacks apart', () => {
    const D = '2026-11-02';
    const record = (id: string, name: string, slot: number, eatenAt: number) => ({
      id,
      updatedAt: 1,
      deleted: false,
      date: D,
      name,
      eatenAt,
      slot,
      timeEdited: false,
      bolus: null,
    });
    const day = [
      entry('e11', 3, 'Apfel', 78, { diaryMealId: 'a' }),
      entry('e12', 3, 'Skyr', 126, { diaryMealId: 'c' }),
      entry('e13', 2, 'Apfelkuchen', 310, { diaryMealId: 'd' }),
    ];
    const records = [
      record('a', 'Snacks', 3, eatenAtOf(D, 10, 15)),
      record('c', 'Snacks', 3, eatenAtOf(D, 16, 5)),
      record('d', 'Kuchen bei Oma mit der ganzen Familie und den Nachbarn', 2, eatenAtOf(D, 0, 30, true)),
    ];
    const { container } = render(
      <DayShareImage
        data={{
          ...data({ food: true, training: false, note: false }),
          meals: buildDayMeals({ date: D, entries: day, records, names: MEAL_NAMES }),
        }}
      />,
    );
    // Title and its `meta` (the kcal) share the header line of the card.
    const meals = screen.getAllByRole('heading', { level: 2 }).map((h) => h.parentElement?.textContent);
    expect(meals).toEqual([
      'Snacks78 kcal',
      'Snacks126 kcal',
      'Kuchen bei Oma mit der ganzen Familie und den Nachbarn310 kcal',
    ]);
    expect(screen.getByText('10:15')).toBeTruthy();
    expect(screen.getByText('16:05')).toBeTruthy();
    // The night after the 2nd: on a Tuesday.
    expect(screen.getByText('00:30').parentElement!.textContent).toBe('00:30Di.');
    // No marquee: a long name is cut off.
    expect(screen.getByText(/^Kuchen bei Oma/).className).toContain('truncate');
    expect(container.querySelector('.marquee')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('adds training and note only when chosen; without food only those', () => {
    render(<DayShareImage data={data({ food: false, training: true, note: true })} />);
    expect(screen.getByText('Radfahren')).toBeTruthy();
    expect(screen.getByText('45 Min. · Mittel')).toBeTruthy();
    expect(screen.getByText('Push Day')).toBeTruthy();
    expect(screen.getByText('Krafttraining · 1 Std. · Intensiv · Beine')).toBeTruthy();
    expect(screen.getByText('Notiz')).toBeTruthy();
    expect(screen.getByText(/Viel Hunger\.\s+Wenig Schlaf\./)).toBeTruthy();
    expect(screen.queryByText('Ziel')).toBeNull();
    expect(screen.queryByText('Abendessen')).toBeNull();
  });

  it('shows the steps first, blue like the trainings, without ↻, and says when they do not count', () => {
    const base = data({ food: false, training: true, note: false });
    const steps: ExerciseEntry = {
      ...base.exercises[0]!,
      id: 's:2026-11-02',
      typeKey: 'steps',
      name: 'Schritte',
      minutes: 76,
      met: 3.5,
      kcal: 253,
      loggedAt: 99,
      steps: 8432,
      distanceM: 6100,
    };
    render(<DayShareImage data={{ ...base, exercises: [...base.exercises, steps], stepsCredited: false }} />);
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toBe('8.432 Schritte6,1 kmnicht angerechnet+253');
    expect(screen.getByText('+253').className).toContain('text-exercise');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('shows a logged saved training with several activities as one closed row', () => {
    const base = data({ food: false, training: true, note: false });
    const part = (id: string, name: string, minutes: number, kcal: number): ExerciseEntry => ({
      ...base.exercises[0]!,
      id,
      name,
      minutes,
      kcal,
      loggedAt: 10 + minutes,
      templateId: 't-gym',
      groupId: 'g-gym',
      steps: null,
      distanceM: null,
    });
    render(
      <DayShareImage
        data={{
          ...base,
          exercises: [part('p1', 'Krafttraining', 60, 400), part('p2', 'Dehnen / Mobility', 15, 30)],
          savedTrainings: new Map([['t-gym', 'Gym-Besuch']]),
        }}
      />,
    );
    expect(screen.getByText('Gym-Besuch')).toBeTruthy();
    expect(screen.getByText('2 Aktivitäten · 1 Std. 15 Min.')).toBeTruthy();
    expect(screen.getByText('+430')).toBeTruthy();
    expect(screen.queryByText('Krafttraining')).toBeNull();
  });
});

describe('labelErrorMessage', () => {
  it('names the label limit for too many photos', () => {
    expect(labelErrorMessage(new ApiError(400, 'too_many_images'))).toBe('Höchstens 5 Fotos je Etikett');
  });
});

describe('diary meal cards', () => {
  const DATE = '2026-11-19';
  const entry = {
    id: 'e1',
    date: DATE,
    meal: 1,
    loggedAt: new Date(2026, 10, 19, 12, 35).getTime(),
    foodId: null,
    source: 'quick',
    name: 'Linseneintopf',
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 509 },
    updatedAt: 1,
    deleted: false,
  } as unknown as FoodEntry;
  const meal = (over: Partial<DiaryDayMeal> = {}): DiaryDayMeal => ({
    id: 'meal-1',
    date: DATE,
    name: 'Mittagessen',
    eatenAt: new Date(2026, 10, 19, 12, 35).getTime(),
    slot: 1,
    virtual: false,
    timeEdited: false,
    bolus: null,
    night: false,
    entries: [entry],
    pending: [],
    ...over,
  });

  /** Inside a minimal router: the cards are made of links. */
  function renderInRouter(ui: ReactNode) {
    const root = createRootRoute();
    const diary = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
    const router = createRouter({
      routeTree: root.addChildren([diary]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    return render(<RouterProvider router={router} />);
  }
  const renderCard = (m: DiaryDayMeal) =>
    renderInRouter(
      <DiaryDnd date={m.date} meals={[m]}>
        <MealCard meal={m} />
      </DiaryDnd>,
    );

  it('shows the time above the card and keeps name, kcal and actions in its header', async () => {
    renderCard(meal());
    const time = await screen.findByText('12:35');
    const card = screen.getByRole('heading', { level: 2, name: /Mittagessen/ }).closest('section')!;
    expect(card.contains(time)).toBe(false);
    expect(time.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const open = within(card).getByRole('link', { name: 'Mittagessen, 509 kcal' });
    expect(open.getAttribute('href')).toContain('/diary-meal');
    expect(open.getAttribute('href')).toContain('dm=meal-1');
    expect(within(card).getByRole('button', { name: 'Aktionen für Mittagessen' })).toBeTruthy();
    expect(
      within(card).getByRole('link', { name: 'Essen zu Mittagessen eintragen' }).getAttribute('href'),
    ).toContain('dm=meal-1');
  });

  it('a meal of waiting analyses alone has its name and time, nothing to open or delete', async () => {
    const waiting = { localId: 1 } as unknown as AiQueueItem;
    renderCard(meal({ entries: [], pending: [waiting] }));
    expect(await screen.findByText('12:35')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Mittagessen,/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aktionen für Mittagessen' })).toBeNull();
  });

  it('the empty card names the next meal, has no time and no ⋯, and starts a new meal', async () => {
    renderInRouter(<EmptyMealCard date={DATE} next={{ name: 'Frühstück', slot: 0 }} />);
    const card = (await screen.findByRole('heading', { level: 2, name: 'Frühstück' })).closest('section')!;
    expect(card.textContent).not.toMatch(/\d\d:\d\d/);
    expect(within(card).queryByRole('button', { name: /^Aktionen/ })).toBeNull();
    for (const name of ['Essen zu Frühstück eintragen', 'Essen eintragen'])
      expect(within(card).getByRole('link', { name }).getAttribute('href')).toContain('dm=new');
  });

  /** The time field over the time text: the picker confirmed (or Enter, a tap elsewhere) is a blur. */
  async function pickTime(name: RegExp | string, value: string) {
    const field = (await screen.findByLabelText(name)) as HTMLInputElement;
    act(() => field.focus());
    fireEvent.change(field, { target: { value } });
    act(() => field.blur());
    return field;
  }
  const stored = () => sessionDb.diaryMeals.get('meal-1');

  it('a tap on the time is the time field itself, with the moon of a night meal beside it', async () => {
    renderCard(meal({ eatenAt: new Date(2026, 10, 20, 0, 30).getTime(), night: true }));
    const field = (await screen.findByLabelText(
      'Mittagessen um 00:30, Nacht auf Fr., Uhrzeit ändern',
    )) as HTMLInputElement;
    expect(field.type).toBe('time');
    expect(field.value).toBe('00:30');
    expect(field.closest('label')!.parentElement!.textContent).toBe('00:30Fr.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a changed time is saved once when the field is left, marked as set by hand, with undo', async () => {
    const undo = vi.spyOn(notify, 'undo');
    renderCard(meal());
    const field = (await screen.findByLabelText(/Uhrzeit ändern/)) as HTMLInputElement;
    act(() => field.focus());
    // Turning the wheel or typing changes the field: nothing is written yet.
    fireEvent.change(field, { target: { value: '13:00' } });
    fireEvent.change(field, { target: { value: '13:05' } });
    expect(screen.getByText('13:05')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(await stored()).toBeUndefined();
    act(() => field.blur());
    await waitFor(async () =>
      expect(await stored()).toMatchObject({
        eatenAt: new Date(2026, 10, 19, 13, 5).getTime(),
        timeEdited: true,
        bolus: null,
      }),
    );
    expect(undo).toHaveBeenCalledTimes(1);
    expect(undo.mock.calls[0]![0]).toBe('„Mittagessen“ auf 13:05 geändert');
    expect(screen.queryByRole('dialog')).toBeNull();

    // "Rückgängig" brings back the old time and the old `timeEdited`.
    undo.mock.calls[0]![1]();
    await waitFor(async () =>
      expect(await stored()).toMatchObject({
        eatenAt: new Date(2026, 10, 19, 12, 35).getTime(),
        timeEdited: false,
      }),
    );
  });

  it('Enter saves like leaving the field', async () => {
    const undo = vi.spyOn(notify, 'undo');
    renderCard(meal());
    const field = (await screen.findByLabelText(/Uhrzeit ändern/)) as HTMLInputElement;
    act(() => field.focus());
    fireEvent.change(field, { target: { value: '14:10' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(undo).toHaveBeenCalledTimes(1));
    expect((await stored())?.eatenAt).toBe(new Date(2026, 10, 19, 14, 10).getTime());
  });

  it('an unchanged time saves nothing and shows no toast, also with seconds in the stored time', async () => {
    const undo = vi.spyOn(notify, 'undo');
    // The time of the first entry: never a whole minute.
    renderCard(meal({ eatenAt: new Date(2026, 10, 19, 12, 35, 27, 431).getTime() }));
    const field = (await screen.findByLabelText(/Uhrzeit ändern/)) as HTMLInputElement;
    act(() => field.focus());
    act(() => field.blur());
    // Turned away and back before the picker closed.
    await pickTime(/Uhrzeit ändern/, '12:35');
    await new Promise((r) => setTimeout(r, 20));
    expect(await stored()).toBeUndefined();
    expect(undo).not.toHaveBeenCalled();
  });

  it('Escape takes the typed time back and saves nothing', async () => {
    const undo = vi.spyOn(notify, 'undo');
    renderCard(meal());
    const field = (await screen.findByLabelText(/Uhrzeit ändern/)) as HTMLInputElement;
    act(() => field.focus());
    fireEvent.change(field, { target: { value: '18:00' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    await new Promise((r) => setTimeout(r, 20));
    expect(field.value).toBe('12:35');
    expect(await stored()).toBeUndefined();
    expect(undo).not.toHaveBeenCalled();
  });

  it('only a time before the day start asks for the night, and saves on the choice', async () => {
    const undo = vi.spyOn(notify, 'undo');
    renderCard(meal());
    // 05:35 is the meal's own day: saved at once, no question.
    await pickTime(/Uhrzeit ändern/, '05:35');
    await waitFor(() => expect(undo).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();

    await pickTime(/Uhrzeit ändern/, '00:35');
    const dialog = await screen.findByRole('dialog', { name: 'Mittagessen um 00:35' });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(within(dialog).queryByRole('button', { name: 'Änderungen übernehmen' })).toBeNull();
    expect(within(dialog).getByRole('radio', { name: 'Do., 19. Nov.' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Nacht auf Fr.' }));
    // The question closes at once; the save (and its toast) follow.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(undo).toHaveBeenCalledTimes(2));
    expect((await stored())?.eatenAt).toBe(new Date(2026, 10, 20, 0, 35).getTime());
  });

  it('the night question: the day keeps the meal on its date, "Abbrechen" saves nothing', async () => {
    const undo = vi.spyOn(notify, 'undo');
    renderCard(meal());
    await pickTime(/Uhrzeit ändern/, '01:10');
    let dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await stored()).toBeUndefined();
    expect(undo).not.toHaveBeenCalled();

    await pickTime(/Uhrzeit ändern/, '01:10');
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Do., 19. Nov.' }));
    await waitFor(async () =>
      expect(await stored()).toMatchObject({
        eatenAt: new Date(2026, 10, 19, 1, 10).getTime(),
        timeEdited: true,
      }),
    );
  });

  it('the time of a meal of waiting analyses only cannot be changed', async () => {
    const waiting = { localId: 1 } as unknown as AiQueueItem;
    renderCard(meal({ entries: [], pending: [waiting] }));
    expect(await screen.findByText('12:35')).toBeTruthy();
    expect(screen.queryByLabelText(/Uhrzeit ändern/)).toBeNull();
  });

  it('"Mahlzeit hinzufügen" starts a new meal', async () => {
    renderInRouter(<AddMealLink date={DATE} next={{ name: 'Abendessen', slot: 2 }} />);
    const link = await screen.findByRole('link', { name: 'Mahlzeit hinzufügen' });
    expect(link.getAttribute('href')).toContain('dm=new');
  });
});

describe('TotalAmount', () => {
  afterEach(() => {
    cleanup();
  });

  function Harness({ onCommit }: { onCommit: (f: number) => void }) {
    const [scale, setScale] = useState(1);
    return (
      <TotalAmount
        id="t-scale"
        scale={scale}
        baseGrams={640}
        label="Gegessen gesamt"
        onCommit={(f) => {
          setScale(f);
          onCommit(f);
        }}
      />
    );
  }

  it('typed grams set any factor and the percentage shows it', () => {
    const onCommit = vi.fn();
    render(<Harness onCommit={onCommit} />);
    const field = screen.getByLabelText('Gegessen gesamt');
    expect((field as HTMLInputElement).value).toBe('640');
    fireEvent.change(field, { target: { value: '120' } });
    expect(onCommit).toHaveBeenLastCalledWith(0.1875);
    expect(screen.getByText('19 %', { selector: 'output' })).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('refuses more than 9 999 g and follows the quick factors', () => {
    const onCommit = vi.fn();
    render(<Harness onCommit={onCommit} />);
    const field = screen.getByLabelText('Gegessen gesamt') as HTMLInputElement;
    fireEvent.change(field, { target: { value: '10000' } });
    fireEvent.blur(field);
    expect(screen.getByText('Höchstens 9.999 g')).toBeTruthy();
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: fmtPercent(0.5) }));
    expect(onCommit).toHaveBeenLastCalledWith(0.5);
    expect(field.value).toBe('320');
    expect(screen.queryByText('Höchstens 9.999 g')).toBeNull();
  });
});

describe('TeufelIcon', () => {
  it('names its drawing and hands the file to the mask in double quotes', () => {
    const { container } = render(<TeufelIcon name="auge-1" className="size-7" />);
    const icon = container.querySelector('[data-teufel-icon]') as HTMLElement;
    expect(icon.dataset.teufelIcon).toBe('auge-1');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.className).toContain('teufel-icon');
    expect(icon.style.getPropertyValue('--teufel-src')).toMatch(/^url\(".*auge-1.*"\)$/);
  });
});
