/**
 * The devil drawings by Annabell Kästner (all rights reserved, `assets/teufel/LICENSE`): the one place that
 * imports them. Show them only through `TeufelIcon`. Vite inlines the files under 4 kB as URL-encoded
 * data URIs (with spaces and single quotes), so a CSS `url()` always needs double quotes.
 */
import asche1 from '@/assets/teufel/asche-1.svg';
import auge1 from '@/assets/teufel/auge-1.svg';
import augePyramide1 from '@/assets/teufel/auge-pyramide-1.svg';
import blitz1 from '@/assets/teufel/blitz-1.svg';
import daemonenschaedel1 from '@/assets/teufel/daemonenschaedel-1.svg';
import dreizack1 from '@/assets/teufel/dreizack-1.svg';
import flamme1 from '@/assets/teufel/flamme-1.svg';
import fluegel5 from '@/assets/teufel/fluegel-5.svg';
import hoerner1 from '@/assets/teufel/hoerner-1.svg';
import kohle1 from '@/assets/teufel/kohle-1.svg';
import ouroboros1 from '@/assets/teufel/ouroboros-1.svg';
import pyramide1 from '@/assets/teufel/pyramide-1.svg';
import sanduhr1 from '@/assets/teufel/sanduhr-1.svg';
import schluessel1 from '@/assets/teufel/schluessel-1.svg';
import schwert2 from '@/assets/teufel/schwert-2.svg';
import wolke1 from '@/assets/teufel/wolke-1.svg';

export const TEUFEL_ICONS = {
  'asche-1': asche1,
  'auge-1': auge1,
  'auge-pyramide-1': augePyramide1,
  'blitz-1': blitz1,
  'daemonenschaedel-1': daemonenschaedel1,
  'dreizack-1': dreizack1,
  'flamme-1': flamme1,
  'fluegel-5': fluegel5,
  'hoerner-1': hoerner1,
  'kohle-1': kohle1,
  'ouroboros-1': ouroboros1,
  'pyramide-1': pyramide1,
  'sanduhr-1': sanduhr1,
  'schluessel-1': schluessel1,
  'schwert-2': schwert2,
  'wolke-1': wolke1,
} satisfies Record<string, string>;

/** File names of the drawings without the extension. */
export type TeufelIconName = keyof typeof TEUFEL_ICONS;
