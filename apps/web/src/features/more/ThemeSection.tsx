import type { ReactNode } from 'react';
import { IconLight, IconNight, IconScreen } from '@/components/icons';
import { ItemList } from '@/components/ItemRow';
import { Section, SectionBody } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SwitchRow } from '@/components/tappable';
import { setTeufelIcons, setThemePref, useAppearance, type ThemePref } from '@/lib/appearance';

const THEMES: { value: ThemePref; label: string; icon: ReactNode }[] = [
  { value: 'system', label: 'System', icon: <IconScreen aria-hidden /> },
  { value: 'light', label: 'Hell', icon: <IconLight aria-hidden /> },
  { value: 'dark', label: 'Dunkel', icon: <IconNight aria-hidden /> },
];

/** Light, dark or as the system, and the devil drawings: the first card of the look, on the phone and on a computer. */
export function ThemeSection() {
  const a = useAppearance();
  return (
    <Section title="Darstellung">
      <SectionBody className="gap-2">
        <RangeSwitch
          label="Darstellung der App"
          size="lg"
          options={THEMES}
          value={a.theme}
          onChange={setThemePref}
        />
      </SectionBody>
      <ItemList className="border-t border-border/70">
        <li>
          <SwitchRow label="Teufel-Icons" checked={a.teufelIcons} onCheckedChange={setTeufelIcons} />
        </li>
      </ItemList>
    </Section>
  );
}
