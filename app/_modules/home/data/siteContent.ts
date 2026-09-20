/**
 * Site content contract — the admin panel (phase 2) will serve these from
 * the backend; the UI consumes the SHAPE, not the source. Demo values are
 * self-healing (always the upcoming Friday) so nothing ever goes stale.
 */

export interface LiveEventContent {
  titleFa: string;
  titleEn: string;
  artistFa: string;
  artistEn: string;
  startISO: string;
  endISO: string;
  /** v2: admin-provided poster; layered CSS art until then. */
  imageUrl?: string;
}

function nextWeekdayAt(weekday: number, hour: number, minute: number): Date {
  const date = new Date();
  const delta = (weekday - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + delta);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 7);
  return date;
}

/** DEMO: Fridays 20:00–23:00. */
export function getDemoLiveEvent(): LiveEventContent {
  const start = nextWeekdayAt(5, 20, 0);
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  return {
    titleFa: 'اجرای موسیقی زنده',
    titleEn: 'Live Music Night',
    artistFa: 'گروه آواز شب',
    artistEn: 'Night Song Ensemble',
    startISO: start.toISOString(),
    endISO: end.toISOString(),
  };
}
