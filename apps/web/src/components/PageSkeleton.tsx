import { Page } from '@/components/Page';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * A page waiting for a server request: title, back and grey blocks. Only for server requests, after
 * 300 ms (`useDelayed`); a page reading from the device database shows nothing while it reads.
 */
export function PageSkeleton({ title }: { title: string }) {
  return (
    <Page title={title} back withTabBar={false}>
      <div className="grid gap-4" aria-busy="true">
        <span role="status" className="sr-only">
          Lädt…
        </span>
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
      </div>
    </Page>
  );
}
