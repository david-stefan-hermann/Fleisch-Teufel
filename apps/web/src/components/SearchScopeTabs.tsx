import { IconClose } from '@/components/icons';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface SearchScope<T extends string> {
  id: T;
  label: string;
}

/**
 * The scopes of a search ("Häufig · Kürzlich · Eigene" in the food and the training search): 44 px
 * high, 14 px text. `value` is the tab shown as active ('' for none: the typed text searches
 * everything); `filter` is the tab that filters the typed text, it carries an x and its name says
 * "Filter aufheben". Everything runs on the click: Radix reports no tap on the active tab, and its
 * own change (on mouse down) followed by the click would switch the filter twice.
 */
export function SearchScopeTabs<T extends string>({
  tabs,
  value,
  filter,
  onPick,
  controls,
  label = 'Liste',
}: {
  tabs: readonly SearchScope<T>[];
  value: T | '';
  filter: T | null;
  onPick: (id: T) => void;
  /** The id of the result list every tab filters (there are no separate panels). */
  controls: string;
  /** The accessible name of the tab list. */
  label?: string;
}) {
  return (
    <Tabs value={value}>
      <TabsList aria-label={label} className="grid w-full auto-cols-fr grid-flow-col">
        {tabs.map((t) => (
          <TabsTrigger
            key={t.id}
            value={t.id}
            onClick={() => onPick(t.id)}
            aria-controls={controls}
            aria-label={t.id === filter ? `${t.label}, Filter aufheben` : undefined}
            className="px-1"
          >
            {t.label}
            {t.id === filter && <IconClose className="text-muted-foreground" aria-hidden />}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
