/**
 * The settings pages of the phone and the card of the desktop page "Einstellungen" each of them stands in
 * (`/more?at=…`, `features/desktop/settings`). A link of the app to one of these addresses leads a computer to its card.
 */
export const SETTINGS_TILES = {
  profile: '/settings/profile',
  names: '/settings/meals',
  poses: '/settings/poses',
  day: '/settings/day-start',
  creatine: '/settings/creatine',
  steps: '/settings/steps',
  glucose: '/settings/glucose',
  access: '/shopping/access',
  assistant: '/settings/assistant',
  reminder: '/settings/reminder',
  look: '/settings/appearance',
  data: '/settings/data',
  trash: '/settings/trash',
  account: '/settings/account',
  about: '/about',
} as const;
export type SettingsTile = keyof typeof SETTINGS_TILES;
/** What is not a page on the phone: the switches of its "Mehr", an area without one of its cards. */
const MORE_PLACES = ['credit', 'connections'] as const;
export type SettingsPlace = SettingsTile | (typeof MORE_PLACES)[number];

export const isSettingsTile = (v: unknown): v is SettingsTile =>
  typeof v === 'string' && Object.hasOwn(SETTINGS_TILES, v);
export const settingsPlace = (v: unknown): SettingsPlace | undefined =>
  isSettingsTile(v) ? v : MORE_PLACES.find((p) => p === v);
