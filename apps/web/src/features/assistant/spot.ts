/**
 * Where the person wants the assistant's button. A phone keeps the edge and the pixels from the top (`ft.assistant.pos`).
 * A computer keeps the edge and the share of the usable height, its windows differ in height, per account (`useStored`);
 * that value can change from outside at any time.
 */
import { useState } from 'react';
import { useComputer } from '@/hooks/useDesktop';
import { useStored } from '@/lib/deskStore';
import { atShare, shareOf, type Edge } from './place';

const KEY = 'ft.assistant.pos';

interface PhoneSpot {
  edge: Edge;
  /** Distance from the top of the visual viewport; Infinity: as low as allowed. */
  y: number;
}
interface ComputerSpot {
  edge: Edge;
  /** 0: as high as allowed, 1: as low. */
  at: number;
}

const COMPUTER_DEFAULT: ComputerSpot = { edge: 'right', at: 1 };

const isEdge = (v: unknown): v is Edge => v === 'left' || v === 'right';

function readPhone(): PhoneSpot {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PhoneSpot | null;
    if (v && isEdge(v.edge) && typeof v.y === 'number') return v;
  } catch {
    /* private mode or garbage: the default */
  }
  return { edge: 'right', y: Number.POSITIVE_INFINITY };
}

function writePhone(p: PhoneSpot) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* the position holds until the app is closed */
  }
}

/** The heights the button can be kept at: the visible area from `top`, without the bars that come and go. */
export interface Range {
  top: number;
  min: number;
  max: number;
}

export function useSpot({ top, min, max }: Range) {
  const computer = useComputer();
  const [phone, setPhone] = useState(readPhone);
  const [stored, setStored] = useStored<ComputerSpot>('assistant.place', COMPUTER_DEFAULT);
  // What comes from outside is not trusted.
  const desk = isEdge(stored?.edge) && Number.isFinite(stored.at) ? stored : COMPUTER_DEFAULT;
  return {
    edge: computer ? desk.edge : phone.edge,
    /** The wanted top of the button. */
    want: computer ? atShare(desk.at, min, max) : phone.y,
    /** Keeps the spot where it was dropped, `y` its top. */
    keep(edge: Edge, y: number) {
      if (computer) return setStored({ edge, at: shareOf(y, min, max) });
      const next = { edge, y: y - top };
      setPhone(next);
      writePhone(next);
    },
  };
}
