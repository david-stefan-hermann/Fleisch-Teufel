import { photoDays, type PhotoDay, type ProgressPhoto } from '@ft/shared';
import { IconClose, IconPhoto, IconSelect } from '@/components/icons';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import { EmptyState, Page, PageMeta, Section } from '@/components/Page';
import { RowArrow, TextLink } from '@/components/tappable';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { currentUpload, subscribeUploading } from '@/db/progressMedia';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt1, fmtPhotoWhen, fmtWeekdayDot } from '@/lib/format';
import { useProgressPhotos, useSavedStates, useTrendOn } from './hooks';
import { revealItem, SavedBadge } from './parts';
import { PhotoTimeDialog } from './PhotoTimeDialog';
import { usePressSelect } from './pressSelect';
import { ProgressImage } from './ProgressImage';
import { useRevealed } from './reveal';
import { clearSessionPhotos, pickProgressPhotos, useUploadQueue } from './upload';

const countLabel = (n: number) => (n === 1 ? '1 Foto' : `${n} Fotos`);

/**
 * "Fotos": every progress photo by day (newest first) and the uploads of this session in one list.
 * Files still being read show as placeholders on top, each photo carries "wartet", its upload bar or
 * (when added in this session) "Gesichert", and "N von M gesichert" counts them while the page is
 * open. The uploads run in the sync engine, so leaving the page does not stop them.
 *
 * "Auswählen" (header) or a long press on a photo turns the rows into checkboxes (moving on while
 * pressing marks the rows passed): the chosen photos get a new day and time together ("Datum ändern",
 * `PhotoTimeDialog`) or are deleted, both with undo. Without a selection a swipe deletes one photo.
 */
export function PhotosPage() {
  const db = useDb();
  const photos = useProgressPhotos();
  const saved = useSavedStates(photos);
  const queue = useUploadQueue();
  const revealed = useRevealed();
  const uploading = useSyncExternalStore(subscribeUploading, currentUpload, () => null);
  const trendOn = useTrendOn();
  const days = useMemo(() => (photos ? photoDays(photos) : undefined), [photos]);
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [dayOpen, setDayOpen] = useState(false);
  const { run, busy } = useSubmitting();

  // Photos of this session and every one not on the server yet: what "N von M gesichert" counts.
  const uploads = useMemo(() => {
    if (!photos || !saved) return undefined;
    const added = new Set(queue.added);
    return photos.filter((p) => added.has(p.id) || saved.get(p.id) === false);
  }, [photos, saved, queue.added]);
  const savedCount = uploads?.filter((p) => saved?.get(p.id)).length ?? 0;
  const total = (uploads?.length ?? 0) + queue.waiting;
  const sessionIds = useMemo(() => new Set(queue.added), [queue.added]);

  // Leaving the page forgets the photos of this session once all of them are saved (a tap into one
  // photo and back keeps the count while uploads still run).
  const allSaved = useRef(true);
  useEffect(() => {
    allSaved.current = queue.waiting === 0 && savedCount === (uploads?.length ?? 0);
  });
  useEffect(
    () => () => {
      if (allSaved.current) clearSessionPhotos();
    },
    [],
  );

  // A photo deleted meanwhile (another device, undo) drops out of the selection by itself.
  const selected = useMemo(() => photos?.filter((p) => chosen.has(p.id)) ?? [], [photos, chosen]);

  function endSelection() {
    setSelecting(false);
    setChosen(new Set());
  }

  function toggle(ids: readonly string[], on: boolean) {
    setChosen((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function remove(ids: string[]) {
    await removePhotos(db, ids);
    notify.undo(
      ids.length === 1 ? 'Foto gelöscht' : `${ids.length} Fotos gelöscht`,
      () => void restorePhotos(db, ids),
    );
  }

  const hasPhotos = !!days && days.length > 0;

  // A long press marks a photo (and starts the selection); moving on marks the rows passed.
  const chosenNow = useRef(chosen);
  useEffect(() => {
    chosenNow.current = chosen;
  });
  const press = usePressSelect({
    onStart: (id) => {
      const on = !(selecting && chosenNow.current.has(id));
      setSelecting(true);
      toggle([id], on);
      return on;
    },
    onMark: (id, on) => toggle([id], on),
  });

  return (
    <Page
      title="Fotos"
      back="/progress"
      withTabBar={false}
      actions={
        selecting ? (
          <Button variant="ghost" size="icon" aria-label="Auswahl beenden" onClick={endSelection}>
            <IconClose aria-hidden />
          </Button>
        ) : (
          hasPhotos && (
            <HeadMenu
              label="Aktionen für Fotos"
              size="page"
              items={[
                { kind: 'view', label: 'Auswählen', icon: IconSelect, onSelect: () => setSelecting(true) },
                revealItem(revealed),
              ]}
            />
          )
        )
      }
      footer={
        selecting ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="lg"
              variant="outline"
              disabled={selected.length === 0}
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await remove(selected.map((p) => p.id));
                  endSelection();
                })
              }
            >
              Löschen
            </Button>
            <Button size="lg" disabled={selected.length === 0 || busy} onClick={() => setDayOpen(true)}>
              {selected.length > 0 ? `Datum ändern (${selected.length})` : 'Datum ändern'}
            </Button>
          </div>
        ) : (
          <Button size="lg" onClick={() => pickProgressPhotos(db)}>
            Fotos hochladen
          </Button>
        )
      }
    >
      {queue.waiting > 0 && (
        <Section>
          <ItemList label="Fotos werden gelesen">
            {Array.from({ length: queue.waiting }, (_, i) => (
              <ItemRow
                key={`waiting-${i}`}
                leading={<Skeleton className="h-16 w-12 rounded-md" />}
                title={<Skeleton className="h-4 w-32" />}
                subtitle={<Badge variant="muted">wartet</Badge>}
              />
            ))}
          </ItemList>
        </Section>
      )}
      {total > 0 && (
        <PageMeta live>
          {savedCount} von {total} gesichert
        </PageMeta>
      )}
      {days && days.length === 0 && queue.waiting === 0 && (
        <EmptyState icon={<IconPhoto />} title="Noch keine Fotos" />
      )}
      <div {...press}>
        {days?.map((day) => (
          <DaySection
            key={day.date}
            day={day}
            trend={trendOn?.(day.date)}
            selecting={selecting}
            chosen={chosen}
            onToggle={toggle}
          >
            {day.photos.map((p) => {
              const isSaved = saved?.get(p.id) === true;
              const sending = uploading !== null && (uploading === p.mediaId || uploading === p.thumbId);
              return (
                <ItemRow
                  key={p.id}
                  data-photo={p.id}
                  // No iOS link preview or text selection on the long press.
                  className="[-webkit-touch-callout:none] select-none"
                  leading={<Thumb photo={p} revealed={revealed} />}
                  title={<span className="tabular">{p.takenAt.slice(11, 16)}</span>}
                  badges={
                    <PhotoBadges
                      photo={p}
                      saved={isSaved}
                      sending={sending}
                      showSaved={sessionIds.has(p.id) || saved?.get(p.id) === false}
                    />
                  }
                  subtitle={
                    !isSaved &&
                    sending && (
                      <span
                        className="upload-bar mt-2 block w-full"
                        role="progressbar"
                        aria-label="Wird hochgeladen"
                      />
                    )
                  }
                  to={{ to: '/progress/photos/$photoId', params: { photoId: p.id } }}
                  openLabel={fmtPhotoWhen(p)}
                  openIcon={<RowArrow />}
                  select={{
                    active: selecting,
                    checked: chosen.has(p.id),
                    onCheck: (on) => toggle([p.id], on),
                    label: `${fmtPhotoWhen(p)} auswählen`,
                  }}
                  deleteLabel={`Foto ${fmtPhotoWhen(p)} löschen`}
                  onDelete={() => void remove([p.id])}
                />
              );
            })}
          </DaySection>
        ))}
      </div>
      <PhotoTimeDialog photos={selected} open={dayOpen} onOpenChange={setDayOpen} onDone={endSelection} />
    </Page>
  );
}

