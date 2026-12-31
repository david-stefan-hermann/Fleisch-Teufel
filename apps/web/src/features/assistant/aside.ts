/**
 * Whether the assistant's button is put aside: a narrow tab at its edge. Two things decide, and they never write over each other:
 *
 * - The person's choice (`everywhere`): it holds on every page until it is changed. A phone keeps it on the device
 *   (`ft.assistant.aside`), a computer per account (`useStored`), where it can change from outside at any time.
 * - A page that puts it aside by itself: a shopping list, and every page without a free spot for it (the camera).
 *   Opened there it stays open for this visit (`openedOn`); put aside again it is as on entering. Neither changes
 *   the choice for the other pages, so leaving brings back what was there before.
 */
import { useState } from 'react';
import { useComputer } from '@/hooks/useDesktop';
import { useStored } from '@/lib/deskStore';

export interface AsideChoice {
  everywhere: boolean;
  /** The path of the page that puts it aside, where the person opened it. */
  openedOn: string | null;
}

/** `auto`: the page puts the button aside by itself. */
export const isAside = (c: AsideChoice, path: string, auto: boolean) =>
  c.openedOn !== path && (auto || c.everywhere);

export const chooseAside = (c: AsideChoice, path: string, auto: boolean, aside: boolean): AsideChoice =>
  auto ? { ...c, openedOn: aside ? null : path } : { everywhere: aside, openedOn: null };

/** The page of one shopping list. */
export const isAsidePage = (path: string) => /^\/shopping\/(?!access$)[^/]+$/.test(path);

const KEY = 'ft.assistant.aside';

function readPhone(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // private mode: open
  }
}

export interface Aside {
  /** `noRoom`: the page has no free spot for the button. */
  is: (noRoom: boolean) => boolean;
  choose: (aside: boolean, noRoom: boolean) => void;
}

export function useAside(path: string): Aside {
  const computer = useComputer();
  const [phone, setPhone] = useState(readPhone);
  const [desk, setDesk] = useStored('assistant.aside', false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const everywhere = computer ? desk === true : phone;
  // The visit is over: the next one begins as every other.
  if (openedOn !== null && openedOn !== path) setOpenedOn(null);
  const choice: AsideChoice = { everywhere, openedOn };
  const byPage = isAsidePage(path);
  const choose = (aside: boolean, noRoom: boolean) => {
    const next = chooseAside(choice, path, byPage || noRoom, aside);
    setOpenedOn(next.openedOn);
    if (computer) return setDesk(next.everywhere);
    setPhone(next.everywhere);
    try {
      localStorage.setItem(KEY, next.everywhere ? '1' : '0');
    } catch {
      /* the choice holds until the app is closed */
    }
  };
  return { is: (noRoom) => isAside(choice, path, byPage || noRoom), choose };
}
