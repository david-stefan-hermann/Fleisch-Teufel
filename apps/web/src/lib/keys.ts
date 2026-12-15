import type { KeyboardEvent } from 'react';

/**
 * True while an input method (Japanese, Chinese, Korean) is composing: its Enter confirms a word and must not
 * submit. Safari has already ended the composition when that keydown arrives (WebKit bug 165004), there only
 * the key code 229 tells.
 */
export const isComposingKey = (e: KeyboardEvent) => e.nativeEvent.isComposing || e.keyCode === 229;
