import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Numbered steps the system makes a person do by hand (plan K17): the iOS shortcut, HC Webhook, adding
 * the app to the home screen. Each step has a title in 14 px and an optional grey detail; in a card
 * the list keeps the card's padding (numbers in the left margin).
 */
export function StepList({
  steps,
  className,
}: {
  steps: readonly { title: ReactNode; detail?: ReactNode }[];
  className?: string;
}) {
  return (
    // No grid on the items: a grid list item loses its number, hence the margin between items.
    <ol
      className={cn(
        'list-decimal pr-4 pb-4 pl-9 text-sm marker:text-muted-foreground [&>li+li]:mt-2.5',
        className,
      )}
    >
      {steps.map((s, i) => (
        <li key={i} className="pl-1">
          <span className="block font-medium">{s.title}</span>
          {s.detail && (
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{s.detail}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** A literal value inside a step or a sentence (a header name, a field name, a date format), selectable for copying. */
export function InlineCode({ children }: { children: string }) {
  return (
    <code className="rounded-md bg-muted px-1 py-px font-mono text-xs text-foreground select-all">
      {children}
    </code>
  );
}
