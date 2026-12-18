import { useNavigate, useSearch } from '@tanstack/react-router';
import { ChartLine, Columns2, Images, LayoutGrid, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState, Page } from '@/components/Page';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  VERLAUF_RANGES,
  type VerlaufRange,
  type VerlaufSearch,
  type VerlaufView as View,
} from '@/app/router';
import { AddPhotosButton } from '../photos/parts';
import { RANGE_LABELS, useVerlaufData } from './useVerlaufData';
import { CompareView } from './CompareView';
import { GalleryView } from './GalleryView';
import { TimelapseView } from './TimelapseView';
import { VerlaufView } from './VerlaufView';

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: 'verlauf', label: 'Verlauf', icon: <ChartLine aria-hidden /> },
  { id: 'vergleich', label: 'Vergleich', icon: <Columns2 aria-hidden /> },
  { id: 'zeitraffer', label: 'Zeitraffer', icon: <Play aria-hidden /> },
  { id: 'galerie', label: 'Galerie', icon: <LayoutGrid aria-hidden /> },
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

  return (
    <Page
      wide
      title="Verlauf"
      back="/progress"
      withTabBar={false}
      actions={
        <>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={view}
            onValueChange={(v) => v && set({ view: v as View })}
            aria-label="Ansicht"
            className="mr-3"
          >
            {VIEWS.map((v) => (
              <ToggleGroupItem key={v.id} value={v.id} className="gap-1.5 px-3 [&_svg]:size-4">
                {v.icon}
                {v.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {hasRange && (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={range}
              onValueChange={(v) => v && set({ range: v as VerlaufRange })}
              aria-label="Zeitraum"
              className="mr-1"
            >
              {VERLAUF_RANGES.map((r) => (
                <ToggleGroupItem key={r} value={r} className="px-2.5 text-xs">
                  {RANGE_LABELS[r]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          <AddPhotosButton stay />
        </>
      }
    >
      {!data ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-[640px] rounded-2xl" />
          <Skeleton className="h-[560px] rounded-2xl" />
        </div>
      ) : data.weights.length === 0 && data.photos.length === 0 ? (
        <EmptyState icon={<Images />} title="Noch keine Gewichte und Fotos" />
      ) : (
        <>
          {view === 'verlauf' && <VerlaufView data={data} range={range} />}
          {view === 'vergleich' && <CompareView data={data} search={search} />}
          {view === 'zeitraffer' && <TimelapseView data={data} search={search} />}
          {view === 'galerie' && <GalleryView data={data} search={search} onOpen={null} />}
        </>
      )}
    </Page>
  );
}
