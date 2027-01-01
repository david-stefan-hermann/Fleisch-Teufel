const pad = (n: number) => String(n).padStart(2, '0');

/** "05:07", from an hour on "1:05:07". */
export function clockText(ms: number): string {
  const s = Math.floor(ms / 1000);
  const tail = `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  return s >= 3600 ? `${Math.floor(s / 3600)}:${tail}` : tail;
}
