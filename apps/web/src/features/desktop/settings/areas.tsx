import type { ReactNode } from 'react';
import { SETTINGS_TILES, type SettingsPlace, type SettingsTile } from '@/app/settingsPlace';
import { CardColumns, LoneCard } from '@/components/desktop/CardColumns';
import {
  IconAccess,
  IconAccount,
  IconAppearance,
  IconData,
  IconDelete,
  IconInfo,
  IconProfile,
  type IconType,
} from '@/components/icons';
import type { TeufelIconName } from '@/lib/teufelIcons';
import { PhoneCard } from '../frame/PhoneCard';
import { AccessCard } from './AccessCard';
import { LookCard } from './LookCard';
import { CreditCard, ProfileCard } from './PersonCards';

export type AreaKey = 'person' | 'connections' | 'look' | 'data' | 'trash' | 'account' | 'about';
type CardKey = Exclude<SettingsPlace, 'connections'>;

interface Card {
  key: CardKey;
  label: string;
  /** More words the search finds it by. */
  words: string;
  /** Words for a part only an account with glucose readings has (`features.bolus`). */
  glucoseWords?: string;
}
export interface Area {
  key: AreaKey;
  /** Its address; none for the one the page begins with. */
  at?: SettingsPlace;
  label: string;
  icon: IconType;
  teufel: TeufelIconName;
  cards: readonly Card[];
}

const one = (key: CardKey, label: string, words: string): readonly Card[] => [{ key, label, words }];

export const AREAS: readonly Area[] = [
  {
    key: 'person',
    label: 'Person',
    icon: IconProfile,
    teufel: 'hoerner-1',
    cards: [
      { key: 'profile', label: 'Profil', words: 'Geschlecht Geburtsdatum Alter Körperdaten' },
      { key: 'names', label: 'Mahlzeiten-Namen', words: 'Frühstück Mittagessen Abendessen Snacks' },
      { key: 'poses', label: 'Posen', words: 'Fotos Vorne Seite Hinten' },
      { key: 'day', label: 'Tagesbeginn', words: 'Uhr Nacht neuer Tag' },
      { key: 'creatine', label: 'Kreatin', words: 'Phase Wasser Aufladen Absetzen Puffer' },
      {
        key: 'credit',
        label: 'Anrechnung',
        words: 'Training Schritte aufs Ziel anrechnen Gewichtseingabe Maßband Raster Sichtbarer Bereich',
        glucoseWords: 'Zielbereich Blutzucker Time in Range Von Bis mmol/l',
      },
    ],
  },
  {
    key: 'connections',
    at: 'connections',
    label: 'Verbindungen',
    icon: IconAccess,
    teufel: 'fluegel-5',
    cards: [
      {
        key: 'steps',
        label: 'Schritte',
        words: 'Apple Health Connect Kurzbefehl Zugang Letzte Abrufe Eintragen ab Einrichten',
      },
      { key: 'glucose', label: 'Blutzucker', words: 'Zukka Nightscout Zugang Einrichten' },
      { key: 'access', label: 'Zugang zu Einkaufslisten', words: 'Zugänge Home Assistant API Programme' },
      { key: 'assistant', label: 'Assistent', words: 'Sprache Verlauf Aufnahmen' },
      { key: 'reminder', label: 'Erinnerung', words: 'Mitteilung Uhrzeit täglich' },
    ],
  },
  {
    key: 'look',
    at: 'look',
    label: 'Aussehen am Desktop',
    icon: IconAppearance,
    teufel: 'auge-1',
    cards: one(
      'look',
      'Aussehen am Desktop',
      'Darstellung Hell Dunkel System Teufel-Icons Kalender Zeichen Figur Knopf Größe Assistent App-Icon Handy Wochenleiste Makros Tagebuchzeilen',
    ),
  },
  {
    key: 'data',
    at: 'data',
    label: 'Daten & Synchronisation',
    icon: IconData,
    teufel: 'wolke-1',
    cards: one(
      'data',
      'Daten & Synchronisation',
      'Sync Abgleich JSON Sicherung Fehlerprotokoll Speicher wiederherstellen',
    ),
  },
  {
    key: 'trash',
    at: 'trash',
    label: 'Papierkorb',
    icon: IconDelete,
    teufel: 'asche-1',
    cards: one('trash', 'Papierkorb', 'Gelöscht wiederherstellen endgültig'),
  },
  {
    key: 'account',
    at: 'account',
    label: 'Konto',
    icon: IconAccount,
    teufel: 'schluessel-1',
    cards: one('account', 'Konto', 'E-Mail Passwort Geräte abmelden löschen'),
  },
  {
    key: 'about',
    at: 'about',
    label: 'Über Fleisch-Teufel',
    icon: IconInfo,
    teufel: 'auge-pyramide-1',
    cards: one('about', 'Über Fleisch-Teufel', 'Quellen Lizenzen Version BLS Open Food Facts'),
  },
];

