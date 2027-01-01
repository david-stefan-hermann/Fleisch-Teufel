/** "102,5+kim" as "102,5+Kim". */
export const loadText = (load: string): string =>
  load.replace(/\+(\p{L})/u, (_, c: string) => `+${c.toUpperCase()}`);
