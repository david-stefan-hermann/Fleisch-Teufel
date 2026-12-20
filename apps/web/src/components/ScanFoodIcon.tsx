import { IconFood, IconScanFrame } from '@/components/icons';
import { cn } from '@/lib/utils';

/**
 * Cutlery inside scan-frame corners: one icon for "Essen eintragen" (camera, barcode and search);
 * the frame says scan, the cutlery says food. Lucide has no combined glyph.
 */
export function ScanFoodIcon({ className }: { className?: string }) {
  return (
    <span className={cn('relative inline-grid size-8 shrink-0 place-items-center', className)} aria-hidden>
      <IconScanFrame className="size-full!" strokeWidth={1.75} />
      {/* Important: a container that sizes every svg (`ActionTile`'s `[&_svg]:size-8`) must not blow the
          cutlery up to the frame's size. */}
      <IconFood className="absolute size-[52%]!" strokeWidth={2.25} />
    </span>
  );
}
