/**
 * Pure service-hours logic — no React, no clock reads, fully testable.
 * v1 windows are demo config; they move to the Shop model after the melt.
 */

export interface ServiceWindow {
  key: 'lunch' | 'dinner';
  startMin: number;
  endMin: number;
}

export const SERVICE_WINDOWS: ServiceWindow[] = [
  { key: 'lunch', startMin: 12 * 60, endMin: 15 * 60 },
  { key: 'dinner', startMin: 19 * 60, endMin: 23 * 60 + 30 },
];

export const LUNCH_START_MIN = SERVICE_WINDOWS[0].startMin;

export type ServicePhase =
  | { kind: 'open'; window: 'lunch' | 'dinner'; endMin: number }
  | { kind: 'beforeService'; nextStartMin: number }
  | { kind: 'closedAfterLast' };

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function getServiceStatus(minutes: number): ServicePhase {
  for (const window of SERVICE_WINDOWS) {
    if (minutes >= window.startMin && minutes < window.endMin) {
      return { kind: 'open', window: window.key, endMin: window.endMin };
    }
  }
  for (const window of SERVICE_WINDOWS) {
    if (minutes < window.startMin) {
      return { kind: 'beforeService', nextStartMin: window.startMin };
    }
  }
  return { kind: 'closedAfterLast' };
}

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/** 1170 → «۱۹:۳۰» (fa) / 19:30 (en) */
export function formatClock(minutes: number, lang: 'fa' | 'en'): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  const base = `${h}:${m}`;
  return lang === 'fa' ? base.replace(/\d/g, (d) => FA_DIGITS[Number(d)]) : base;
}
