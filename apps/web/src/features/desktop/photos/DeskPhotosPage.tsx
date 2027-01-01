import { photoDays, trendOn, type ProgressPhoto } from '@ft/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { FillCard } from '@/components/desktop/FillCard';
import { usePeriod } from '@/components/desktop/period';
import { pickState, usePick } from '@/components/desktop/pick';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { SizeSlider } from '@/components/desktop/SizeSlider';
import { IconCompare, IconDate, IconDownload, IconSelect } from '@/components/icons';
import { ListHeading } from '@/components/Page';
import { PhotoBadge } from '@/components/PhotoBadge';
import { PhotoButton } from '@/components/PhotoButton';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { currentUpload, subscribeUploading } from '@/db/progressMedia';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { useProgressPhotos, useSavedStates } from '@/features/progress/photos/hooks';
import { AddPhotosButton } from '@/features/progress/photos/parts';
import { PhotoTimeDialog } from '@/features/progress/photos/PhotoTimeDialog';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { photoFile } from '@/features/progress/photos/share';
import { useUploadTally } from '@/features/progress/photos/tally';
import { downloadBlob } from '@/features/reports/export';
import { useSubmitting } from '@/hooks/useSubmitting';
import { useStored } from '@/lib/deskStore';
import { fmt0, fmt1, fmtDate, fmtPhotoWhen, fmtWeekdayShort } from '@/lib/format';
import { notify } from '@/lib/notify';
import { DeskGate } from '../data/deskData';
import { PhotoWindow } from '../shared/PhotoWindow';
import { NoPhotos, PhotoDrop, PoseChoice, usePhotoData, usePose, type PhotoData } from './parts';
import { ofPose, ratioOf } from './series';
import { photoPair, photoPose, photoView, refOf } from './state';

/** Every photo as JPEG in one ZIP, straight from the server. */
const ARCHIVE_PATH = '/api/progress-media/archive.zip';
const photosText = (n: number) => `${fmt0(n)} ${n === 1 ? 'Foto' : 'Fotos'}`;

/**
 * "Alle Fotos" (`/progress/photos` on a computer): every progress photo by day, newest first, all equally high. A click
 * opens a photo big, holding, Ctrl and Shift mark. Head and filter stay, only the photos scroll.
 */
export function DeskPhotosPage() {
  // A new photo has no pose: a filter would hide it.
  const showAll = () => photoPose.set(null);
  return (
    <DesktopPage
      title="Alle Fotos"
      actions={
        <>
          <Button variant="outline" asChild>
            <Link to="/photos">
              <IconCompare aria-hidden />
              Vergleich
            </Link>
          </Button>
          <AddPhotosButton stay onPick={showAll} />
        </>
      }
    >
      <PhotoDrop onPick={showAll} />
      <DeskGate>
        <Content />
      </DeskGate>
    </DesktopPage>
  );
}

function Content() {
  const data = usePhotoData();
  const photos = useProgressPhotos();
  const { pose, poses } = usePose(photos ?? []);
  const list = useMemo(() => ofPose(photos ?? [], pose), [photos, pose]);
  const [shown, setShown] = useState<string | null>(null);
  if (!photos) return null;
  return (
    <>
      <Grid data={data} photos={photos} list={list} pose={pose} poses={poses} onOpen={setShown} />
      <PhotoWindow data={data} photos={photos} list={list} shown={shown} onShow={setShown} />
    </>
  );
}