/** The area a place of the address lies in; "Person" without one. */
export const areaAt = (at: SettingsPlace | undefined): Area =>
  AREAS.find((a) => a.key === at || a.cards.some((c) => c.key === at)) ?? AREAS[0]!;

/** Which cards the account and its server have. */
export interface Offers {
  assistant: boolean;
  bolus: boolean;
}
export const offered = (key: CardKey, { assistant, bolus }: Offers) =>
  key === 'assistant' ? assistant : key !== 'glucose' || bolus;

/** Two columns once the card has room; the second one begins like the first, without a line. */
const TWO = '@min-[52rem]:grid-cols-2! @min-[52rem]:[&>section:nth-of-type(2)]:border-t-0!';
/** What this device holds is long: it stands beside the other three. */
const DATA = `${TWO} @min-[52rem]:grid-rows-[auto_auto_1fr] @min-[52rem]:[&>section:nth-of-type(2)]:row-span-3`;
/** The devices need more room than the account, the buttons stand below both. */
const ACCOUNT = `${TWO} @min-[52rem]:grid-cols-[4fr_5fr]! @min-[52rem]:[&>section:nth-of-type(3)]:col-span-2`;

/** A settings page of the phone in its card. It stays while the address leads to another card of the same area. */
function Phone({
  tile,
  ...card
}: { tile: SettingsTile } & Pick<Parameters<typeof PhoneCard>[0], 'tiles' | 'bare' | 'layout'>) {
  const area = areaAt(tile);
  return (
    <PhoneCard
      {...card}
      title={area.cards.find((c) => c.key === tile)!.label}
      target={{ to: SETTINGS_TILES[tile] }}
      keeps={({ pathname, search }) =>
        pathname === '/more' && areaAt((search as { at?: SettingsPlace }).at) === area
      }
    />
  );
}

/** The cards of an area. */
export function AreaCards({ area, offers }: { area: AreaKey; offers: Offers }): ReactNode {
  switch (area) {
    case 'person':
      return (
        <CardColumns
          cards={{
            profile: <ProfileCard />,
            names: <Phone tile="names" />,
            poses: <Phone tile="poses" />,
            day: <Phone tile="day" bare />,
            creatine: <Phone tile="creatine" />,
            credit: <CreditCard />,
          }}
          columns={[
            [
              ['profile', 'poses'],
              ['names', 'creatine'],
              ['credit', 'day'],
            ],
            [
              ['profile', 'names', 'creatine'],
              ['credit', 'poses', 'day'],
            ],
            [['profile', 'names', 'creatine', 'credit', 'poses', 'day']],
          ]}
        />
      );
    case 'connections':
      return (
        <CardColumns
          cards={{
            steps: <Phone tile="steps" tiles />,
            glucose: offered('glucose', offers) && <Phone tile="glucose" tiles />,
            access: <AccessCard />,
            assistant: offered('assistant', offers) && <Phone tile="assistant" />,
            reminder: <Phone tile="reminder" />,
          }}
          columns={[
            [['steps'], ['glucose', 'access'], ['assistant', 'reminder']],
            [
              ['steps', 'access'],
              ['glucose', 'assistant', 'reminder'],
            ],
            [['steps', 'glucose', 'access', 'assistant', 'reminder']],
          ]}
        />
      );
    case 'look':
      return (
        <LoneCard>
          <LookCard />
        </LoneCard>
      );
    case 'data':
      return (
        <LoneCard>
          <Phone tile="data" layout={DATA} />
        </LoneCard>
      );
    case 'account':
      return (
        <LoneCard>
          <Phone tile="account" layout={ACCOUNT} />
        </LoneCard>
      );
    case 'trash':
      return (
        <LoneCard>
          <Phone tile="trash" layout={TWO} />
        </LoneCard>
      );
    case 'about':
      return (
        <LoneCard>
          <Phone tile="about" />
        </LoneCard>
      );
  }
}
