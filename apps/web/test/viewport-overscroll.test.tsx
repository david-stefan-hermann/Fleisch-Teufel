import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dialog, DialogBody, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { scrollIntoBody, viewportVars } from '@/hooks/useVisualViewport';

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

/** The declarations of the first rule for `selector` inside `@layer base`. */
function baseRule(selector: string): string {
  const base = css.slice(css.indexOf('@layer base'));
  const match = new RegExp(`\\n  ${selector} \\{([^}]*)\\}`).exec(base);
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1]!;
}

describe('no rubber band of the page', () => {
  it('sets overscroll-behavior on the root element, where the viewport reads it', () => {
    expect(baseRule('html')).toMatch(/overscroll-behavior:\s*none;/);
  });

  it('stops both axes on body too', () => {
    expect(baseRule('body')).toMatch(/overscroll-behavior:\s*none;/);
  });
});

describe('viewportVars', () => {
  it('writes the first values, rounded to whole pixels', () => {
    expect(viewportVars(null, { height: 844.4, offsetTop: 0.3 })).toEqual({ vvh: 844, vvt: 0 });
  });

  it('writes nothing while height and offset move by one pixel or less', () => {
    const prev = { vvh: 500, vvt: 120 };
    expect(viewportVars(prev, { height: 500.6, offsetTop: 120 })).toBeNull();
    expect(viewportVars(prev, { height: 499, offsetTop: 121 })).toBeNull();
  });

  it('writes again once one of them moved by more than a pixel', () => {
    const prev = { vvh: 500, vvt: 120 };
    expect(viewportVars(prev, { height: 500, offsetTop: 122 })).toEqual({ vvh: 500, vvt: 122 });
    expect(viewportVars(prev, { height: 844, offsetTop: 120 })).toEqual({ vvh: 844, vvt: 120 });
  });

  it('never writes a negative offset (iOS reports one while it bounces)', () => {
    expect(viewportVars(null, { height: 600, offsetTop: -12 })).toEqual({ vvh: 600, vvt: 0 });
  });
});

describe('scrollIntoBody', () => {
  const body = { top: 100, bottom: 400 };
  it('leaves a visible field alone', () => {
    expect(scrollIntoBody(body, { top: 200, bottom: 260 })).toBe(0);
  });
  it('scrolls down by what the field sticks out below', () => {
    expect(scrollIntoBody(body, { top: 380, bottom: 440 })).toBe(40);
  });
  it('scrolls up for a field above the top', () => {
    expect(scrollIntoBody(body, { top: 80, bottom: 140 })).toBe(-20);
  });
  it('shows the top of a field taller than the body', () => {
    expect(scrollIntoBody(body, { top: 150, bottom: 600 })).toBe(50);
  });
});

describe('dialog keeps still', () => {
  it('has no transition on its position (duration-200 alone would animate top and max-height)', () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Gewicht eintragen</DialogTitle>
          <DialogBody data-testid="body">
            <input aria-label="Genauer Wert" />
          </DialogBody>
        </DialogContent>
      </Dialog>,
    );
    const cls = screen.getByRole('dialog').className.split(' ');
    expect(cls).toContain('transition-none');
    expect(screen.getByTestId('body').className.split(' ')).toContain('overscroll-contain');
  });
});
