import { useEffect, useState } from 'react';

/**
 * Board-level wall-clock pulse: ONE interval for the whole board instead
 * of one per ticket card. Minute-granular urgency needs no faster beat,
 * and a single timer keeps re-renders predictable.
 */
export function useElapsedTick(intervalMs: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return tick;
}