function Grid({
  data,
  photos,
  list,
  pose,
  poses,
  onOpen,
}: {
  data: PhotoData;
  photos: readonly ProgressPhoto[];
  list: readonly ProgressPhoto[];
  pose: string | null;
  poses: readonly string[];
  onOpen: (id: string) => void;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const { key, to } = usePeriod();
  const [size, setSize] = useStored('photos.size', 200);
  const saved = useSavedStates(photos);
  const { waiting, savedCount, total, sessionIds } = useUploadTally(photos, saved);
  const sending = useSyncExternalStore(subscribeUploading, currentUpload, () => null);
  const days = useMemo(() => photoDays([...list]), [list]);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const clear = () => setMarked(new Set());
  const [dating, setDating] = useState(false);
  const { run } = useSubmitting();
  // What the filter hides is not chosen any more.
  const chosen = list.filter((p) => marked.has(p.id));
  const pick = usePick({ selected: marked, onChange: setMarked });

  /** `focused`: the photo that had the focus; it goes on to the next one that stays, else to the one before. */
  async function remove(ids: readonly string[], focused: string | null = null) {
    const shownIds = days.flatMap((d) => d.photos.map((p) => p.id));
    const at = focused && ids.includes(focused) ? shownIds.indexOf(focused) : -1;
    const stays = (id: string) => !ids.includes(id);
    const next =
      at < 0 ? undefined : (shownIds.slice(at).find(stays) ?? shownIds.slice(0, at).findLast(stays));
    await removePhotos(db, ids);
    if (next) document.querySelector<HTMLElement>(`[data-pick="${next}"]`)?.focus();
    clear();
    notify.undo(
      ids.length === 1 ? 'Foto gelöscht' : `${ids.length} Fotos gelöscht`,
      () => void restorePhotos(db, ids),
    );
  }
  function compare() {
    const [a, b] = [...chosen].sort((x, y) => x.takenAt.localeCompare(y.takenAt)) as [
      ProgressPhoto,
      ProgressPhoto,
    ];
    photoPose.set(a.pose && a.pose === b.pose ? a.pose : null);
    photoView.set('vergleich');
    photoPair.set({ a: refOf(a), b: refOf(b), keep: `${key} ${to}` });
    void navigate({ to: '/photos' });
  }
  const download = () =>
    run(async () => {
      for (const p of chosen) {
        const file = await photoFile(db, p);
        downloadBlob(file.name, file);
      }
    });
  const downloadAll = () => {
    const link = document.createElement('a');
    link.href = ARCHIVE_PATH;
    link.download = '';
    link.click();
  };
  useGridKeys({
    remove: (focused) => {
      const ids = chosen.length ? chosen.map((p) => p.id) : focused ? [focused] : [];
      if (ids.length) void run(() => remove(ids, focused));
      return ids.length > 0;
    },
    all: () => {
      setMarked(new Set(list.map((p) => p.id)));
      return list.length > 0;
    },
  });

  return (
    <>
      <FillCard
        title={<span className="tabular">{photosText(list.length)}</span>}
        action={
          photos.length > 0 && (
            <SelectionMenu
              count={chosen.length}
              onClear={clear}
              items={[
                {
                  kind: 'view',
                  label: 'Auswahl vergleichen',
                  icon: IconCompare,
                  disabled: chosen.length !== 2,
                  note: chosen.length !== 2 ? 'Zwei Fotos' : undefined,
                  onSelect: compare,
                },
                {
                  kind: 'edit',
                  label: 'Datum ändern',
                  icon: IconDate,
                  onSelect: () => setDating(true),
                },
                { kind: 'view', label: 'Herunterladen', icon: IconDownload, onSelect: () => void download() },
                {
                  kind: 'destructive',
                  label: 'Löschen',
                  onSelect: () => void run(() => remove(chosen.map((p) => p.id))),
                },
              ]}
              tile={{
                label: 'Aktionen für alle Fotos',
                items: [
                  {
                    kind: 'view',
                    label: 'Alle auswählen',
                    icon: IconSelect,
                    onSelect: () => setMarked(new Set(list.map((p) => p.id))),
                  },
                  { kind: 'view', label: 'Alle herunterladen', icon: IconDownload, onSelect: downloadAll },
                ],
              }}
            />
          )
        }
      >
        {photos.length === 0 && waiting === 0 ? (
          <NoPhotos />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 pb-4">
              <PoseChoice poses={poses} pose={pose} />
              <p className="tabular ml-auto text-sm text-muted-foreground" aria-live="polite">
                {total > 0 && `${savedCount} von ${total} gesichert`}
              </p>
              <SizeSlider
                value={size}
                min={100}
                max={600}
                step={20}
                text={`${size} Pixel hoch`}
                onChange={setSize}
              />
            </div>
            <div
              data-pick-list=""
              data-keep-scroll="Fotos"
              className="flex min-h-0 flex-1 flex-wrap content-start gap-x-8 gap-y-5 overflow-y-auto overscroll-contain border-t border-border/70 px-4 pt-4 pb-20"
            >
              {waiting > 0 && (
                <section aria-label="Fotos werden gelesen" className="flex flex-wrap gap-3">
                  {Array.from({ length: waiting }, (_, i) => (
                    <Skeleton key={i} className="rounded-md" style={{ height: size, width: size * 0.75 }} />
                  ))}
                </section>
              )}
              {days.map((d) => {
                const kg = trendOn(data.trend, d.date);
                const day = `${fmtWeekdayShort(d.date)} ${fmtDate(d.date)}`;
                return (
                  <section key={d.date} aria-label={day} className="max-w-full min-w-0">
                    <ListHeading>
                      <span className="tabular whitespace-nowrap">
                        {day}
                        {kg !== undefined && <span className="font-normal"> · {fmt1(kg)} kg</span>}
                      </span>
                    </ListHeading>
                    <ul className="flex flex-wrap gap-3">
                      {d.photos.map((p) => {
                        const picked = marked.has(p.id);
                        const isSaved = saved?.get(p.id) === true;
                        const state = !isSaved
                          ? sending !== null && (sending === p.mediaId || sending === p.thumbId)
                            ? 'lädt hoch'
                            : saved && 'wartet'
                          : sessionIds.has(p.id) && 'Gesichert';
                        return (
                          <li key={p.id} style={{ width: size * ratioOf(p) }}>
                            <PhotoButton
                              aria-label={`Foto ${fmtPhotoWhen(p)}, ${p.pose ?? 'ohne Pose'} öffnen`}
                              zoom
                              className="relative w-full"
                              style={{ height: size }}
                              data-pick-card=""
                              {...pickState({ marked: picked })}
                              aria-pressed={picked}
                              data-pick={p.id}
                              draggable={false}
                              onPointerDown={(e) => pick.press(e, p.id)}
                              onDragStart={(e) => e.preventDefault()}
                              onClick={(e) => {
                                if (pick.click(e, p.id)) return;
                                pick.from(p.id);
                                onOpen(p.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key !== ' ') return;
                                e.preventDefault();
                                pick.toggle(p.id);
                              }}
                            >
                              <Thumb photo={p} />
                              {state && (
                                <PhotoBadge size="sm" className="absolute bottom-1.5 left-1.5">
                                  {state}
                                </PhotoBadge>
                              )}
                            </PhotoButton>
                            <p className="tabular mt-1 truncate text-xs text-muted-foreground">
                              {p.takenAt.slice(11, 16)}
                              {p.pose && ` · ${p.pose}`}
                              {p.takenAtSource === 'file' && ' · Dateidatum'}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </FillCard>
      <PhotoTimeDialog photos={chosen} open={dating} onOpenChange={setDating} onDone={clear} />
    </>
  );
}

/** The thumbnail, only once its place comes near the visible part: hundreds of photos do not load at once. */
function Thumb({ photo }: { photo: ProgressPhoto }) {
  const [near, setNear] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setNear(true),
      { rootMargin: '50%' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return (
    <span ref={ref} className="block size-full bg-muted">
      {near && <ProgressImage photo={photo} size="thumb" alt="" className="size-full" />}
    </span>
  );
}

/**
 * Delete (Backspace only on a focused photo) and Ctrl A. A key held down deletes once; they rest in fields, menus and
 * windows.
 */
function useGridKeys(actions: { remove: (focused: string | null) => boolean; all: () => boolean }) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.shiftKey) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest('input, textarea, select, [role="slider"]')) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      const focused = at?.closest<HTMLElement>('[data-pick]')?.dataset.pick ?? null;
      const mod = e.ctrlKey || e.metaKey;
      let done = false;
      if (mod && e.key.toLowerCase() === 'a') done = latest.current.all();
      else if (!mod && (e.key === 'Delete' || (e.key === 'Backspace' && focused)))
        done = latest.current.remove(focused);
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
