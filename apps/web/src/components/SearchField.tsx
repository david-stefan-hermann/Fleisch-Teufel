import { useId } from 'react';
import { IconSearch } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Searching a list: a search field with a magnifier, no autocorrect, the keyboard's search key. Goes
 * into the page's `headerExtra` (design system E13). Its name is a real, visually hidden `Label`: Safari's
 * autofill reads a label, not an `aria-label`.
 */
export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
  className,
}: {
  /** The accessible name ("Lebensmittel suchen"). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('relative', className)}>
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <IconSearch
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id={id}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}
