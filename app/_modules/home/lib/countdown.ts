/**
 * Pure event-countdown logic — no React, no clock reads, testable.
 */

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export type EventPhase =
  | { kind: 'upcoming'; parts: CountdownParts }
  | { kind: 'live' }
  | { kind: 'done' };

export function getEventPhase(now: Date, start: Date, end: Date): EventPhase {
  const nowMs = now.getTime();
  if (nowMs >= end.getTime()) return { kind: 'done' };
  if (nowMs >= start.getTime()) return { kind: 'live' };

  let remaining = start.getTime() - nowMs;
  const days = Math.floor(remaining / 86_400_000);
  remaining -= days * 86_400_000;
  const hours = Math.floor(remaining / 3_600_000);
  remaining -= hours * 3_600_000;
  const minutes = Math.floor(remaining / 60_000);
  remaining -= minutes * 60_000;
  const seconds = Math.floor(remaining / 1_000);

  return { kind: 'upcoming', parts: { days, hours, minutes, seconds } };
}
