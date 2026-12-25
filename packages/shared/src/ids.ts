/**
 * UUID v7 (RFC 9562): 48-bit Unix ms timestamp + random bits. Time-ordered ids keep
 * B-tree inserts cheap and make "newest first" sorting by id possible.
 * A monotonic counter in `rand_a` keeps ids generated within the same millisecond ordered.
 */
let lastMs = -1;
let seq = 0;

export function uuidv7(now: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  if (now === lastMs) {
    seq = (seq + 1) & 0xfff;
  } else {
    lastMs = now;
    seq = bytes[6]! & 0x07; // random start, leaves room to count up
  }
  const ms = BigInt(now);
  for (let i = 0; i < 6; i++) bytes[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = 0x70 | ((seq >> 8) & 0x0f);
  bytes[7] = seq & 0xff;
  bytes[8] = 0x80 | (bytes[8]! & 0x3f);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/;

/**
 * Whether the record of id `a` was made after that of `b`. Programs may choose ids of their own, which say nothing about
 * their time: such a record counts as made before every one of the app (among themselves only the same on every device).
 */
export function madeAfter(a: string, b: string): boolean {
  const known = V7.test(a);
  return known === V7.test(b) ? a > b : known;
}

export function uuidv7Timestamp(id: string): number {
  return Number.parseInt(id.replace(/-/g, '').slice(0, 12), 16);
}
