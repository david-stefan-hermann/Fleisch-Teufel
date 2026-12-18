import { weightOn, type ProgressPhoto } from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Clock, Download, Share, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { Button } from '@/components/ui/button';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { downloadBlob, shareOrDownloadFile } from '@/features/reports/export';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { fmt0, fmt1, fmtDate, fmtWeekdayShort, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSavedStates } from '../photos/hooks';
import { SavedBadge } from '../photos/parts';
import { PhotoTimeDialog } from '../photos/PhotoTimeDialog';
import { ProgressImage } from '../photos/ProgressImage';
import { photoFile } from '../photos/share';
import { kg2 } from './parts';
import type { VerlaufData } from './useVerlaufData';

const MB = 1024 * 1024;
/** Outline buttons on the dark area. */
const darkOutline =
  'border-neutral-700 bg-transparent text-neutral-100 hover:bg-neutral-800 hover:text-neutral-50 dark:bg-transparent';
const sizeText = (bytes: number) => (bytes < MB ? `${fmt0(bytes / 1024)} KB` : `${fmt1(bytes / MB)} MB`);

/**
 * E: one photo big on a dark area in place of the page's content (search param `foto`, pushed: back closes
 * it). Arrows and arrow keys step through `list`, Esc closes, the film strip jumps; on the right its data and
 * the actions (time, download, share, delete with undo, which moves on to the next photo).
 */
