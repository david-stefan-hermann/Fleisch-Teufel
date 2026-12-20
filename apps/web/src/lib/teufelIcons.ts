/**
 * The devil drawings by Annabell Kästner (all rights reserved, `assets/teufel/LICENSE`): the one place that
 * loads them. All 59 drawings of the corporate design are in `assets/teufel/`, copied byte for byte
 * (checksums in `docs/logo/teufel-icons.sha256`); they appear only on `/more` and in the pattern until the
 * user decides otherwise, and only through `TeufelIcon`. `?no-inline` keeps every drawing a file of its
 * own (the JS carries only the URLs); a CSS `url()` takes the URL in double quotes all the same.
 */
const FILES = import.meta.glob<string>('../assets/teufel/*-[0-9].svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});

/** File names of the drawings without the extension (a test checks it against the folder). */
export const TEUFEL_ICON_NAMES = [
  'asche-1',
  'asche-2',
  'auge-1',
  'auge-pyramide-1',
  'ausrufezeichen-1',
  'blitz-1',
  'blitz-2',
  'cd-1',
  'daemonenschaedel-1',
  'datenbank-1',
  'datenbank-2',
  'dreizack-1',
  'erde-1',
  'festplatte-1',
  'flamme-1',
  'flamme-2',
  'flamme-3',
  'fluegel-1',
  'fluegel-2',
  'fluegel-3',
  'fluegel-4',
  'fluegel-5',
  'fragezeichen-1',
  'globus-1',
  'heiligenschein-1',
  'heiligenschein-2',
  'hoellenhund-1',
  'hoellentor-1',
  'hoerner-1',
  'hoerner-2',
  'hoerner-3',
  'kette-1',
  'kohle-1',
  'netzwerk-1',
  'netzwerkbuchse-1',
  'netzwerkstecker-1',
  'ouroboros-1',
  'pyramide-1',
  'rack-1',
  'sanduhr-1',
  'schaedel-1',
  'schaedel-2',
  'schild-1',
  'schild-2',
  'schloss-1',
  'schloss-2',
  'schluessel-1',
  'schwert-1',
  'schwert-2',
  'server-1',
  'server-2',
  'server-tower-1',
  'stecker-1',
  'stecker-2',
  'usb-1',
  'wind-1',
  'wolke-1',
  'wolke-2',
  'wolke-3',
] as const;

export type TeufelIconName = (typeof TEUFEL_ICON_NAMES)[number];

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.svg'.length);

export const TEUFEL_ICONS = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [nameOf(path), url]),
) as Record<TeufelIconName, string>;

/** The 20 drawings of the page pattern (`MUSTER_FT` of the corporate design, `muster-kachel.svg`). */
export const PATTERN_ICON_NAMES = [
  'flamme-1',
  'flamme-2',
  'flamme-3',
  'kohle-1',
  'hoerner-1',
  'hoerner-2',
  'hoerner-3',
  'fluegel-5',
  'fluegel-1',
  'heiligenschein-1',
  'blitz-1',
  'schwert-2',
  'dreizack-1',
  'daemonenschaedel-1',
  'pyramide-1',
  'auge-pyramide-1',
  'auge-1',
  'sanduhr-1',
  'ouroboros-1',
  'schluessel-1',
] as const satisfies readonly TeufelIconName[];

/**
 * Motifs the corporate design guide keeps for Avernus (server, network, lock, weather, signs): in the
 * folder, shown only in the gallery.
 */
export const AVERNUS_ICON_NAMES = [
  'ausrufezeichen-1',
  'cd-1',
  'datenbank-1',
  'datenbank-2',
  'erde-1',
  'festplatte-1',
  'fragezeichen-1',
  'globus-1',
  'netzwerk-1',
  'netzwerkbuchse-1',
  'netzwerkstecker-1',
  'rack-1',
  'schloss-1',
  'schloss-2',
  'server-1',
  'server-2',
  'server-tower-1',
  'stecker-1',
  'stecker-2',
  'usb-1',
  'wind-1',
  'wolke-1',
  'wolke-2',
  'wolke-3',
] as const satisfies readonly TeufelIconName[];
