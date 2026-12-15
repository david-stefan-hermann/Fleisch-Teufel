import { addDays } from '@ft/shared';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, Scale } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { choiceHoverClass } from '@/components/tappable';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useDb } from '@/app/session';
import { SheetAssistantButton } from '@/features/assistant/AssistantButton';
import { useAssistant } from '@/features/assistant/AssistantProvider';
import { useSkin } from '@/features/assistant/skins/useSkin';
import { ASSISTANT_SCALE, useAppearance, type AssistantSize } from '@/lib/appearance';
import { dayStartHour, today as todayOf } from '@/lib/day';
import { rememberLogStart } from '@/lib/logFlow';
import { readNextMeal } from '@/db/diaryMeals';
import { logTargetFor } from '@/lib/meals';
import { cn } from '@/lib/utils';
import { warmUpCamera } from './cameraWarmup';
import { ScanFoodIcon } from './ScanFoodIcon';
import { useToday } from '@/hooks/data';

/**
 * Target of the sheet: day and meal for "Essen eintragen". Without a meal `logTargetFor` decides:
 * the meal of the last entry for up to 30 minutes, else a new meal.
 */
export interface AddSheetTarget {
  date?: string;
  meal?: number;
}

const AddSheetContext = createContext<{ open: (target?: AddSheetTarget) => void } | null>(null);

/** Opens the "Eintragen" sheet (tab bar "+"). */
export function useAddSheet() {
  const ctx = useContext(AddSheetContext);
  if (!ctx) throw new Error('useAddSheet outside AddSheetProvider');
  return ctx;
}

/** Holds the one add sheet of the signed-in area, so every "+" opens the same menu. */
export function AddSheetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; target: AddSheetTarget }>({ open: false, target: {} });
  const open = useCallback((target: AddSheetTarget = {}) => setState({ open: true, target }), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <AddSheetContext.Provider value={value}>
      {children}
      <AddSheet
        open={state.open}
        onOpenChange={(o) => setState((s) => ({ ...s, open: o }))}
        target={state.target}
      />
    </AddSheetContext.Provider>
  );
}

function AddSheet({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: AddSheetTarget;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false }) as { date?: string };
  const todayNow = useToday();
  const db = useDb();
  const shownDay = target.date ?? search.date ?? todayNow;
  // What was logged last (today, yesterday for the minutes after midnight, and the day on the screen),
  // which photos still wait in a meal and what a new meal of that day would be: read while the sheet
  // is open, used when a tile is tapped.
  const recent = useLiveQuery(
    async () =>
      open
        ? {
            entries: await db.foodEntries
              .where('date')
              .anyOf([...new Set([addDays(todayNow, -1), todayNow, shownDay])])
              .filter((e) => !e.deleted)
              .toArray(),
            pending: await db.aiQueue.filter((i) => !i.result).toArray(),
            next: await readNextMeal(db, shownDay),
          }
        : null,
    [db, open, todayNow, shownDay],
  );
  /** Day and meal of the tap (the clock is read then, not while rendering). */
  const targetNow = () => {
    const now = Date.now();
    const today = todayOf(new Date(now));
    const shownDate = target.date ?? search.date ?? today;
    if (target.meal !== undefined) return { date: shownDate, meal: target.meal };
    return logTargetFor({
      shownDate,
      today,
      now,
      entries: recent?.entries ?? [],
      pending: recent?.pending ?? [],
      newMealSlot: recent?.next.slot,
      dayStartHour: dayStartHour(),
    });
  };
  /** Logging returns to the page the sheet was opened on, when that is the diary of the day. */
  const rememberStart = () =>
    rememberLogStart(router.history, {
      path: router.state.location.pathname,
      date: search.date ?? todayNow,
    });
  // Loads the code of the food page while the sheet is open, so the tap only waits for the camera.
  useEffect(() => {
    const photo = router.routesByPath['/photo'];
    if (open && photo) void router.loadRouteChunk(photo)?.catch(() => {});
  }, [open, router]);
  const go = (fn: () => void) => {
    // The focus belongs to where the tile leads, not back on the "+".
    keepFocus.current = true;
    onOpenChange(false);
    fn();
  };
  const assistant = useAssistant();
  const { assistantSize } = useAppearance();
  // The assistant's text field takes the focus: closing must not hand it back to the "+".
  const keepFocus = useRef(false);
  // The sheet takes the focus when it opens (keyboard and screen readers start in it), on its main tile.
  const primaryTile = useRef<HTMLButtonElement>(null);
  // Three entries, all "… eintragen": food (camera, barcode, and the search behind the magnifier) in
  // the middle and highlighted, where the thumb rests; weight on the left, training on the right.
  const items: {
    label: string;
    icon: ComponentType<{ className?: string }>;
    run: () => unknown;
    primary?: boolean;
  }[] = [
    {
      label: 'Gewicht eintragen',
      icon: Scale,
      run: () => navigate({ to: '/progress', search: { log: true } }),
    },
    {
      label: 'Essen eintragen',
      icon: ScanFoodIcon,
      run: () => {
        // The camera starts while the sheet closes and the page changes.
        warmUpCamera();
        rememberStart();
        return navigate({ to: '/photo', search: targetNow() });
      },
      primary: true,
    },
    {
      label: 'Training eintragen',
      icon: Dumbbell,
      run: () => {
        rememberStart();
        // Only the day: a training right after the late snack belongs to the same evening.
        return navigate({ to: '/exercise', search: { date: targetNow().date } });
      },
    },
  ];
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      {/* On wide screens a centered card instead of a full-width sheet with giant square tiles. */}
      <DrawerContent
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          primaryTile.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => {
          if (keepFocus.current) e.preventDefault();
          keepFocus.current = false;
        }}
        className="pb-[calc(var(--safe-bottom)+1rem)] sm:mx-auto sm:max-w-md sm:rounded-t-2xl sm:border-x"
      >
        <DrawerTitle className="sr-only">Eintragen</DrawerTitle>
        {assistant ? (
          <SheetAssistant
            size={assistantSize}
            onUse={() => {
              keepFocus.current = true;
              onOpenChange(false);
            }}
            controller={assistant}
          />
        ) : (
          <div className="h-4" />
        )}
        <div className="grid grid-cols-3 gap-3 px-4">
          {items.map((it) => (
            <button
              key={it.label}
              ref={it.primary ? primaryTile : undefined}
              type="button"
              onClick={() => go(() => void it.run())}
              className={cn(
                'flex aspect-square touch-manipulation flex-col items-center justify-center gap-2 rounded-2xl p-2 text-center text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:aspect-auto sm:h-24',
                it.primary
                  ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 active:bg-primary/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background'
                  : cn('bg-secondary', choiceHoverClass),
              )}
            >
              <it.icon className={cn('size-7', it.primary ? 'text-primary-foreground' : 'text-primary')} />
              <span className="leading-tight text-balance">{it.label}</span>
            </button>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** The assistant button above the tiles, always there while the server offers the assistant. */
function SheetAssistant({
  controller,
  size,
  onUse,
}: {
  controller: NonNullable<ReturnType<typeof useAssistant>>;
  size: AssistantSize;
  onUse: () => void;
}) {
  const scale = ASSISTANT_SCALE[size];
  const skin = useSkin(scale);
  return (
    <div className="flex justify-center pt-4 pb-6">
      <SheetAssistantButton controller={controller} skin={skin} scale={scale} onUse={onUse} />
    </div>
  );
}
