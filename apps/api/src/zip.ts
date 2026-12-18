/**
 * A ZIP writer without dependencies for the photo archive: method STORE (JPEGs do not shrink),
 * streamed one entry at a time, so never more than one file is in memory. No ZIP64: the archive must
 * stay below 4 GB (`MEDIA_QUOTA_MB` is capped at 3 500).
 */
import { crc32 } from 'node:zlib';

export interface ZipEntry {
  /** Path inside the archive (`/` as separator). */
  name: string;
  /** Local wall time of the file (shown by unzip tools). */
  date: Date;
  bytes: Uint8Array;
}

/** MS-DOS time and date of a local moment (2 s resolution, years 1980 to 2107). */
export function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const UTF8_FLAG = 0x0800;

function localHeader(name: Uint8Array, crc: number, size: number, dos: { time: number; date: number }) {
  const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0);
  h.writeUInt16LE(20, 4); // version needed
  h.writeUInt16LE(UTF8_FLAG, 6);
  h.writeUInt16LE(0, 8); // STORE
  h.writeUInt16LE(dos.time, 10);
  h.writeUInt16LE(dos.date, 12);
  h.writeUInt32LE(crc, 14);
  h.writeUInt32LE(size, 18);
  h.writeUInt32LE(size, 22);
  h.writeUInt16LE(name.length, 26);
  h.writeUInt16LE(0, 28);
  return h;
}

function centralHeader(
  name: Uint8Array,
  crc: number,
  size: number,
  dos: { time: number; date: number },
  offset: number,
) {
  const h = Buffer.alloc(46);
  h.writeUInt32LE(0x02014b50, 0);
  h.writeUInt16LE(20, 4); // made by
  h.writeUInt16LE(20, 6); // needed
  h.writeUInt16LE(UTF8_FLAG, 8);
  h.writeUInt16LE(0, 10);
  h.writeUInt16LE(dos.time, 12);
  h.writeUInt16LE(dos.date, 14);
  h.writeUInt32LE(crc, 16);
  h.writeUInt32LE(size, 20);
  h.writeUInt32LE(size, 24);
  h.writeUInt16LE(name.length, 28);
  // extra, comment, disk, internal attributes 0
  h.writeUInt32LE(0, 38); // external attributes
  h.writeUInt32LE(offset, 42);
  return h;
}

/**
 * The archive as a byte stream. Each entry is written as local header plus data (sizes and CRC are
 * known, so no data descriptor is needed), the central directory at the end.
 */
export function zipStream(entries: AsyncIterable<ZipEntry>): ReadableStream<Uint8Array> {
  const iterator = entries[Symbol.asyncIterator]();
  const central: Buffer[] = [];
  let offset = 0;
  let count = 0;
  let done = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (done) return;
      const next = await iterator.next();
      if (!next.done) {
        const e = next.value;
        const name = Buffer.from(e.name, 'utf8');
        const crc = crc32(e.bytes) >>> 0;
        const dos = dosDateTime(e.date);
        const size = e.bytes.length;
        if (offset + 30 + name.length + size > 0xffffffff) throw new Error('zip_too_large');
        central.push(centralHeader(name, crc, size, dos, offset), name);
        const head = localHeader(name, crc, size, dos);
        controller.enqueue(new Uint8Array(Buffer.concat([head, name])));
        controller.enqueue(e.bytes);
        offset += head.length + name.length + size;
        count++;
        return;
      }
      done = true;
      const dir = Buffer.concat(central);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(count, 8);
      end.writeUInt16LE(count, 10);
      end.writeUInt32LE(dir.length, 12);
      end.writeUInt32LE(offset, 16);
      controller.enqueue(new Uint8Array(Buffer.concat([dir, end])));
      controller.close();
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
