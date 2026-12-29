import { DAY_START_HOURS, dayStartOf, SETTINGS_ID } from '@ft/shared';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { Page, Section, SectionBody } from '@/components/Page';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { useSettings } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';

/** "3 Uhr": the hour the app's day begins at. */
export const dayStartLabel = (hour: number) => `${hour} Uhr`;

/**
 * The hour the app's day begins at, for the whole account (`settings.dayStartHour`). One value, so it
 * acts at once (plan V2): the pick is saved and a toast says it, with "Rückgängig". Same card as "Eintragen ab" of the
 * steps settings: the card title names the choice, the select below carries it as its name.
 */
export function DayStartPage() {
  const db = useDb();
  const settings = useSettings();
  const { run } = useSubmitting();
  if (!settings) return null;
  const saved = dayStartOf(settings.dayStartHour);
  // A value set elsewhere that the list does not offer stays choosable.
  const hours = (DAY_START_HOURS as readonly number[]).includes(saved)
    ? DAY_START_HOURS
    : [...DAY_START_HOURS, saved];

  function pick(hour: number) {
    if (hour === saved) return;
    void run(async () => {
      let before = saved;
      const change = await changing(db, [db.settings], async () => {
        before = dayStartOf((await db.settings.get(SETTINGS_ID))?.dayStartHour);
        if (before !== hour) await saveSettings(db, { dayStartHour: hour });
      });
      // Nothing written: another device chose the same hour a moment ago.
      if (change.length > 0)
        notifyChanged(db, 'Tagesbeginn', change, {
          message: `Tagesbeginn von ${before} auf ${dayStartLabel(hour)} geändert`,
        });
    });
  }

  return (
    <Page title="Tagesbeginn" back="/more" withTabBar={false}>
      <Section title="Der Tag beginnt um">
        <SectionBody>
          <Select value={String(saved)} onValueChange={(v) => pick(Number(v))}>
            <SelectTrigger className="w-full" aria-label="Der Tag beginnt um">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {hours.map((h) => (
                <SelectItem key={h} value={String(h)}>
                  {dayStartLabel(h)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SectionBody>
      </Section>
    </Page>
  );
}
