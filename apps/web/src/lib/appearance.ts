import { useSyncExternalStore } from 'react';
import { noteLook, registerLook } from './lookSync';

/**
 * How the app looks: the same on every device of the account (`settings.look`, `lookSync.ts`). The keys in
 * `localStorage` are the fast copy: right before the first paint, offline and on the login page. The setters write
 * them at once and hand the choice on.
 *
 * - App theme: system, light or dark. `public/theme-init.js` applies it before the first paint
 *   (class `dark`/`light` on `<html>`); this module keeps it up to date afterwards.
 * - Icon: follows the app theme ('auto') or is fixed light or dark. It decides the in-app logo,
 *   the favicon and the apple-touch-icon. iOS reads the latter once, when the app is added to the
 *   home screen; it cannot be swapped on an installed web app. Android reads the manifest's icons:
 *   a dark icon hooks in the dark manifest (`manifestFor`).
 * - Diary macros: the P/K/F line of each diary row as plain numbers (default) or with colored dots
 *   and a small energy split bar (`MacroSummary`). Nothing of it matters before the first paint.
 * - Week strip: the calendar week (default) or the recent days (today second from the right), and
 *   how its days show food, training and whether they kept the budget (`WEEK_MARKS`).
 * - Assistant: whether the floating button shows (the add sheet always has it), how big it is, and
 *   which figure it wears ('standard', a built-in one or the id of an uploaded pack).
 * - Devil icons: the drawings on "Mehr" (on by default) or the standard icons. The page pattern
 *   has no switch.
 */
export type ThemePref = 'system' | 'light' | 'dark';
export type IconPref = 'auto' | 'light' | 'dark';
export type Mode = 'light' | 'dark';
export type DiaryMacrosPref = 'numbers' | 'bar';
export type AssistantSize = 'small' | 'medium' | 'large';
export type WeekStripPref = 'week' | 'recent';
export type WeekMarksPref = 'dots' | 'ring' | 'ringArc' | 'field' | 'fieldFrame' | 'fieldFoot';

/** The looks of the week strip's days, in the order of the setting. `dots` shows no verdict. */
export const WEEK_MARKS: { value: WeekMarksPref; label: string }[] = [
  { value: 'dots', label: 'Punkte' },
  { value: 'ring', label: 'Ring' },
  { value: 'ringArc', label: 'Ring mit Bogen' },
  { value: 'field', label: 'Feld' },
  { value: 'fieldFrame', label: 'Feld mit Rahmen' },
  { value: 'fieldFoot', label: 'Feld mit Fuß' },
];
export const DEFAULT_WEEK_MARKS: WeekMarksPref = 'ringArc';

/** Scale of the assistant button per size, ascending (small is the 56 px button). */
export const ASSISTANT_SCALE: Record<AssistantSize, number> = { small: 1, medium: 1.5, large: 2 };

const THEME_KEY = 'ft.theme';
const ICON_KEY = 'ft.icon';
const DIARY_MACROS_KEY = 'ft.diaryMacros';
const WEEK_STRIP_KEY = 'ft.weekStrip';
const WEEK_MARKS_KEY = 'ft.weekMarks';
const ASSISTANT_BUTTON_KEY = 'ft.assistant.button';
const ASSISTANT_SKIN_KEY = 'ft.assistant.skin';
const ASSISTANT_SIZE_KEY = 'ft.assistant.size';
const TEUFEL_ICONS_KEY = 'ft.teufelIcons';
/** Status bar / browser chrome color per theme (`--background`). */
const THEME_COLOR: Record<Mode, string> = { light: '#faf8f6', dark: '#151312' };

export const ICON_FILES: Record<Mode, { logo: string; favicon: string; touch: string }> = {
  light: { logo: '/logo.svg', favicon: '/favicon.svg', touch: '/apple-touch-icon-180x180.png' },
  dark: { logo: '/logo-dark.svg', favicon: '/favicon-dark.svg', touch: '/apple-touch-icon-dark-180x180.png' },
};

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string, isDefault: boolean) {
  try {
    if (isDefault) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode etc.: the choice holds until the app is closed.
  }
}

function readSkin(): string {
  try {
    const v = localStorage.getItem(ASSISTANT_SKIN_KEY);
    return v && /^[\w-]{1,64}$/.test(v) ? v : 'standard';
  } catch {
    return 'standard';
  }
}

