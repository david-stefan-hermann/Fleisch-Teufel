import * as React from 'react';
import { autofillName } from '@/lib/autofill';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      name={autofillName(props.autoComplete)}
      data-slot="input"
      className={cn(
        'h-11 w-full select-text min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input-fill/30',
        'focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring',
        // WebKit since late 2026 (Playwright build 2405; Safari on the Mac) focuses the day, month or hour inside these fields: the input itself
        // then matches `:focus-within`, never `:focus-visible`.
        (type === 'date' || type === 'time') &&
          'focus-within:border-focus-ring focus-within:ring-[3px] focus-within:ring-focus-ring',
        'aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
