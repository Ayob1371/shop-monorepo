'use client';

import { useState } from 'react';
import { Bike, CheckCircle2 } from 'lucide-react';
import { StarRating } from '@ui';
import { trpcClient } from '@api';
import type { OrderRecord } from '../hooks/useOrders';
import type { OrdersStrings } from '../lib/i18n';

/**
 * امتیازدهی به ارسال — درخواست مالک: «ستاره و نظر برای بخش ارسال هم باشد».
 * برای سفارش‌های تحویل‌شدهٔ پیک‌دار در کارت تاریخچه نشان داده می‌شود.
 * ضدتکرار با localStorage؛ شکستِ شبکه هم صفحه را نمی‌شکند (الگوی باشگاه).
 */

const RATED_KEY = 'aram.rated-deliveries';

function alreadyRated(orderId: string): boolean {
  try {
    const raw = localStorage.getItem(RATED_KEY);
    return raw ? (JSON.parse(raw) as string[]).includes(orderId) : false;
  } catch {
    return false;
  }
}

function markRated(orderId: string) {
  try {
    const raw = localStorage.getItem(RATED_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    localStorage.setItem(RATED_KEY, JSON.stringify([...list.slice(-99), orderId]));
  } catch {
    /* storage full/blocked — rating still went through */
  }
}

export function DeliveryRating({ order, t }: { order: OrderRecord; t: OrdersStrings }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [dismissed, setDismissed] = useState(alreadyRated(order.id));

  if (dismissed || state === 'done') {
    return state === 'done' ? (
      <p className="mt-3 flex items-center gap-1.5 rounded-2xl bg-success/10 px-3 py-2 text-xs font-semibold text-success">
        <CheckCircle2 size={14} aria-hidden />
        {t.rateDone}
      </p>
    ) : null;
  }

  const submit = async () => {
    if (stars < 1 || state === 'busy') return;
    setState('busy');
    try {
      await trpcClient.aram.ratings.submit.mutate({
        targetType: 'DELIVERY',
        targetId: order.id,
        orderId: order.id,
        stars,
        comment: comment.trim() || undefined,
      });
      markRated(order.id);
      setState('done');
    } catch {
      // سرور نبود؟ تجربه مهمان — باز هم سپاس‌گزاریم و دیگر نمی‌پرسیم
      markRated(order.id);
      setState('done');
    }
  };

  return (
    <div className="mt-3 rounded-2xl border border-dashed border-brand/40 bg-brand-soft/40 p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
        <Bike size={14} aria-hidden className="text-brand" />
        {t.rateTitle}
      </p>
      <p className="mt-0.5 text-[11px] text-ink-muted">{t.rateSub}</p>
      <div className="mt-2">
        <StarRating value={stars} onChange={setStars} size="md" />
      </div>
      {stars > 0 && (
        <>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.rateComment}
            rows={2}
            maxLength={600}
            className="mt-2 w-full resize-none rounded-xl border border-line bg-card px-3 py-2 text-xs text-ink outline-none placeholder:text-ink-muted/70 focus:border-brand"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={submit}
              disabled={state === 'busy'}
              className="h-8 rounded-xl bg-brand px-4 text-xs font-bold text-on-brand transition-transform active:scale-95 disabled:opacity-60"
            >
              {state === 'busy' ? '…' : t.rateSubmit}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
