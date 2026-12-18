import type { ReactNode } from 'react';

/** Legend parts of the hand drawn SVG charts (`ForecastChart`, the history view): one row is swatch, label, value. */
export function LegendRow({
  swatch,
  label,
  children,
}: {
  swatch: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <>
      <dt className="flex items-center gap-1.5 text-muted-foreground">
        {swatch}
        {label}
      </dt>
      <dd className="font-semibold">{children}</dd>
    </>
  );
}

export function Line({ color, thick }: { color: string; thick?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block w-3.5 rounded-full ${thick ? 'h-[3px]' : 'h-0.5'}`}
      style={{ background: color }}
    />
  );
}

export function Dash({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block w-3.5 border-t-2 border-dashed"
      style={{ borderColor: color }}
    />
  );
}

export function Dot() {
  return (
    <span
      aria-hidden
      className="mx-[3px] inline-block size-2 rounded-full border-2 border-muted-foreground"
    />
  );
}

export function Band({ opacity, color = 'var(--forecast)' }: { opacity: number; color?: string }) {
  return (
    <span
      aria-hidden
      className="inline-block h-2.5 w-3.5 rounded-sm"
      style={{ background: color, opacity }}
    />
  );
}
