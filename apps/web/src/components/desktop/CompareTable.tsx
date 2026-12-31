import type { ReactNode } from 'react';
import { RowTitle } from '@/components/RowTitle';
import { NO_VALUE } from '@/lib/format';

export interface CompareColumn {
  key: string;
  name: string;
  /** Under the name: the amount the numbers are for. */
  detail: string;
  /** Below that, a small picture of the thing (its energy split). */
  extra?: ReactNode;
}

export interface CompareLine {
  key: string;
  label: string;
  /** One value per column. */
  values: readonly (number | null)[];
  format: (v: number) => string;
  /** Colour of the bars (`var(--protein)`), else the neutral one. */
  color?: string;
}

/**
 * A few things side by side, one value per line and thing, each with a bar that measures itself at the highest value of
 * its line. A line nobody has a value for is left out; `foot`: lines of text only, without bars.
 */
export function CompareTable({
  columns,
  lines,
  foot = [],
}: {
  columns: readonly CompareColumn[];
  lines: readonly CompareLine[];
  foot?: readonly { label: string; cells: readonly string[] }[];
}) {
  return (
    <table className="tabular w-full table-fixed text-sm">
      <colgroup>
        <col className="w-44" />
        {columns.map((c) => (
          <col key={c.key} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <td />
          {columns.map((c) => (
            <th key={c.key} scope="col" className="px-3 pb-2 text-left align-top font-normal">
              <RowTitle text={c.name} lines className="font-semibold" />
              <span className="block text-xs text-muted-foreground">{c.detail}</span>
              {c.extra}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => {
          if (line.values.every((v) => v === null)) return null;
          const max = Math.max(0, ...line.values.map((v) => v ?? 0));
          return (
            <tr key={line.key} className="[&>*]:border-t [&>*]:border-border/70">
              <th scope="row" className="py-1.5 text-left font-normal text-muted-foreground">
                {line.label}
              </th>
              {line.values.map((v, i) => (
                <td key={columns[i]!.key} className="px-3 py-1.5">
                  <span className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-right font-medium">
                      {v === null ? NO_VALUE : line.format(v)}
                    </span>
                    <span className="h-1.5 min-w-0 flex-1" aria-hidden>
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${max > 0 ? ((v ?? 0) / max) * 100 : 0}%`,
                          backgroundColor: line.color ?? 'var(--bar-neutral)',
                        }}
                      />
                    </span>
                  </span>
                </td>
              ))}
            </tr>
          );
        })}
        {foot.map((f) => (
          <tr key={f.label} className="[&>*]:border-t [&>*]:border-border/70">
            <th scope="row" className="py-1.5 text-left font-normal text-muted-foreground">
              {f.label}
            </th>
            {f.cells.map((cell, i) => (
              <td key={columns[i]!.key} className="px-3 py-1.5">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
