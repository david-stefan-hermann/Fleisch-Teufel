/**
 * The shot date of a photo from its EXIF data, and writing it into a JPEG made on a canvas. Pure
 * byte handling, no DOM: JPEG (APP1 segment) and HEIC/HEIF (the `Exif` item of the ISO-BMFF
 * container: `meta` → `iinf` names the item, `iloc` says where its bytes are).
 */

export interface ExifInfo {
  /** `DateTimeOriginal` (else `DateTimeDigitized`, else `DateTime`) as written: `yyyy:MM:dd HH:mm:ss`. */
  dateTime: string | null;
  /** `OffsetTimeOriginal` (`+01:00`), when the camera wrote it. */
  offset: string | null;
  /** 1 to 8, 1 = upright. */
  orientation: number | null;
}

const TAG_ORIENTATION = 0x0112;
const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_DATETIME_DIGITIZED = 0x9004;
const TAG_OFFSET_ORIGINAL = 0x9011;

const ascii = (b: Uint8Array, from: number, len: number) => {
  let s = '';
  for (let i = from; i < from + len && i < b.length; i++) {
    if (b[i] === 0) break;
    s += String.fromCharCode(b[i]!);
  }
  return s;
};

/** Reads a TIFF block (the content of an EXIF APP1 segment after `Exif\0\0`). */
export function parseTiff(b: Uint8Array): ExifInfo | null {
  if (b.length < 8) return null;
  const order = ascii(b, 0, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = order === 'II';
  const u16 = (o: number) => (o + 2 <= b.length ? view.getUint16(o, le) : null);
  const u32 = (o: number) => (o + 4 <= b.length ? view.getUint32(o, le) : null);
  if (u16(2) !== 42) return null;
  const tags = new Map<number, { type: number; count: number; at: number }>();
  const readIfd = (offset: number | null) => {
    const n = offset === null ? null : u16(offset);
    if (offset === null || n === null || n > 500) return;
    for (let i = 0; i < n; i++) {
      const e = offset + 2 + i * 12;
      const tag = u16(e);
      const type = u16(e + 2);
      const count = u32(e + 4);
      if (tag === null || type === null || count === null) return;
      tags.set(tag, { type, count, at: e + 8 });
    }
  };
  readIfd(u32(4));
  const exifPtr = tags.get(TAG_EXIF_IFD);
  if (exifPtr) readIfd(u32(exifPtr.at));
  const text = (tag: number): string | null => {
    const t = tags.get(tag);
    if (!t || t.type !== 2) return null;
    const at = t.count <= 4 ? t.at : u32(t.at);
    if (at === null) return null;
    return ascii(b, at, t.count).trim() || null;
  };
  const o = tags.get(TAG_ORIENTATION);
  const orientation = o && o.type === 3 ? u16(o.at) : null;
  const dateTime = [TAG_DATETIME_ORIGINAL, TAG_DATETIME_DIGITIZED, TAG_DATETIME]
    .map(text)
    .find((v) => v && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}(:\d{2})?$/.test(v) && !v.startsWith('0000'));
  return {
    dateTime: dateTime ?? null,
    offset: text(TAG_OFFSET_ORIGINAL),
    orientation: orientation && orientation >= 1 && orientation <= 8 ? orientation : null,
  };
}

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8;

/** EXIF of a JPEG (the first APP1 segment with `Exif\0\0`). */
export function exifFromJpeg(b: Uint8Array): ExifInfo | null {
  if (!isJpeg(b)) return null;
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) return null;
    const marker = b[p + 1]!;
    if (marker === 0xff) {
      p++; // fill byte
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image, start of scan
    const len = (b[p + 2]! << 8) | b[p + 3]!;
    if (len < 2) return null;
    if (marker === 0xe1 && ascii(b, p + 4, 4) === 'Exif' && b[p + 8] === 0 && b[p + 9] === 0)
      return parseTiff(b.subarray(p + 10, Math.min(b.length, p + 2 + len)));
    p += 2 + len;
  }
  return null;
}

interface Box {
  type: string;
  /** Start of the content (after the header). */
  start: number;
  end: number;
}

