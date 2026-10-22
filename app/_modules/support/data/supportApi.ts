/**
 * لایه داده پشتیبانی — تیکت واقعی روی بک‌اند؛ بدون سرور، پیش‌نویس محلی.
 * تیکت‌های مهمان با شماره موبایل گره می‌خورند و بعداً از هر دستگاهی
 * با همان شماره بازیابی می‌شوند.
 */
import { trpcClient } from '@api';

export interface TicketReplyView {
  id: string;
  author: 'STAFF' | 'CUSTOMER';
  body: string;
  createdAtISO: string;
}

export interface TicketView {
  id: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  rating: number | null;
  orderRef: string | null;
  createdAtISO: string;
  replies: TicketReplyView[];
}

const DRAFT_KEY = 'aram_support_local_v1';

export const STATUS_FA: Record<TicketView['status'], string> = {
  OPEN: 'باز',
  IN_PROGRESS: 'در حال بررسی',
  RESOLVED: 'حل شد',
};

export async function createTicket(input: {
  name?: string;
  phone?: string;
  subject: string;
  message: string;
  orderRef?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await trpcClient.aram.support.create.mutate({
      name: input.name,
      phone: input.phone,
      subject: input.subject,
      message: input.message,
      orderRef: input.orderRef,
      channel: 'WEB',
    });
    return { ok: true, message: `تیکت #${r.id.slice(0, 8)} ثبت شد — به‌زودی پاسخ می‌دهیم` };
  } catch {
    // حالت محلی — در localStorage نگه می‌داریم تا گم نشود
    if (typeof window !== 'undefined') {
      try {
        const drafts = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? '[]') as TicketView[];
        drafts.unshift({
          id: `local-${Date.now()}`,
          subject: input.subject,
          message: input.message,
          status: 'OPEN',
          rating: null,
          orderRef: input.orderRef ?? null,
          createdAtISO: new Date().toISOString(),
          replies: [],
        });
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts.slice(0, 10)));
      } catch {
        /* noop */
      }
    }
    return { ok: true, message: 'تیکت شما ذخیره شد (حالت نمایشی — سرور در دسترس نیست)' };
  }
}

export async function fetchMyTickets(phone: string): Promise<TicketView[]> {
  let live: TicketView[] = [];
  try {
    const rows = await trpcClient.aram.support.myTickets.query({ phone });
    live = rows.map((t) => ({
      id: t.id,
      subject: t.subject,
      message: t.message,
      status: t.status,
      rating: t.rating ?? null,
      orderRef: t.orderRef ?? null,
      createdAtISO: t.createdAt.toISOString(),
      replies: t.replies.map((r) => ({
        id: r.id,
        author: r.author as 'STAFF' | 'CUSTOMER',
        body: r.body,
        createdAtISO: r.createdAt.toISOString(),
      })),
    }));
  } catch {
    /* live unavailable */
  }
  let local: TicketView[] = [];
  if (typeof window !== 'undefined') {
    try {
      local = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? '[]') as TicketView[];
    } catch {
      local = [];
    }
  }
  return [...live, ...local].sort(
    (a, b) => new Date(b.createdAtISO).getTime() - new Date(a.createdAtISO).getTime()
  );
}

export async function replyTicket(ticketId: string, body: string): Promise<boolean> {
  try {
    await trpcClient.aram.support.reply.mutate({ ticketId, body, author: 'CUSTOMER' });
    return true;
  } catch {
    return false;
  }
}

export async function rateTicket(ticketId: string, stars: number, note?: string): Promise<boolean> {
  try {
    await trpcClient.aram.support.rate.mutate({ ticketId, stars, note });
    return true;
  } catch {
    return false;
  }
}