/** One day: its date, the number of photos and the trend weight; while selecting "Alle" / "Keine". */
function DaySection({
  day,
  trend,
  selecting,
  chosen,
  onToggle,
  children,
}: {
  day: PhotoDay;
  trend: number | undefined;
  selecting: boolean;
  chosen: ReadonlySet<string>;
  onToggle: (ids: readonly string[], on: boolean) => void;
  children: ReactNode;
}) {
  const ids = day.photos.map((p) => p.id);
  const all = ids.every((id) => chosen.has(id));
  const label = fmtWeekdayDot(day.date);
  return (
    <Section
      title={<span className="tabular">{label}</span>}
      subtitle={`${countLabel(day.photos.length)}${trend !== undefined ? ` · ${fmt1(trend)} kg` : ''}`}
      action={
        selecting ? (
          <TextLink
            tone="quiet"
            onClick={() => onToggle(ids, !all)}
            aria-label={all ? `${label} abwählen` : `${label} auswählen`}
          >
            {all ? 'Keine' : 'Alle'}
          </TextLink>
        ) : undefined
      }
    >
      <ItemList label={`Fotos vom ${label}`}>{children}</ItemList>
    </Section>
  );
}

function Thumb({ photo, revealed }: { photo: ProgressPhoto; revealed: boolean }) {
  return (
    <ProgressImage
      photo={photo}
      size="thumb"
      blurred={!revealed}
      className="h-16 w-12 shrink-0 rounded-md"
      alt={`Foto vom ${fmtPhotoWhen(photo)}`}
    />
  );
}

/** Pose, "Dateidatum" and the upload state ("Gesichert" only where uploads are followed). */
function PhotoBadges({
  photo,
  saved,
  sending,
  showSaved,
}: {
  photo: ProgressPhoto;
  saved: boolean;
  sending: boolean;
  showSaved: boolean;
}) {
  const state = saved ? showSaved && <SavedBadge /> : !sending && <Badge variant="muted">wartet</Badge>;
  if (!photo.pose && photo.takenAtSource !== 'file' && !state) return null;
  return (
    <>
      {photo.pose && <Badge variant="secondary">{photo.pose}</Badge>}
      {photo.takenAtSource === 'file' && <Badge variant="secondary">Dateidatum</Badge>}
      {state}
    </>
  );
}
