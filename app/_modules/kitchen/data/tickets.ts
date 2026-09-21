import type {
  KitchenChannel,
  KitchenTicketContract,
  PaymentStatus,
  TicketStatus,
} from '@contracts';

/**
 * Kitchen board store + mock data layer (the module's ONLY data touchpoint).
 *
 * Today: an in-memory store seeded with demo tickets, mutated locally.
 * On melt day: `kitchen.listTickets` fills the same shape and
 * `kitchen.setOrderStatus` replaces the local mutations — components
 * change zero lines (see _api/README.md melt checklist).
 *
 * Persist deliberately ABSENT, unlike guest stores: the board mirrors
 * server truth; a reload is a re-sync, not a restore. Guest carts
 * survive reloads because the GUEST owns that data — the kitchen owns
 * nothing here.
 *
 * Seed happens post-mount on the client, so SSR HTML and the first
 * client render agree on an empty board — hydration-safe by
 * construction — and elapsed timers start from real client time.
 */
export type KitchenTicket = KitchenTicketContract;

/** The three stages the live board renders; terminal states leave it. */
type BoardStatus = Extract<TicketStatus, 'PENDING' | 'PREPARING' | 'READY'>;

const EMPTY: KitchenTicket[] = [];

let tickets: KitchenTicket[] = EMPTY;
let seeded = false;
let seq = 41;
let channelCycle = 0;

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeTickets(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTicketsSnapshot(): KitchenTicket[] {
  return tickets;
}

/** Stable server snapshot — always the same empty reference. */
export function getServerTicketsSnapshot(): KitchenTicket[] {
  return EMPTY;
}

function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function nextCode(): string {
  const code = `#${String(seq).padStart(3, '0')}`;
  seq += 1;
  return code;
}

/** Idempotent demo seed — six tickets across every stage and channel. */
export function seedDemoBoard(): void {
  if (seeded) return;
  seeded = true;
  tickets = [
    {
      id: 'ticket-035',
      code: '#035',
      status: 'PENDING',
      paymentStatus: 'PAID',
      channel: 'dine-in',
      createdAtISO: minutesAgoISO(3),
      tableLabel: 'تخت ۲',
      lines: [
        { productId: 'p-koobideh', nameFa: 'کباب کوبیده', nameEn: 'Koobideh Kebab', quantity: 2 },
        {
          productId: 'p-rice',
          nameFa: 'برنج زعفرانی',
          nameEn: 'Saffron Rice',
          quantity: 1,
          notes: 'بدون کره',
        },
      ],
    },
    {
      id: 'ticket-036',
      code: '#036',
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      channel: 'delivery',
      createdAtISO: minutesAgoISO(8),
      lines: [
        { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi', quantity: 1 },
        { productId: 'p-dood', nameFa: 'دوغ', nameEn: 'Doogh', quantity: 2 },
      ],
    },
    {
      id: 'ticket-037',
      code: '#037',
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      channel: 'pickup',
      createdAtISO: minutesAgoISO(1),
      lines: [
        { productId: 'p-pizza', nameFa: 'پیتزا مخصوص', nameEn: 'Special Pizza', quantity: 1 },
      ],
    },
    {
      id: 'ticket-038',
      code: '#038',
      status: 'PREPARING',
      paymentStatus: 'PAID',
      channel: 'dine-in',
      createdAtISO: minutesAgoISO(12),
      tableLabel: 'کابین ۱',
      lines: [
        { productId: 'p-joojeh', nameFa: 'جوجه کباب', nameEn: 'Joojeh Kebab', quantity: 3 },
        {
          productId: 'p-salad',
          nameFa: 'سالاد شیرازی',
          nameEn: 'Shirazi Salad',
          quantity: 1,
          notes: 'بدون پیاز',
        },
      ],
    },
    {
      id: 'ticket-039',
      code: '#039',
      status: 'PREPARING',
      paymentStatus: 'PARTIALLY_PAID',
      channel: 'delivery',
      createdAtISO: minutesAgoISO(6),
      lines: [
        { productId: 'p-kookoo', nameFa: 'کوکو سبزی', nameEn: 'Kookoo Sabzi', quantity: 2 },
      ],
    },
    {
      id: 'ticket-040',
      code: '#040',
      status: 'READY',
      paymentStatus: 'PAID',
      channel: 'dine-in',
      createdAtISO: minutesAgoISO(2),
      tableLabel: 'تخت ۵',
      lines: [{ productId: 'p-chai', nameFa: 'چای', nameEn: 'Tea', quantity: 4 }],
    },
  ];
  emit();
}

const NEXT_STATUS: Record<BoardStatus, TicketStatus> = {
  PENDING: 'PREPARING',
  PREPARING: 'READY',
  READY: 'COMPLETED',
};

/**
 * One-way advance PENDING → PREPARING → READY → COMPLETED. COMPLETED
 * leaves the live board (the backend keeps it for POS/history). Named
 * to mirror the future `kitchen.setOrderStatus` mutation.
 */
export function advanceTicket(id: string): void {
  const current = tickets.find((ticket) => ticket.id === id);
  if (current === undefined) return;
  // The live board only holds board statuses; the guard keeps the cast honest.
  if (!(current.status in NEXT_STATUS)) return;
  const next = NEXT_STATUS[current.status as BoardStatus];
  if (next === 'COMPLETED') {
    tickets = tickets.filter((ticket) => ticket.id !== id);
  } else {
    tickets = tickets.map((ticket) =>
      ticket.id === id ? { ...ticket, status: next } : ticket,
    );
  }
  emit();
}

/** Cancel from the first two stages only — terminal states leave the board. */
export function cancelTicket(id: string): void {
  const current = tickets.find((ticket) => ticket.id === id);
  if (current === undefined) return;
  if (current.status !== 'PENDING' && current.status !== 'PREPARING') return;
  tickets = tickets.filter((ticket) => ticket.id !== id);
  emit();
}

const CYCLE_CHANNELS: readonly KitchenChannel[] = ['dine-in', 'delivery', 'pickup'];
const CYCLE_TABLES: readonly string[] = ['تخت ۳', 'کابین ۲', 'تخت ۶'];
const DISHES: readonly { productId: string; nameFa: string; nameEn: string }[] = [
  { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi' },
  { productId: 'p-koobideh', nameFa: 'کباب کوبیده', nameEn: 'Koobideh Kebab' },
  { productId: 'p-pizza', nameFa: 'پیتزا مخصوص', nameEn: 'Special Pizza' },
  { productId: 'p-kookoo', nameFa: 'کوکو سبزی', nameEn: 'Kookoo Sabzi' },
  { productId: 'p-falafel', nameFa: 'فلافل', nameEn: 'Falafel' },
];

/**
 * Demo-only: spawns a fresh PENDING ticket so the board can be exercised
 * without a real guest order. REMOVE AT MELT — real tickets arrive via
 * kitchen.listTickets polling/subscription.
 */
export function spawnSimulatedTicket(): void {
  const index = channelCycle % CYCLE_CHANNELS.length;
  const channel = CYCLE_CHANNELS[index];
  if (channel === undefined) return;
  channelCycle += 1;

  const dish = DISHES[index % DISHES.length];
  if (dish === undefined) return;

  const lines: KitchenTicketContract['lines'] = [
    {
      productId: dish.productId,
      nameFa: dish.nameFa,
      nameEn: dish.nameEn,
      quantity: (index % 2) + 1,
    },
  ];

  const paymentStatus: PaymentStatus =
    channel === 'delivery' ? 'UNPAID' : index % 2 === 0 ? 'PAID' : 'UNPAID';

  let tableLabel: string | undefined;
  if (channel === 'dine-in') {
    tableLabel = CYCLE_TABLES[index % CYCLE_TABLES.length];
  }

  const ticket: KitchenTicket = {
    id: `sim-${Date.now()}`,
    code: nextCode(),
    status: 'PENDING',
    paymentStatus,
    channel,
    createdAtISO: new Date().toISOString(),
    lines,
    tableLabel,
  };

  tickets = [ticket, ...tickets];
  emit();
}
