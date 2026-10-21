/**
 * Live-order tracking — pure, timestamp-based state machine.
 *
 * DESIGN: placeOrder() plans the WHOLE journey as ISO timestamps once
 * (placed → confirmed → ready → handoff → done). Every later render
 * DERIVES the current stage from Date.now() — no timers mutate the
 * store, a refresh always shows the correct state, and the same math
 * runs in tests. The backend melt swaps planTracking() for real kitchen
 * events; every consumer keeps working unchanged.
 *
 * `?fast=1` compresses all durations ×8 for demos and sandbox checks —
 * a full journey finishes in ~1 minute without feeling fake on screen.
 */

export type TrackChannel = 'delivery' | 'dine-in' | 'pickup';

export type TrackStage = 'placed' | 'confirmed' | 'ready' | 'handoff' | 'done';

export const TRACK_STAGES: readonly TrackStage[] = [
  'placed',
  'confirmed',
  'ready',
  'handoff',
  'done',
] as const;

export interface TrackingPlan {
  channel: TrackChannel;
  /** Dine-in only — display label, e.g. «تخت ۳». */
  tableLabel?: string;
  placedAtISO: string;
  /** Chef accepted the order — kitchen starts. */
  confirmAtISO: string;
  /** Kitchen finished — plating/packing begins. */
  readyAtISO: string;
  /** Waiter took the tray / courier picked it up / pickup counter ready. */
  handoffAtISO: string;
  /** Served at the table / delivered to the door / handed over. */
  doneAtISO: string;
  /** ETA quoted to the guest at placement, in minutes. */
  etaMinutes: number;
}

export interface TrackingStageInfo {
  stage: TrackStage;
  /** 0-based index into TRACK_STAGES. */
  index: number;
  /** Milliseconds remaining until the NEXT milestone (0 when done). */
  nextInMs: number;
  /** 0..1 overall journey progress — drives the fill line. */
  progress: number;
}

/* ── planning ──────────────────────────────────────────────────────── */

const DEMO_QUERY = 'fast';

function demoFactor(): number {
  try {
    return new URLSearchParams(window.location.search).has(DEMO_QUERY) ? 8 : 1;
  } catch {
    return 1;
  }
}

const MIN = 60_000;
const SEC = 1_000;

/** Real-feeling durations (ms) per channel — compressed by demoFactor. */
function durations(channel: TrackChannel, maxPrepMinutes: number): {
  confirm: number;
  cook: number;
  handoff: number;
  done: number;
} {
  const factor = demoFactor();
  const cookMs = Math.max(3 * MIN, maxPrepMinutes * MIN) / factor;
  const base = {
    confirm: 40 * SEC / factor,
    cook: cookMs,
    handoff: 0,
    done: 0,
  };
  if (channel === 'dine-in') {
    base.handoff = 45 * SEC / factor;   // tray leaves the pass quickly
    base.done = 2 * MIN / factor;       // walk to the table + serve
  } else if (channel === 'delivery') {
    base.handoff = 2 * MIN / factor;    // packing + courier claim
    base.done = 12 * MIN / factor;      // the ride to the door
  } else {
    base.handoff = 30 * SEC / factor;   // pickup counter staging
    base.done = 4 * MIN / factor;       // guest walks in
  }
  return base;
}

/** Plans the full journey from placement — call once at order creation. */
export function planTracking(input: {
  channel: TrackChannel;
  placedAt?: Date;
  lines: { prepMinutes?: number }[];
  tableLabel?: string;
}): TrackingPlan {
  const placed = input.placedAt ?? new Date();
  const maxPrep = Math.max(
    12,
    ...input.lines.map((line) => line.prepMinutes ?? 15),
  );
  const d = durations(input.channel, maxPrep);
  const t = (offsetMs: number): string =>
    new Date(placed.getTime() + offsetMs).toISOString();

  const confirm = d.confirm;
  const ready = confirm + d.cook;
  const handoff = ready + d.handoff;
  const done = handoff + d.done;

  return {
    channel: input.channel,
    tableLabel: input.tableLabel,
    placedAtISO: placed.toISOString(),
    confirmAtISO: t(confirm),
    readyAtISO: t(ready),
    handoffAtISO: t(handoff),
    doneAtISO: t(done),
    etaMinutes: Math.ceil((done) / MIN),
  };
}

/* ── derivation ────────────────────────────────────────────────────── */

const STAGE_END_KEYS = ['confirmAtISO', 'readyAtISO', 'handoffAtISO', 'doneAtISO'] as const;

function stageEndAt(plan: TrackingPlan, stageIndex: number): number {
  const key = STAGE_END_KEYS[stageIndex];
  return new Date(plan[key]).getTime();
}

/** Derives the live stage from wall-clock — pure, no side effects. */
export function trackingStage(plan: TrackingPlan, now: number): TrackingStageInfo {
  const start = new Date(plan.placedAtISO).getTime();
  const end = new Date(plan.doneAtISO).getTime();

  for (let index = 0; index < STAGE_END_KEYS.length; index += 1) {
    if (now < stageEndAt(plan, index)) {
      return {
        stage: TRACK_STAGES[index],
        index,
        nextInMs: stageEndAt(plan, index) - now,
        progress: Math.min(1, Math.max(0, (now - start) / (end - start))),
      };
    }
  }

  return {
    stage: 'done',
    index: TRACK_STAGES.length - 1,
    nextInMs: 0,
    progress: 1,
  };
}

/** mm:ss wall display for a ms duration («۰۹:۴۲»-style LTR digits). */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** A tracking plan whose journey has fully elapsed. */
export function isTrackingFinished(plan: TrackingPlan, now: number): boolean {
  return now >= new Date(plan.doneAtISO).getTime();
}
