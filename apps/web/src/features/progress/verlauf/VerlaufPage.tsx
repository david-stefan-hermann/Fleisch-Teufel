import { useNavigate, useSearch } from '@tanstack/react-router';
import { IconChart, IconCompare, IconGallery, IconLibrary, IconPlay } from '@/components/icons';
import { useMemo } from 'react';
import { EmptyState, Page } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { RangeSwitch, type RangeOption } from '@/components/RangeSwitch';
import {
  VERLAUF_RANGES,
  type VerlaufRange,
  type VerlaufSearch,
  type VerlaufView as View,
} from '@/app/router';
import { AddPhotosButton } from '../photos/parts';
import { usePoseFilter } from './parts';
import { RANGE_LABELS, useVerlaufData, type VerlaufData } from './useVerlaufData';
import { CompareView } from './CompareView';
import { galleryPhotos, GalleryView } from './GalleryView';
import { Lightbox } from './Lightbox';
import { TimelapseView } from './TimelapseView';
import { VerlaufView } from './VerlaufView';

const VIEW_OPTIONS: RangeOption<View>[] = [
  { value: 'verlauf', label: 'Verlauf', icon: <IconChart aria-hidden /> },
  { value: 'vergleich', label: 'Vergleich', icon: <IconCompare aria-hidden /> },
  { value: 'zeitraffer', label: 'Zeitraffer', icon: <IconPlay aria-hidden /> },
  { value: 'galerie', label: 'Galerie', icon: <IconGallery aria-hidden /> },
];

/**
 * The history on a wide screen (`/progress/verlauf`): weight with photos, comparison, time lapse and
 * gallery. View and range live in the URL.
 */
export function VerlaufPage() {
  const search = useSearch({ from: '/authed/progress/verlauf' });
  const navigate = useNavigate({ from: '/progress/verlauf' });
  const view: View = search.view ?? 'verlauf';
  const range: VerlaufRange = search.range ?? '6m';
  const data = useVerlaufData(range);
  const set = (patch: Partial<VerlaufSearch>) =>
    void navigate({ search: (s) => ({ ...s, ...patch }), replace: true, resetScroll: false });
  const hasRange = view === 'verlauf' || view === 'galerie';
  // The big view of a photo this device does not have.
  if (data && search.foto && !data.photos.some((p) => p.id === search.foto))
    return <NotFoundPage title="Foto" what="Foto nicht gefunden" />;

  return (
    <Page
      wide
      title="Verlauf"
      back="/progress"
      withTabBar={false}
      actions={<AddPhotosButton stay />}
      headerExtra={
        <div className="grid gap-2 sm:grid-cols-2">
          <RangeSwitch
            label="Ansicht"
            options={VIEW_OPTIONS}
            value={view}
            onChange={(v) => set({ view: v })}
            // On a phone the four words alone fill the width.
            iconsFrom="sm"
          />
          {hasRange && (
            <RangeSwitch
              label="Zeitraum"
              options={VERLAUF_RANGES.map((r) => ({ value: r, label: RANGE_LABELS[r] }))}
              value={range}
              onChange={(r) => set({ range: r })}
            />
          )}
        </div>
      }
    >
      {/* Read from the device: nothing while it reads. */}
      {!data ? null : data.weights.length === 0 && data.photos.length === 0 ? (
        <EmptyState icon={<IconLibrary />} title="Noch keine Gewichte und Fotos" />
      ) : (
        <>
          {search.foto && <BigView data={data} search={search} view={view} />}
          {!search.foto && view === 'verlauf' && <VerlaufView data={data} range={range} />}
          {!search.foto && view === 'vergleich' && <CompareView data={data} search={search} />}
          {!search.foto && view === 'zeitraffer' && <TimelapseView data={data} search={search} />}
          {!search.foto && view === 'galerie' && <GalleryView data={data} search={search} />}
        </>
      )}
    </Page>
  );
}

/**
 * The big view of `foto`: from the gallery it steps through the gallery's photos (range and pose), from the
 * other views through all photos. A photo this device does not have says so.
 */
function BigView({ data, search, view }: { data: VerlaufData; search: VerlaufSearch; view: View }) {
  const { pose } = usePoseFilter(data, search);
  const list = useMemo(
    () => (view === 'galerie' ? galleryPhotos(data, pose) : data.photos),
    [view, data, pose],
  );
  // A missing photo is caught by the page (`NotFoundPage`).
  const photo = data.photos.find((p) => p.id === search.foto);
  if (!photo) return null;
  return (
    <Lightbox data={data} list={list.some((p) => p.id === photo.id) ? list : data.photos} photo={photo} />
  );
}
