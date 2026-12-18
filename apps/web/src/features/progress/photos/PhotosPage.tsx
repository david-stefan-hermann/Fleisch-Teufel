import { photoDays, type PhotoDay, type ProgressPhoto } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ImageIcon, ListChecks, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { EmptyState, Page, Section } from '@/components/Page';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { rowClass, rowWithLinkClass, TextLink } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { currentUpload, subscribeUploading } from '@/db/progressMedia';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt1, fmtPhotoWhen, fmtWeekdayDot } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useProgressPhotos, useSavedStates, useTrendOn } from './hooks';
import { InfoBadge, RevealButton, SavedBadge } from './parts';
import { PhotosDayDialog } from './PhotoTimeDialog';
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
 * "Auswählen" (header) turns the rows into checkboxes: the chosen photos get one new day together
 * (each keeps its time) or are deleted, both with undo. Without a selection a swipe deletes one photo.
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
    toast(ids.length === 1 ? 'Foto gelöscht' : `${ids.length} Fotos gelöscht`, {
      action: { label: 'Rückgängig', onClick: () => void restorePhotos(db, ids) },
    });
  }

  const hasPhotos = !!days && days.length > 0;

  return (
    <Page
      title="Fotos"
      back="/progress"
      withTabBar={false}
      actions={
        selecting ? (
          <Button variant="ghost" size="icon" aria-label="Auswahl beenden" onClick={endSelection}>
            <X aria-hidden />
          </Button>
        ) : (
          hasPhotos && (
            <>
              <RevealButton />
              <Button variant="ghost" size="icon" aria-label="Auswählen" onClick={() => setSelecting(true)}>
                <ListChecks aria-hidden />
              </Button>
            </>
          )
        )
      }
      footer={
        selecting ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="lg"
              variant="outline"
              disabled={selected.length === 0 || busy}
              onClick={() =>
                void run(async () => {
                  await remove(selected.map((p) => p.id));
                  endSelection();
                })
              }
            >
              Löschen
            </Button>
            <Button size="lg" disabled={selected.length === 0} onClick={() => setDayOpen(true)}>
              {selected.length > 0 ? `Tag ändern (${selected.length})` : 'Tag ändern'}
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
          <ul className="divide-y divide-border/70" aria-label="Fotos werden gelesen">
            {Array.from({ length: queue.waiting }, (_, i) => (
              <li key={`waiting-${i}`} className="flex min-h-20 items-center gap-3 px-4 py-2">
                <Skeleton className="h-16 w-12 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-32" />
                  <span className="mt-1 block text-xs text-muted-foreground">wartet</span>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {total > 0 && (
        <p className="tabular mb-4 text-center text-sm text-muted-foreground" aria-live="polite">
          {savedCount} von {total} gesichert
        </p>
      )}
      {days && days.length === 0 && queue.waiting === 0 && (
        <EmptyState icon={<ImageIcon />} title="Noch keine Fotos" />
      )}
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
            const status = (
              <PhotoStatus
                photo={p}
                saved={isSaved}
                sending={sending}
                showSaved={sessionIds.has(p.id) || saved?.get(p.id) === false}
              />
            );
            return (
              <li key={p.id} data-photo={p.id}>
                {selecting ? (
                  <SelectRow
                    photo={p}
                    revealed={revealed}
                    checked={chosen.has(p.id)}
                    onChange={(on) => toggle([p.id], on)}
                  >
                    {status}
                  </SelectRow>
                ) : (
                  <SwipeToDelete
                    label={`Foto ${fmtPhotoWhen(p)} löschen`}
                    onDelete={() => void remove([p.id])}
                  >
                    <div className={cn(rowWithLinkClass, 'relative min-h-20')}>
                      <Thumb photo={p} revealed={revealed} />
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/progress/photos/$photoId"
                          params={{ photoId: p.id }}
                          aria-label={fmtPhotoWhen(p)}
                          className="tabular block truncate font-medium after:absolute after:inset-0 focus-visible:outline-none"
                        >
                          {p.takenAt.slice(11, 16)}
                        </Link>
                        {status}
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </div>
                  </SwipeToDelete>
                )}
              </li>
            );
          })}
        </DaySection>
      ))}
      <PhotosDayDialog photos={selected} open={dayOpen} onOpenChange={setDayOpen} onDone={endSelection} />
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
      action={
        selecting ? (
          <TextLink
            tone="quiet"
            onClick={() => onToggle(ids, !all)}
            aria-label={all ? `${label} abwählen` : `${label} auswählen`}
          >
            {all ? 'Keine' : 'Alle'}
          </TextLink>
        ) : (
          <span className="tabular text-xs text-muted-foreground">
            {countLabel(day.photos.length)}
            {trend !== undefined && ` · ${fmt1(trend)} kg`}
          </span>
        )
      }
    >
      <ul className="divide-y divide-border/70" aria-label={`Fotos vom ${label}`}>
        {children}
      </ul>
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
function PhotoStatus({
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
  const badges = photo.pose || photo.takenAtSource === 'file' || !saved || showSaved;
  return (
    <>
      {badges && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {photo.pose && <InfoBadge>{photo.pose}</InfoBadge>}
          {photo.takenAtSource === 'file' && <InfoBadge>Dateidatum</InfoBadge>}
          {saved ? showSaved && <SavedBadge /> : !sending && <span>wartet</span>}
        </div>
      )}
      {!saved && sending && (
        <div className="upload-bar mt-2 w-full" role="progressbar" aria-label="Wird hochgeladen" />
      )}
    </>
  );
}

/** A photo row while selecting: the whole row toggles its checkbox. */
function SelectRow({
  photo,
  revealed,
  checked,
  onChange,
  children,
}: {
  photo: ProgressPhoto;
  revealed: boolean;
  checked: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn(rowClass, 'min-h-20 cursor-pointer', checked && 'bg-accent/40')}>
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        aria-label={`${fmtPhotoWhen(photo)} auswählen`}
      />
      <Thumb photo={photo} revealed={revealed} />
      <div className="min-w-0 flex-1">
        <span className="tabular block truncate font-medium">{photo.takenAt.slice(11, 16)}</span>
        {children}
      </div>
    </label>
  );
}
