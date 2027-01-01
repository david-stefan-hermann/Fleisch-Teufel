/** "102,5+kim" as "102,5+Kim". */
export const loadText = (load: string): string =>
  load.replace(/\+(\p{L})/u, (_, c: string) => `+${c.toUpperCase()}`);

/** The colours of rubber bands that complete while typed and get a dot; of two with the same start the first wins. */
export const BANDS = [
  ...['noir', 'lila', 'rot', 'rosa', 'blau', 'braun', 'gelb', 'grün', 'grau', 'orange', 'schwarz'],
  ...['violett', 'weiß'],
] as const;
