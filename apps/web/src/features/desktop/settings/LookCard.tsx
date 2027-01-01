import { useSessionContext } from '@/app/session';
import { ChoiceTiles } from '@/components/ChoiceTiles';
import { PartsCard } from '@/components/desktop/PartsCard';
import { Section, SectionBody } from '@/components/Page';
import { FooterRow } from '@/components/tappable';
import { AssistantAppearanceSection } from '@/features/assistant/skins/UploadedSkins';
import { ExampleWeek } from '@/features/more/ExampleWeek';
import { ThemeSection } from '@/features/more/ThemeSection';
import { setWeekMarksPref, useAppearance, WEEK_MARKS } from '@/lib/appearance';
import { useShell } from '../frame/shellContext';

/**
 * How the app looks on a computer. What only the phone shows (rows of its diary, its week strip, the app icon) is one click
 * further, on the phone's own page.
 */
export function LookCard() {
  const { weekMarks } = useAppearance();
  const { serverInfo } = useSessionContext();
  const { openPhone } = useShell();
  return (
    <PartsCard title="Aussehen am Desktop">
      <ThemeSection />
      {serverInfo?.assistantEnabled && <AssistantAppearanceSection />}
      <Section title="Tage im Kalender">
        <SectionBody>
          <ChoiceTiles
            label="Tage im Kalender"
            columns={2}
            value={weekMarks}
            onChange={setWeekMarksPref}
            options={WEEK_MARKS.map((m) => ({
              value: m.value,
              label: m.label,
              picture: <ExampleWeek variant={m.value} className="w-64" />,
            }))}
          />
        </SectionBody>
      </Section>
      <FooterRow icon="right" onClick={() => openPhone({ to: '/settings/appearance' })}>
        Aussehen am Handy
      </FooterRow>
    </PartsCard>
  );
}
