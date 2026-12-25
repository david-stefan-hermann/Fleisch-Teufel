/**
 * The `name` of a field that must get no autofill offer. Safari ignores `autocomplete="off"` for contacts and
 * passwords and guesses from the label, the placeholder and the text near the field; a field named "search" is left
 * alone. `ui/input` and `ui/textarea` set it for every field with `autoComplete="off"` (an own `name` wins); a
 * field with a purpose (`username`, `current-password`, `new-password`, `bday`) gets none and keeps its autofill.
 */
export const autofillName = (autoComplete: string | undefined) =>
  autoComplete === 'off' ? 'search' : undefined;
