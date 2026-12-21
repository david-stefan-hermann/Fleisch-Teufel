import { weightOn, type ProgressPhoto } from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { IconBack, IconClose, IconDelete, IconDownload, IconForward, IconShare } from '@/components/icons';
import { useEffect, useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { Button } from '@/components/ui/button';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { downloadBlob, shareOrDownloadFile } from '@/features/reports/export';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { InlineTarget } from '@/components/tappable';
import { fmt0, fmtBytes, fmtDate, fmtPhotoWhen, fmtWeekdayShort, NO_VALUE } from '@/lib/format';
import { useSavedStates } from '../photos/hooks';
import { SavedBadge } from '../photos/parts';
import { PhotoTimeDialog } from '../photos/PhotoTimeDialog';
import { ProgressImage } from '../photos/ProgressImage';
import { photoFile } from '../photos/share';
import { kg2 } from './parts';
import type { VerlaufData } from './useVerlaufData';
import { PhotoButton } from '@/components/PhotoButton';

/** Outline buttons on the dark area. */
const darkOutline =
  'border-photo-surface-2 bg-transparent text-on-photo hover:bg-photo-surface hover:text-on-photo dark:bg-transparent';

/**
 * E: one photo big on a dark area in place of the page's content (search param `foto`, pushed: back closes
 * it). Arrows and arrow keys step through `list`, Esc closes, the film strip jumps; on the right its day
 * (tap: day and time), its data and the actions (share, download; the red trash at the top deletes with
 * undo and moves on to the next photo). On a narrow window the panel stands under the photo.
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
  const { run, busy, active } = useSubmitting();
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
    notify.undo('Foto gelöscht', () => void restorePhotos(db, [id]));
    const after = next ?? prev;
    if (after) show(after);
    else close();
  }

  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg bg-photo-bg text-on-photo lg:h-[calc(100dvh-var(--safe-top)-9.5rem)] lg:min-h-112 lg:grid-cols-[minmax(0,1fr)_20rem]"
      data-testid="lightbox"
      role="region"
      aria-label="Großansicht"
    >
      <div className="relative flex min-h-0 flex-col p-4">
        <div className="relative h-[60dvh] min-h-0 lg:h-auto lg:flex-1">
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
              variant="on-photo"
              size="icon-xl"
              className="absolute top-1/2 left-2 -translate-y-1/2"
              aria-label="Vorheriges Foto"
              onClick={() => show(prev)}
            >
              <IconBack className="size-6" aria-hidden />
            </Button>
          )}
          {next && (
            <Button
              variant="on-photo"
              size="icon-xl"
              className="absolute top-1/2 right-2 -translate-y-1/2"
              aria-label="Nächstes Foto"
              onClick={() => show(next)}
            >
              <IconForward className="size-6" aria-hidden />
            </Button>
          )}
        </div>
        <FilmStrip list={list} index={index} onPick={show} />
      </div>
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain border-t border-photo-surface-2 bg-photo-surface p-4 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-1.5">
          <h2 className="tabular min-w-0 text-lg font-semibold">
            <InlineTarget
              onPhoto
              onClick={() => setTimeOpen(true)}
              aria-label={`Tag und Uhrzeit: ${fmtPhotoWhen(photo)}`}
            >
              {fmtWeekdayShort(photo.date)} {fmtDate(photo.date)}
            </InlineTarget>
          </h2>
          {/* gap-1: the head icons' gap (as `Section`, `Page` and `DialogHeader`). */}
          <span className="flex shrink-0 items-center gap-1">
            {/* The trash is red everywhere; on the dark panel in the dark theme's red (`--on-photo-destructive`),
                the light theme's red reaches only 2.8:1 here. */}
            <Button
              variant="on-photo-destructive"
              size="icon"
              aria-label="Löschen"
              disabled={busy}
              busy={active === 'delete'}
              onClick={() => void run(remove, 'delete')}
            >
              <IconDelete className="size-5" aria-hidden />
            </Button>
            <Button variant="on-photo" size="icon" aria-label="Schließen" onClick={close}>
              <IconClose className="size-5" aria-hidden />
            </Button>
          </span>
        </div>
        <KeyValueList dense onPhoto>
          <KeyValueRow label="Uhrzeit" value={photo.takenAt.slice(11, 16)} />
          <KeyValueRow label="Pose" value={photo.pose ?? NO_VALUE} />
          <KeyValueRow label="Gewicht" value={weighed !== undefined ? kg2(weighed) : NO_VALUE} />
          <KeyValueRow label="Trend" value={trend !== undefined ? kg2(trend) : NO_VALUE} />
          <KeyValueRow
            label="Größe"
            value={`${fmt0(photo.width)} × ${fmt0(photo.height)} · ${fmtBytes(photo.bytes)}`}
          />
        </KeyValueList>
        {saved?.get(photo.id) && <SavedBadge className="self-start" />}
        {/* The same order as on the photo page. */}
        <div className="mt-1 grid gap-2">
          <Button
            variant="outline"
            className={darkOutline}
            disabled={busy}
            busy={active === 'share'}
            onClick={() =>
              void run(async () => void (await shareOrDownloadFile(await photoFile(db, photo))), 'share')
            }
          >
            <IconShare aria-hidden />
            Teilen
          </Button>
          <Button
            variant="outline"
            className={darkOutline}
            disabled={busy}
            busy={active === 'download'}
            onClick={() =>
              void run(async () => {
                const file = await photoFile(db, photo);
                downloadBlob(file.name, file);
              }, 'download')
            }
          >
            <IconDownload aria-hidden />
            Herunterladen
          </Button>
        </div>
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
    // Centred while the frames fit, scrolling sideways when they do not (`ms-auto`/`me-auto`).
    <ul
      className="mt-2 flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain p-1 [&>li:first-child]:ms-auto [&>li:last-child]:me-auto"
      aria-label="Filmstreifen"
    >
      {shown.map((p, k) => {
        const current = start + k === index;
        return (
          <li key={p.id}>
            <PhotoButton
              aria-label={`Foto vom ${fmtDate(p.date)}`}
              state="current"
              selected={current}
              onPhoto
              onClick={() => onPick(p)}
            >
              <ProgressImage photo={p} size="thumb" alt="" className="h-15 w-11" />
            </PhotoButton>
          </li>
        );
      })}
    </ul>
  );
}
