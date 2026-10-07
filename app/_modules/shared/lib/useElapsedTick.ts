'use client';

import { useEffect, useState } from 'react';

/**
 * Wall-clock pulse for live surfaces: ONE interval per mounted view
 * instead of one per card/row. Minute-granular urgency needs no faster
 * beat, and a single timer keeps re-renders predictable. Returns a
 * monotonically increasing tick — read Date.now() during render to
 * derive fresh values (elapsed minutes, live durations).
 */
export function useElapsedTick(intervalMs: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return tick;
}