export function Lightbox({
  data,
  list,
  photo,
}: {
  data: VerlaufData;
  /** The photos to step through, old to new. */
  list: readonly ProgressPhoto[];
  photo: ProgressPhoto;
}) {
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate({ from: '/progress/verlauf' });
  const [timeOpen, setTimeOpen] = useState(false);
  const { run, busy } = useSubmitting();
  const saved = useSavedStates(useMemo(() => [photo], [photo]));
  const index = list.findIndex((p) => p.id === photo.id);
  const show = (p: ProgressPhoto | undefined) =>
    p && void navigate({ search: (s) => ({ ...s, foto: p.id }), replace: true, resetScroll: false });
  const close = () =>
    goBackOr(
      router.history,
      1,
      () => void navigate({ search: (s) => ({ ...s, foto: undefined }), replace: true, resetScroll: false }),
    );
  const prev = index > 0 ? list[index - 1] : undefined;
  const next = index >= 0 && index < list.length - 1 ? list[index + 1] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog (time) or a field has the keys.
      if (e.defaultPrevented || document.querySelector('[role=dialog]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role=slider]')) return;
      if (e.key === 'ArrowLeft' && prev) show(prev);
      else if (e.key === 'ArrowRight' && next) show(next);
      else if (e.key === 'Escape') close();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const weighed = data.weights.find((w) => w.date === photo.date)?.kg;
  const trend = weightOn(data.trend, photo.date);

  async function remove() {
    const id = photo.id;
    await removePhotos(db, [id]);
    toast('Foto gelöscht', {
      action: { label: 'Rückgängig', onClick: () => void restorePhotos(db, [id]) },
    });
    const after = next ?? prev;
    if (after) show(after);
    else close();
  }

  return (
    <div
      className="grid h-[calc(100dvh-var(--safe-top)-6rem)] min-h-[28rem] grid-cols-[minmax(0,1fr)_20rem] overflow-hidden rounded-2xl bg-neutral-950 text-neutral-100"
      data-testid="lightbox"
      role="region"
      aria-label="Großansicht"
    >
      <div className="relative flex min-h-0 flex-col p-4">
        <div className="relative min-h-0 flex-1">
          <ProgressImage
            key={photo.id}
            photo={photo}
            size="full"
            fit="contain"
            alt={`Foto vom ${fmtDate(photo.date)}`}
            className="absolute inset-0 bg-transparent"
          />
          {prev && (
            <Button
              variant="secondary"
              size="icon"
              className="absolute top-1/2 left-2 size-12 -translate-y-1/2 rounded-full bg-neutral-800/90 text-neutral-100 hover:bg-neutral-700"
              aria-label="Vorheriges Foto"
              onClick={() => show(prev)}
            >
              <ChevronLeft className="size-6" aria-hidden />
            </Button>
          )}
          {next && (
            <Button
              variant="secondary"
              size="icon"
              className="absolute top-1/2 right-2 size-12 -translate-y-1/2 rounded-full bg-neutral-800/90 text-neutral-100 hover:bg-neutral-700"
              aria-label="Nächstes Foto"
              onClick={() => show(next)}
            >
              <ChevronRight className="size-6" aria-hidden />
            </Button>
          )}
        </div>
        <FilmStrip list={list} index={index} onPick={show} />
      </div>
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-l border-neutral-800 bg-neutral-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="tabular text-lg font-semibold">
            {fmtWeekdayShort(photo.date)} {fmtDate(photo.date)}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="-mt-1 -mr-2 text-neutral-200 hover:bg-neutral-800 hover:text-neutral-50"
            aria-label="Schließen"
            onClick={close}
          >
            <X className="size-5" aria-hidden />
          </Button>
        </div>
        <dl className="tabular grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          <dt className="text-neutral-400">Uhrzeit</dt>
          <dd className="text-right font-semibold">{photo.takenAt.slice(11, 16)}</dd>
          <dt className="text-neutral-400">Pose</dt>
          <dd className="text-right font-semibold">{photo.pose ?? NO_VALUE}</dd>
          <dt className="text-neutral-400">Gewicht</dt>
          <dd className="text-right font-semibold">{weighed !== undefined ? kg2(weighed) : NO_VALUE}</dd>
          <dt className="text-neutral-400">Trend</dt>
          <dd className="text-right font-semibold">{trend !== undefined ? kg2(trend) : NO_VALUE}</dd>
          <dt className="text-neutral-400">Größe</dt>
          <dd className="text-right font-semibold">
            {fmt0(photo.width)} × {fmt0(photo.height)} · {sizeText(photo.bytes)}
          </dd>
        </dl>
        {saved?.get(photo.id) && <SavedBadge className="self-start" />}
        <div className="mt-1 grid gap-2">
          <Button variant="outline" className={darkOutline} onClick={() => setTimeOpen(true)}>
            <Clock aria-hidden />
            Tag und Uhrzeit ändern
          </Button>
          <Button
            variant="outline"
            className={darkOutline}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const file = await photoFile(db, photo);
                downloadBlob(file.name, file);
              })
            }
          >
            <Download aria-hidden />
            Herunterladen
          </Button>
          <Button
            variant="outline"
            className={darkOutline}
            disabled={busy}
            onClick={() => void run(async () => void (await shareOrDownloadFile(await photoFile(db, photo))))}
          >
            <Share aria-hidden />
            Teilen
          </Button>
        </div>
        <Button
          variant="ghost"
          className="mt-auto text-destructive hover:bg-neutral-800 hover:text-destructive"
          disabled={busy}
          onClick={() => void run(remove)}
        >
          <Trash2 aria-hidden />
          Löschen
        </Button>
      </aside>
      <PhotoTimeDialog photos={[photo]} open={timeOpen} onOpenChange={setTimeOpen} />
    </div>
  );
}

/** The photos around the shown one (up to 15), a click jumps there. */
function FilmStrip({
  list,
  index,
  onPick,
}: {
  list: readonly ProgressPhoto[];
  index: number;
  onPick: (p: ProgressPhoto) => void;
}) {
  const start = Math.max(0, Math.min(index - 7, list.length - 15));
  const shown = list.slice(start, start + 15);
  if (shown.length < 2) return null;
  return (
    <ul className="mt-3 flex shrink-0 justify-center gap-1.5" aria-label="Filmstreifen">
      {shown.map((p, k) => {
        const current = start + k === index;
        return (
          <li key={p.id}>
            <button
              type="button"
              aria-label={`Foto vom ${fmtDate(p.date)}`}
              aria-current={current}
              onClick={() => onPick(p)}
              className={cn(
                'block overflow-hidden rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none',
                current ? 'ring-2 ring-neutral-100' : 'opacity-60 hover:opacity-100',
              )}
            >
              <ProgressImage photo={p} size="thumb" alt="" className="h-11 w-8" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
