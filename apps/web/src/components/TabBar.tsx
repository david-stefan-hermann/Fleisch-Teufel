import { Link } from '@tanstack/react-router';
import { IconAdd, IconDiary, IconMenu, IconReports, IconTrendUp } from '@/components/icons';
import { useAddSheet } from './AddSheet';

const tabs = [
  { to: '/', label: 'Tagebuch', icon: IconDiary },
  { to: '/progress', label: 'Fortschritt', icon: IconTrendUp },
  null,
  { to: '/reports', label: 'Berichte', icon: IconReports },
  { to: '/more', label: 'Mehr', icon: IconMenu },
] as const;

export function TabBar() {
  const addSheet = useAddSheet();
  return (
    <nav
      aria-label="Hauptnavigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/90 pb-[var(--safe-bottom)] backdrop-blur-md"
    >
      <ul className="mx-auto grid h-[var(--tabbar-h)] max-w-xl grid-cols-5 items-stretch">
        {tabs.map((t, i) =>
          t === null ? (
            <li key="add" className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => addSheet.open()}
                aria-label="Eintragen"
                aria-haspopup="dialog"
                className="flex size-12 touch-manipulation items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-[transform,background-color] hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none active:scale-95 motion-reduce:transition-none"
              >
                <IconAdd className="size-6" aria-hidden />
              </button>
            </li>
          ) : (
            <li key={i}>
              <Link
                to={t.to}
                activeOptions={{ exact: t.to === '/', includeSearch: false }}
                className="flex h-full touch-manipulation flex-col items-center justify-center gap-0.5 rounded-md text-micro font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:ring-inset focus-visible:outline-none data-[status=active]:text-primary"
              >
                <t.icon className="size-6" aria-hidden />
                {t.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}
