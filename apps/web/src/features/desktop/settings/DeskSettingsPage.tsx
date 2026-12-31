import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useFeatures, useSessionContext } from '@/app/session';
import type { SettingsPlace } from '@/app/settingsPlace';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { SearchNav } from '@/components/desktop/SearchNav';
import { AreaCards, areaAt, AREAS, type Area } from './areas';
import { findSettings } from './findSettings';
import { useJump } from './useJump';

/**
 * "Einstellungen": the areas with their search on the left, the cards of the chosen one beside them. The address says which
 * one (`at`), so back, forward, a reload and every link of the app to a settings page find it.
 */
export function DeskSettingsPage() {
  const { at } = useSearch({ strict: false }) as { at?: SettingsPlace };
  const navigate = useNavigate();
  const { serverInfo } = useSessionContext();
  const { bolus } = useFeatures();
  const offers = { assistant: !!serverInfo?.assistantEnabled, bolus };
  const [query, setQuery] = useState('');
  const area = areaAt(at);
  const card = area.cards.length > 1 && at !== area.key ? (at ?? null) : null;
  const jump = useJump(card);

  const open = (next: Area, place: SettingsPlace | null) => {
    if (place && at === place) return jump();
    const to = place ?? next.at;
    void navigate({
      to: '/more',
      search: to ? { at: to } : {},
      replace: next === area,
      resetScroll: !(place && next === area),
    });
  };

  return (
    <DesktopPage title="Einstellungen">
      <div className="flex items-start gap-[var(--page-gap)]">
        <SearchNav
          label="Bereiche der Einstellungen"
          searchLabel="Einstellungen durchsuchen"
          scrollKey="settings"
          query={query}
          onQuery={setQuery}
          items={findSettings(AREAS, offers, query).map((hit) => ({
            key: hit.card ?? `area:${hit.area.key}`,
            label: hit.label,
            icon: hit.area.icon,
            teufel: hit.area.teufel,
            current: hit.area === area && (!hit.card || hit.card === card),
            onOpen: () => open(hit.area, hit.card),
          }))}
        />
        <section key={area.key} aria-label={area.label} className="min-w-0 flex-1">
          <AreaCards area={area.key} offers={offers} />
        </section>
      </div>
    </DesktopPage>
  );
}