function* boxes(b: Uint8Array, from: number, to: number): Generator<Box> {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = from;
  while (p + 8 <= to) {
    let size = view.getUint32(p);
    const type = ascii(b, p + 4, 4);
    let header = 8;
    if (size === 1) {
      if (p + 16 > to) return;
      size = Number(view.getBigUint64(p + 8));
      header = 16;
    } else if (size === 0) size = to - p;
    if (size < header) return;
    yield { type, start: p + header, end: Math.min(to, p + size) };
    p += size;
  }
}

/** Whether the bytes start like an ISO-BMFF image (HEIC, HEIF, AVIF). */
export function isHeif(b: Uint8Array): boolean {
  return b.length > 12 && ascii(b, 4, 4) === 'ftyp';
}

/**
 * Where the `Exif` item of a HEIC lies in the file (from `iloc`), or null. Its bytes may lie beyond
 * the part read first; the caller reads that range and hands it to `exifFromHeifItem`.
 */
export function heifExifRange(b: Uint8Array): { offset: number; length: number } | null {
  if (!isHeif(b)) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const meta = [...boxes(b, 0, b.length)].find((x) => x.type === 'meta');
  if (!meta) return null;
  const inner = [...boxes(b, meta.start + 4, meta.end)]; // full box: version and flags first
  const iinf = inner.find((x) => x.type === 'iinf');
  const iloc = inner.find((x) => x.type === 'iloc');
  if (!iinf || !iloc) return null;

  let exifId: number | null = null;
  const iinfVersion = b[iinf.start]!;
  const entriesAt = iinf.start + 4 + (iinfVersion === 0 ? 2 : 4);
  for (const infe of boxes(b, entriesAt, iinf.end)) {
    if (infe.type !== 'infe') continue;
    const v = b[infe.start]!;
    if (v < 2) continue;
    const id = v === 2 ? view.getUint16(infe.start + 4) : view.getUint32(infe.start + 4);
    const typeAt = infe.start + 4 + (v === 2 ? 2 : 4) + 2;
    if (ascii(b, typeAt, 4) === 'Exif') {
      exifId = id;
      break;
    }
  }
  if (exifId === null) return null;

  const v = b[iloc.start]!;
  let p = iloc.start + 4;
  const sizes1 = b[p]!;
  const sizes2 = b[p + 1]!;
  p += 2;
  const offsetSize = sizes1 >> 4;
  const lengthSize = sizes1 & 15;
  const baseSize = sizes2 >> 4;
  const indexSize = v === 1 || v === 2 ? sizes2 & 15 : 0;
  const read = (size: number): number => {
    let n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + b[p + i]!;
    p += size;
    return n;
  };
  const count = read(v < 2 ? 2 : 4);
  for (let i = 0; i < count && p < iloc.end; i++) {
    const id = read(v < 2 ? 2 : 4);
    const method = v === 1 || v === 2 ? read(2) & 15 : 0;
    read(2); // data reference index
    const base = read(baseSize);
    const extents = read(2);
    let first: { offset: number; length: number } | null = null;
    for (let e = 0; e < extents; e++) {
      if (indexSize) read(indexSize);
      const offset = read(offsetSize);
      const length = read(lengthSize);
      first ??= { offset: base + offset, length };
    }
    // Only items stored in the file itself (construction method 0).
    if (id === exifId) return method === 0 && first ? first : null;
  }
  return null;
}

/** EXIF of a HEIF `Exif` item: 4 bytes offset to the TIFF header, then (usually `Exif\0\0`) the TIFF. */
export function exifFromHeifItem(item: Uint8Array): ExifInfo | null {
  if (item.length < 8) return null;
  const skip = new DataView(item.buffer, item.byteOffset, item.byteLength).getUint32(0);
  if (4 + skip >= item.length) return null;
  return parseTiff(item.subarray(4 + skip));
}

/** EXIF from the first bytes of a JPEG or a HEIC whose `Exif` item lies within them. */
export function parseExif(b: Uint8Array): ExifInfo | null {
  if (isJpeg(b)) return exifFromJpeg(b);
  const range = heifExifRange(b);
  if (range && range.offset + range.length <= b.length)
    return exifFromHeifItem(b.subarray(range.offset, range.offset + range.length));
  return null;
}

