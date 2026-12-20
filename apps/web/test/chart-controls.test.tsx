import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChartButton, ChartSlider } from '@/components/ChartControls';

/** Findings M10 and N20 of the design system review (bausteine-pruefung.md). */

afterEach(cleanup);

function renderChart() {
  const onKeyDown = vi.fn();
  const onPointerDown = vi.fn();
  const onClick = vi.fn();
  const onPress = vi.fn();
  render(
    <ChartSlider
      label="Tag im Diagramm"
      min={0}
      max={6}
      now={3}
      valueText="Tag 4 von 7"
      viewBox="0 0 300 72"
      data-testid="chart"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onClick={onClick}
      controls={
        <ChartButton label="Foto vom 3.12." onPress={onPress}>
          <rect x={128} y={2} width={44} height={44} />
        </ChartButton>
      }
    >
      <text x={10} y={60}>
        heute
      </text>
    </ChartSlider>,
  );
  return { onKeyDown, onPointerDown, onClick, onPress };
}

describe('ChartSlider (M10)', () => {
  it('keeps the photo buttons out of the slider, whose children are presentational', () => {
    renderChart();
    const slider = screen.getByRole('slider', { name: 'Tag im Diagramm' });
    const button = screen.getByRole('button', { name: 'Foto vom 3.12.' });
    expect(slider.contains(button)).toBe(false);
    expect(slider.closest('[role=slider]')).toBe(slider);
    expect(button.closest('[role=slider]')).toBeNull();
  });

  it('says it is a slider: no role description over it', () => {
    renderChart();
    const slider = screen.getByRole('slider', { name: 'Tag im Diagramm' });
    expect(slider.hasAttribute('aria-roledescription')).toBe(false);
    expect(document.querySelector('[aria-roledescription]')).toBeNull();
    expect(slider.getAttribute('aria-valuenow')).toBe('3');
    expect(slider.getAttribute('aria-valuetext')).toBe('Tag 4 von 7');
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(screen.getByTestId('chart')).toBe(slider);
  });

  it('hides the drawing, not the controls, from assistive technology', () => {
    renderChart();
    expect(screen.getByText('heute').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Foto vom 3.12.' }).closest('[aria-hidden="true"]')).toBeNull();
  });

  it('keeps keys and pointer on the chart: the focused slider and the photos reach its handlers', () => {
    const { onKeyDown, onPointerDown, onClick, onPress } = renderChart();
    const slider = screen.getByRole('slider', { name: 'Tag im Diagramm' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(slider);
    expect(onPointerDown).toHaveBeenCalledTimes(1);

    const button = screen.getByRole('button', { name: 'Foto vom 3.12.' });
    // Hovering and pressing over a photo still reach the chart (hover shows its day).
    fireEvent.pointerDown(button);
    expect(onPointerDown).toHaveBeenCalledTimes(2);
    // Arrow keys on a focused photo move the day, Enter opens the photo only.
    fireEvent.keyDown(button, { key: 'ArrowRight' });
    expect(onKeyDown).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(2);
    // Its click opens the photo, never holds a day.
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Chart table (N20)', () => {
  it('says in its caption when it holds only the newest days', async () => {
    // uPlot reads the pixel ratio when it loads.
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const { tableCaption, TABLE_DAYS } = await import('@/components/Chart');
    expect(tableCaption('Gewicht', 30)).toBe('Gewicht');
    expect(tableCaption('Gewicht', TABLE_DAYS)).toBe('Gewicht');
    expect(tableCaption('Gewicht', 240)).toBe('Gewicht, Tabelle der letzten 60 von 240 Tagen');
  });
});
