import { IconSearch } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Searching a list: a search field with a magnifier, no autocorrect, the keyboard's search key. Goes
 * into the page's `headerExtra` (design system E13).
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
  return (
    <div className={cn('relative', className)}>
      <IconSearch
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}
