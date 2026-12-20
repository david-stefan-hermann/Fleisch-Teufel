import { afterEach, describe, expect, it } from 'vitest';
import { findSliderValueViolations } from '../e2e/tapTargets';

/** The in-page slider check of the gallery spec (`e2e/tapTargets.ts`) on hand-made sliders. */

afterEach(() => {
  document.body.innerHTML = '';
});

describe('slider values', () => {
  it('accepts a slider whose value lies in its range, ends included', () => {
    document.body.innerHTML = `
      <div role="slider" aria-label="a" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0"></div>
      <div role="slider" aria-label="b" aria-valuemin="0" aria-valuemax="6" aria-valuenow="6"></div>
      <input type="range" min="0" max="10" value="4" />`;
    expect(findSliderValueViolations(null)).toEqual([]);
  });

  it('reports a value outside the range, a missing value and min above max', () => {
    document.body.innerHTML = `
      <div role="slider" aria-label="Menge" aria-valuemin="5" aria-valuemax="1000" aria-valuenow="1200"></div>
      <div role="slider" aria-label="Tag" aria-valuemin="0" aria-valuemax="6"></div>
      <div role="slider" aria-label="Kaputt" aria-valuemin="9" aria-valuemax="1" aria-valuenow="5"></div>`;
    expect(findSliderValueViolations(null)).toEqual([
      'slider "Menge": valuenow 1200 outside 5 to 1000',
      'slider "Tag": valuenow NaN, valuemin 0, valuemax 6 (not a number)',
      'slider "Kaputt": valuemin 9 above valuemax 1',
    ]);
  });

  it('skips sliders under hidden or inert and looks only inside `within`', () => {
    document.body.innerHTML = `
      <div hidden><div role="slider" aria-valuenow="9" aria-valuemin="0" aria-valuemax="1"></div></div>
      <div inert><div role="slider" aria-valuenow="9" aria-valuemin="0" aria-valuemax="1"></div></div>
      <div id="out"><div role="slider" aria-label="x" aria-valuenow="9" aria-valuemin="0" aria-valuemax="1"></div></div>
      <div id="in"><div role="slider" aria-label="y" aria-valuenow="1" aria-valuemin="0" aria-valuemax="1"></div></div>`;
    expect(findSliderValueViolations('#in')).toEqual([]);
    expect(findSliderValueViolations(null)).toEqual(['slider "x": valuenow 9 outside 0 to 1']);
  });
});
