import { useMemo } from 'react';
import { useDesk } from '../data/deskData';
import { glucoseRangeOf, type GlucoseRange } from './readings';

/** The range of this account (settings); the same object until a limit changes. */
export function useGlucoseRange(): GlucoseRange {
  const { glucoseLowMmol, glucoseHighMmol } = useDesk().settings;
  return useMemo(
    () => glucoseRangeOf({ glucoseLowMmol, glucoseHighMmol }),
    [glucoseLowMmol, glucoseHighMmol],
  );
}