/** `yyyy-MM-ddTHH:mm` of an EXIF date (the camera's wall clock), or null. */
export function exifTakenAt(info: ExifInfo | null): string | null {
  const m = info?.dateTime && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(info.dateTime);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  // Reject impossible dates (month 13, 31 February).
  if (date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d) || Number(h) > 23 || Number(mi) > 59)
    return null;
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

/** Shortcut: the shot time of the first bytes of a photo, or null. */
export function parseExifDate(b: Uint8Array): string | null {
  return exifTakenAt(parseExif(b));
}

/**
 * Writes `DateTimeOriginal` (`takenAt`, seconds 00) and `Orientation = 1` into a JPEG made on a
 * canvas (which has no EXIF and is already upright): an APP1 segment after SOI (after JFIF's APP0
 * when there is one). So downloaded photos sort by their shot date in every gallery.
 */
/** The JPEG without its EXIF segments (APP1 "Exif") among the leading APPn segments. */
function withoutExif(jpeg: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [jpeg.subarray(0, 2)];
  let at = 2;
  let dropped = false;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff && jpeg[at + 1]! >= 0xe0 && jpeg[at + 1]! <= 0xef) {
    const end = at + 2 + ((jpeg[at + 2]! << 8) | jpeg[at + 3]!);
    const exif =
      jpeg[at + 1] === 0xe1 &&
      jpeg[at + 4] === 0x45 &&
      jpeg[at + 5] === 0x78 &&
      jpeg[at + 6] === 0x69 &&
      jpeg[at + 7] === 0x66;
    if (exif) dropped = true;
    else keep.push(jpeg.subarray(at, end));
    at = end;
  }
  if (!dropped) return jpeg;
  keep.push(jpeg.subarray(at));
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0));
  let o = 0;
  for (const k of keep) {
    out.set(k, o);
    o += k.length;
  }
  return out;
}

export function writeExifDate(source: Uint8Array, takenAt: string): Uint8Array {
  if (!isJpeg(source)) return source;
  const jpeg = withoutExif(source);
  const value = `${takenAt.slice(0, 4)}:${takenAt.slice(5, 7)}:${takenAt.slice(8, 10)} ${takenAt.slice(11, 16)}:00`;
  const tiff = new Uint8Array(76);
  const v = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49]); // "II", little endian
  v.setUint16(2, 42, true);
  v.setUint32(4, 8, true); // IFD0
  // IFD0: Orientation, pointer to the Exif IFD
  v.setUint16(8, 2, true);
  v.setUint16(10, TAG_ORIENTATION, true);
  v.setUint16(12, 3, true); // SHORT
  v.setUint32(14, 1, true);
  v.setUint16(18, 1, true);
  v.setUint16(22, TAG_EXIF_IFD, true);
  v.setUint16(24, 4, true); // LONG
  v.setUint32(26, 1, true);
  v.setUint32(30, 38, true);
  v.setUint32(34, 0, true); // no next IFD
  // Exif IFD: DateTimeOriginal
  v.setUint16(38, 1, true);
  v.setUint16(40, TAG_DATETIME_ORIGINAL, true);
  v.setUint16(42, 2, true); // ASCII
  v.setUint32(44, 20, true);
  v.setUint32(48, 56, true);
  v.setUint32(52, 0, true);
  for (let i = 0; i < 19; i++) tiff[56 + i] = value.charCodeAt(i);
  tiff[75] = 0;

  const payload = 6 + tiff.length;
  const segment = new Uint8Array(4 + payload);
  segment.set([0xff, 0xe1, ((payload + 2) >> 8) & 0xff, (payload + 2) & 0xff]);
  segment.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // "Exif\0\0"
  segment.set(tiff, 10);

  let at = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) at = 4 + ((jpeg[4]! << 8) | jpeg[5]!);
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, at));
  out.set(segment, at);
  out.set(jpeg.subarray(at), at + segment.length);
  return out;
}
