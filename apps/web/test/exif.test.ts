import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  exifFromHeifItem,
  exifFromJpeg,
  heifExifRange,
  parseExif,
  parseExifDate,
  writeExifDate,
} from '@/lib/exif';

const fixture = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, 'fixtures/exif', name)));

describe('EXIF date', () => {
  it('reads date, offset and orientation of a big-endian JPEG', () => {
    expect(parseExif(fixture('jpeg-exif-be.jpg'))).toEqual({
      dateTime: '2026:11:28 07:42:13',
      offset: '+01:00',
      orientation: 6,
    });
    expect(parseExifDate(fixture('jpeg-exif-be.jpg'))).toBe('2026-11-28T07:42');
  });

  it('finds nothing in a JPEG without EXIF or in other bytes', () => {
    expect(parseExif(fixture('jpeg-no-exif.jpg'))).toBeNull();
    expect(parseExifDate(new TextEncoder().encode('hello world, no image'))).toBeNull();
    expect(parseExifDate(new Uint8Array(0))).toBeNull();
  });

  it('reads the Exif item of a HEIC (iloc version 0 and 1)', () => {
    expect(parseExifDate(fixture('heic-exif.heic'))).toBe('2026-12-01T21:05');
    expect(parseExifDate(fixture('heic-exif-iloc1.heic'))).toBe('2026-12-01T21:05');
  });

  it('names the range of a HEIC Exif item beyond the bytes read first', () => {
    const file = fixture('heic-exif.heic');
    const range = heifExifRange(file)!;
    expect(range.offset + range.length).toBe(file.length);
    const head = file.subarray(0, range.offset);
    expect(parseExif(head)).toBeNull();
    expect(heifExifRange(head)).toEqual(range);
    expect(exifFromHeifItem(file.subarray(range.offset, range.offset + range.length))?.dateTime).toBe(
      '2026:12:01 21:05:00',
    );
  });

  it('writes DateTimeOriginal and Orientation 1 into a canvas JPEG and reads it back', () => {
    const plain = fixture('jpeg-no-exif.jpg');
    const out = writeExifDate(plain, '2026-12-03T07:05');
    expect(out.length).toBe(plain.length + 86);
    expect(exifFromJpeg(out)).toEqual({ dateTime: '2026:12:03 07:05:00', offset: null, orientation: 1 });
    // JFIF stays the first segment
    expect([out[2], out[3]]).toEqual([0xff, 0xe0]);
    // the image data is untouched
    expect(out.subarray(out.length - 100)).toEqual(plain.subarray(plain.length - 100));
  });

  it('replaces an EXIF segment that is already there (a time changed after the upload)', () => {
    const first = writeExifDate(fixture('jpeg-exif-be.jpg'), '2026-12-03T07:05');
    const again = writeExifDate(first, '2026-12-04T21:30');
    expect(again.length).toBe(first.length);
    expect(parseExif(again)).toEqual({ dateTime: '2026:12:04 21:30:00', offset: null, orientation: 1 });
    const exifSegments = [...again.keys()].filter(
      (i) => again[i] === 0xff && again[i + 1] === 0xe1 && again[i + 4] === 0x45 && again[i + 5] === 0x78,
    );
    expect(exifSegments).toHaveLength(1);
  });

  it('rejects impossible dates', () => {
    const out = writeExifDate(fixture('jpeg-no-exif.jpg'), '2026-02-31T07:05');
    expect(parseExifDate(out)).toBeNull();
  });
});
