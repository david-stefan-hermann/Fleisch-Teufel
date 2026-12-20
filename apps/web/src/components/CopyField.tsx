import { useId, useRef, type ReactNode } from 'react';
import { IconCopy } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/copyText';
import { notify } from '@/lib/notify';

/**
 * A value the person copies into another app (plan K17: the steps token, the import address): its label
 * above, the value in the look of a field (monospace, selectable, wraps anywhere) and "Kopieren" next to
 * it. Copying says so in a toast ("<label> kopiert"); where the browser allows no copying (plain http
 * without the Clipboard API and without the copy command) the value is selected for copying by hand and
 * the toast says that copying failed.
 */
export function CopyField({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  const id = useId();
  const code = useRef<HTMLElement>(null);
  async function copy() {
    if (await copyText(value)) {
      notify.success(`${label} kopiert`);
      return;
    }
    const el = code.current;
    const selection = typeof window !== 'undefined' ? window.getSelection() : null;
    if (el && selection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    notify.error('Kopieren nicht möglich');
  }
  return (
    <div className="grid gap-1.5" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="text-sm leading-none font-medium">
        {label}
      </span>
      <div className="flex items-center gap-2 rounded-md border border-input bg-input-fill/30 py-1.5 pr-1.5 pl-3">
        <code ref={code} className="min-w-0 flex-1 font-mono text-sm leading-snug break-all select-all">
          {value}
        </code>
        <Button variant="outline" onClick={() => void copy()} aria-label={`${label} kopieren`}>
          <IconCopy aria-hidden />
          Kopieren
        </Button>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
