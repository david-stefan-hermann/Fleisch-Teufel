import 'fake-indexeddb/auto';
import { configure } from '@testing-library/react';

// The full suite runs every file at once on all cores, and a step of a page test is real IndexedDB work
// plus a re-render: the library's 1 s ceiling for `findBy` and `waitFor` was too tight there (a different
// test failed in each full run). The waits still end as soon as the screen is ready; `testTimeout` in
// `vitest.config.ts` leaves room for a few such waits.
configure({ asyncUtilTimeout: 5000 });

// The page tests are those of a phone, but jsdom answers like a computer with a mouse (`hooks/useDesktop.ts`). A test of the
// desktop variant says so itself.
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) => real(/hover: hover|pointer: fine/.test(query) ? 'not all' : query);
}
