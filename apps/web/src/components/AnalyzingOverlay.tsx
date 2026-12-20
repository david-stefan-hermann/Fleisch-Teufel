import { cn } from '@/lib/utils';
import { IconAi } from '@/components/icons';

const PHOTO_STEPS = ['Erkenne Lebensmittel', 'Schätze die Mengen', 'Suche Nährwerte heraus'] as const;

/**
 * Shown over a photo while Claude looks at it (meal photo, food label); pure CSS animation (see
 * `.ai-*` in index.css). The three steps cycle; they only set the mood, the call has no progress.
 */
export function AnalyzingOverlay({
  title = 'Analysiere Foto…',
  steps = PHOTO_STEPS,
  box = false,
  dense = false,
}: {
  title?: string;
  steps?: readonly [string, string, string];
  /** No photo to lie on (a typed description): the overlay brings its own 112 px box. */
  box?: boolean;
  /** Internal: the box's light `muted` ground needs a darker scrim for white text (4.5:1). */
  dense?: boolean;
}) {
  if (box)
    return (
      <div className="relative h-28 overflow-hidden rounded-lg border border-border/70 bg-muted">
        <AnalyzingOverlay title={title} steps={steps} dense />
      </div>
    );
  return (
    <div
      role="status"
      className={cn(
        'absolute inset-0 grid place-items-center overflow-hidden rounded-lg text-on-photo',
        dense ? 'bg-scrim/60' : 'bg-scrim/50',
      )}
    >
      <div className="ai-scan" aria-hidden />
      <div className="relative flex flex-col items-center gap-2 px-4 text-center">
        <IconAi className="ai-pulse size-8" aria-hidden />
        <div className="text-lg font-semibold">{title}</div>
        {/* The steps only set the mood: the status reads the title alone, not three steps at once. */}
        <div className="ai-steps relative h-5 w-64 text-sm" aria-hidden>
          {steps.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