const media = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export interface Appearance {
  theme: ThemePref;
  icon: IconPref;
  /** The theme the app shows now. */
  mode: Mode;
  /** The logo variant shown now. */
  iconMode: Mode;
  /** How diary rows show their macros. */
  diaryMacros: DiaryMacrosPref;
  /** The assistant's floating button is shown (when the server offers the assistant). */
  assistantButton: boolean;
  /** The figure of the assistant button. */
  assistantSkin: string;
  /** Size of the assistant button. */
  assistantSize: AssistantSize;
  /** Days of the diary's week strip. */
  weekStrip: WeekStripPref;
  /** How the week strip draws its days. */
  weekMarks: WeekMarksPref;
  /** The devil drawings instead of the standard icons on "Mehr". */
  teufelIcons: boolean;
}

export function resolveAppearance(
  theme: ThemePref,
  icon: IconPref,
  systemDark: boolean,
  diaryMacros: DiaryMacrosPref = 'numbers',
  assistant: { button: boolean; skin: string; size: AssistantSize } = {
    button: true,
    skin: 'standard',
    size: 'small',
  },
  weekStrip: WeekStripPref = 'week',
  weekMarks: WeekMarksPref = DEFAULT_WEEK_MARKS,
  teufelIcons = true,
): Appearance {
  const mode: Mode = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  return {
    theme,
    icon,
    mode,
    iconMode: icon === 'auto' ? mode : icon,
    diaryMacros,
    assistantButton: assistant.button,
    assistantSkin: assistant.skin,
    assistantSize: assistant.size,
    weekStrip,
    weekMarks,
    teufelIcons,
  };
}

let theme: ThemePref = 'system';
/** The gallery's theme, over the choice and never kept or handed on (`showTheme`). */
let shownTheme: ThemePref | null = null;
let icon: IconPref = 'auto';
let diaryMacros: DiaryMacrosPref = 'numbers';
let weekStrip: WeekStripPref = 'week';
let weekMarks: WeekMarksPref = DEFAULT_WEEK_MARKS;
let teufelIcons = true;
let assistant: { button: boolean; skin: string; size: AssistantSize } = {
  button: true,
  skin: 'standard',
  size: 'small',
};
let current: Appearance = resolveAppearance('system', 'auto', false);
const listeners = new Set<() => void>();

function update() {
  current = resolveAppearance(
    shownTheme ?? theme,
    icon,
    media()?.matches ?? false,
    diaryMacros,
    assistant,
    weekStrip,
    weekMarks,
    teufelIcons,
  );
  apply(current);
  listeners.forEach((l) => l());
}

/**
 * The web app manifest for an icon choice: the dark one only when the icon is set to dark. "Wie die
 * App" stays with the light one until the swap is proven on Android devices (an installed app keeps
 * its icon otherwise, and nobody who changed nothing is touched).
 */
export function manifestFor(icon: IconPref): string {
  return icon === 'dark' ? '/manifest-dark.webmanifest' : '/manifest.webmanifest';
}

/** Writes the appearance into the document: theme class, browser colors, favicon, touch icon, manifest. */
function apply(a: Appearance) {
  const root = document.documentElement;
  root.classList.toggle('dark', a.mode === 'dark');
  root.classList.toggle('light', a.mode === 'light');
  root.style.colorScheme = a.mode;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.removeAttribute('media');
    meta.content = THEME_COLOR[a.mode];
  }
  const files = ICON_FILES[a.iconMode];
  document
    .querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]')
    ?.setAttribute('href', files.favicon);
  document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.setAttribute('href', files.touch);
  document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.setAttribute('href', manifestFor(a.icon));
}

/** Reads the saved choices, applies them and follows the system theme while it matters. */
export function startAppearance(): void {
  theme = read(THEME_KEY, ['system', 'light', 'dark'], 'system');
  icon = read(ICON_KEY, ['auto', 'light', 'dark'], 'auto');
  diaryMacros = read(DIARY_MACROS_KEY, ['numbers', 'bar'], 'numbers');
  weekStrip = read(WEEK_STRIP_KEY, ['week', 'recent'], 'week');
  weekMarks = read(
    WEEK_MARKS_KEY,
    WEEK_MARKS.map((m) => m.value),
    DEFAULT_WEEK_MARKS,
  );
  teufelIcons = read(TEUFEL_ICONS_KEY, ['on', 'off'], 'on') === 'on';
  assistant = {
    button: read(ASSISTANT_BUTTON_KEY, ['on', 'off'], 'on') === 'on',
    skin: readSkin(),
    size: read(ASSISTANT_SIZE_KEY, ['small', 'medium', 'large'], 'small'),
  };
  media()?.addEventListener('change', update);
  update();
}

/**
 * Every choice: its key in `localStorage`, its default, and where it lives here. The names are those of the record
 * (`app.*`), the switches are kept as "on" and "off".
 */
const CHOICES = {
  theme: { key: THEME_KEY, initial: 'system', get: () => theme, put: (v: ThemePref) => (theme = v) },
  icon: { key: ICON_KEY, initial: 'auto', get: () => icon, put: (v: IconPref) => (icon = v) },
  diaryMacros: {
    key: DIARY_MACROS_KEY,
    initial: 'numbers',
    get: () => diaryMacros,
    put: (v: DiaryMacrosPref) => (diaryMacros = v),
  },
  weekStrip: {
    key: WEEK_STRIP_KEY,
    initial: 'week',
    get: () => weekStrip,
    put: (v: WeekStripPref) => (weekStrip = v),
  },
  weekMarks: {
    key: WEEK_MARKS_KEY,
    initial: DEFAULT_WEEK_MARKS,
    get: () => weekMarks,
    put: (v: WeekMarksPref) => (weekMarks = v),
  },
  teufelIcons: {
    key: TEUFEL_ICONS_KEY,
    initial: true,
    get: () => teufelIcons,
    put: (v: boolean) => (teufelIcons = v),
  },
  assistantButton: {
    key: ASSISTANT_BUTTON_KEY,
    initial: true,
    get: () => assistant.button,
    put: (button: boolean) => (assistant = { ...assistant, button }),
  },
  assistantSkin: {
    key: ASSISTANT_SKIN_KEY,
    initial: 'standard',
    get: () => assistant.skin,
    put: (skin: string) => (assistant = { ...assistant, skin }),
  },
  assistantSize: {
    key: ASSISTANT_SIZE_KEY,
    initial: 'small',
    get: () => assistant.size,
    put: (size: AssistantSize) => (assistant = { ...assistant, size }),
  },
} as const;
type Choice = keyof typeof CHOICES;
type ValueOf<C extends Choice> = Parameters<(typeof CHOICES)[C]['put']>[0];

/** Into the local copy and onto the screen. False when it was so already. */
function put<C extends Choice>(name: C, value: ValueOf<C>): boolean {
  const { key, initial, get, put: keep } = CHOICES[name];
  if (get() === value) return false;
  (keep as (v: ValueOf<C>) => void)(value);
  write(key, typeof value === 'boolean' ? (value ? 'on' : 'off') : value, value === initial);
  update();
  return true;
}
/** A choice of the person: for all devices of the account. */
function choose<C extends Choice>(name: C, value: ValueOf<C>): void {
  if (put(name, value)) noteLook(`app.${name}`, value);
}

registerLook({
  prefix: 'app.',
  whole: true,
  held: () => {
    const all = Object.entries(CHOICES);
    return all.some(([, c]) => c.get() !== c.initial)
      ? Object.fromEntries(all.map(([name, c]) => [name, c.get()]))
      : {};
  },
  // The type of `value` was checked (`fitsLook`).
  take: (name, value) => {
    if (Object.hasOwn(CHOICES, name))
      put(name as Choice, (value === undefined ? CHOICES[name as Choice].initial : value) as never);
  },
});

/** Back to the defaults on this device, nobody's choice (another account signs in). */
export function resetAppearance(): void {
  for (const name of Object.keys(CHOICES) as Choice[]) put(name, CHOICES[name].initial as never);
}

export const setThemePref = (next: ThemePref) => {
  if (shownTheme !== null) {
    shownTheme = null;
    update();
  }
  choose('theme', next);
};
export const setIconPref = (next: IconPref) => choose('icon', next);
export const setDiaryMacrosPref = (next: DiaryMacrosPref) => choose('diaryMacros', next);
export const setWeekStripPref = (next: WeekStripPref) => choose('weekStrip', next);
export const setWeekMarksPref = (next: WeekMarksPref) => choose('weekMarks', next);
export const setTeufelIcons = (on: boolean) => choose('teufelIcons', on);
export const setAssistantButton = (on: boolean) => choose('assistantButton', on);
export const setAssistantSkin = (skin: string) => choose('assistantSkin', skin);
export const setAssistantSize = (size: AssistantSize) => choose('assistantSize', size);

/** Shows a theme until the page loads anew, kept nowhere (the gallery `/design`). */
export function showTheme(next: ThemePref): void {
  shownTheme = next;
  update();
}

export function onAppearance(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}
export const currentAppearance = (): Appearance => current;

export function useAppearance(): Appearance {
  return useSyncExternalStore(onAppearance, currentAppearance);
}
