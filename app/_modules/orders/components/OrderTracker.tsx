'use client';

import Image from 'next/image';
import {
  BellRing,
  Bike,
  ChefHat,
  Check,
  ReceiptText,
  ShoppingBag,
  Timer,
  Utensils,
  Wallet,
  CreditCard,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import { cx, formatNumber, useElapsedTick, useLang } from '@ui';
import type { OrderRecord } from '../hooks/useOrders';
import { getOrdersStrings } from '../lib/i18n';
import {
  formatRemaining,
  TRACK_STAGES,
  trackingStage,
  type TrackChannel,
  type TrackStage,
} from '../lib/tracking';
import styles from './tracker.module.css';

function stageIcon(stage: TrackStage, channel: TrackChannel): LucideIcon {
  if (stage === 'handoff') {
    return channel === 'delivery' ? Bike : channel === 'pickup' ? ShoppingBag : Utensils;
  }
  const base: Record<Exclude<TrackStage, 'handoff'>, LucideIcon> = {
    placed: ReceiptText,
    confirmed: ChefHat,
    ready: BellRing,
    done: Check,
  };
  return base[stage];
}

function channelIcon(channel: TrackChannel): LucideIcon {
  return channel === 'delivery' ? Bike : channel === 'pickup' ? ShoppingBag : Utensils;
}

function paymentIcon(method: OrderRecord['paymentMethod']): LucideIcon {
  return method === 'online' ? CreditCard : method === 'wallet' ? Wallet : Smartphone;
}

interface OrderTrackerProps {
  order: OrderRecord;
}

/**
 * The live journey card: a five-node stepper whose line FLOWS with real
 * progress, a breathing halo on the current stage, a kitchen-voiced
 * narrative and a live ETA. Everything is DERIVED from the tracking plan
 * (see lib/tracking) — refresh-proof by design.
 */
export function OrderTracker({ order }: OrderTrackerProps) {
  useElapsedTick(1000);
  const { lang } = useLang();
  const t = getOrdersStrings(lang);

  const plan = order.tracking;
  if (plan === undefined) return null;

  const now = Date.now();
  const info = trackingStage(plan, now);
  const stage = info.stage;
  const channel = plan.channel;
  const isDone = stage === 'done';
  const ChannelIcon = channelIcon(channel);
  const PayIcon = paymentIcon(order.paymentMethod);

  return (
    <section className={cx('rounded-3xl border border-line bg-card p-4 shadow-sm', styles.card)}>
      <span aria-hidden className={styles.aura} data-stage={stage} />

      {/* Header: code + context chips */}
      <div className="relative flex flex-wrap items-center gap-2">
        <p dir="ltr" className="text-xs font-bold tracking-wide text-ink">
          {order.id}
        </p>
        <span className="flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-semibold text-ink-muted">
          <ChannelIcon size={11} aria-hidden className="text-brand" />
          {t.channelLabels[channel]}
        </span>
        {plan.tableLabel !== undefined && (
          <span className="flex items-center gap-1 rounded-full border border-line bg-brand-soft px-2.5 py-1 text-[10px] font-bold text-brand">
            <Utensils size={11} aria-hidden />
            {plan.tableLabel}
          </span>
        )}
        <span
          className={cx(
            'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold',
            order.paymentPending
              ? 'border-warning/40 bg-warning/10 text-warning'
              : 'border-success/40 bg-success/10 text-success',
          )}
        >
          <PayIcon size={11} aria-hidden />
          {t.payLabels[order.paymentMethod]}
          {order.paymentPending ? ` · ${t.payPending}` : ` · ${t.paySettled}`}
        </span>
      </div>

      {/* Stepper */}
      <div className={cx('relative mt-5', styles.stepper)}>
        <span aria-hidden className={styles.track} />
        <span
          aria-hidden
          className={styles.fill}
          style={{ width: `calc(${(info.progress * 100).toFixed(1)}% - ${(info.progress * 48).toFixed(1)}px)` }}
        />
        {TRACK_STAGES.map((s, index) => {
          const Icon = stageIcon(s, channel);
          const state =
            index < info.index ? 'done' : index === info.index ? 'active' : 'upcoming';
          return (
            <div key={s} className={styles.node}>
              <span
                className={cx(styles.nodeDot, index < info.index && styles.checked)}
                data-state={state}
              >
                {index === info.index && <span aria-hidden className={styles.halo} />}
                <Icon size={15} aria-hidden strokeWidth={2.1} />
              </span>
              <span className={styles.nodeLabel} data-state={state}>
                {t.stageLabels[s]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Live narrative + ETA */}
      <div className={cx('relative mt-5', styles.narrative)}>
        <span className={styles.narrIcon} data-stage={stage} aria-hidden>
          {(() => {
            const Icon = stageIcon(stage, channel);
            return <Icon size={19} strokeWidth={2} />;
          })()}
        </span>
        <div className={styles.narrText}>
          <p className={styles.narrTitle}>{t.stageNarrative[stage][channel]}</p>
          <p className={styles.narrSub}>
            {stage === 'handoff' || stage === 'done'
              ? t.stageDetail[stage][channel]
              : t.activeSubtitle}
          </p>
        </div>
        <span className={styles.eta} data-stage={stage}>
          {isDone ? (
            t.etaDone
          ) : (
            <>
              <Timer size={12} aria-hidden className="text-brand" />
              <span dir="ltr" className={styles.etaTime}>
                {formatRemaining(info.nextInMs)}
              </span>
              <span>{stage === 'confirmed' ? t.etaToReady : t.etaSuffix}</span>
            </>
          )}
        </span>
      </div>

      {/* Items strip */}
      <div className={styles.thumbs}>
        {order.lines.slice(0, 4).map((line) =>
          line.imageUrl !== undefined ? (
            <span key={line.id} className={styles.thumb}>
              <Image
                src={line.imageUrl}
                alt={t.thumbAlt(lang === 'fa' ? line.nameFa : line.nameEn)}
                fill
                sizes="42px"
                className="object-cover"
              />
            </span>
          ) : (
            <span key={line.id} className={styles.thumb}>
              <span className={styles.thumbIcon}>
                <Utensils size={14} aria-hidden />
              </span>
            </span>
          ),
        )}
        {order.lines.length > 4 && (
          <span className={styles.thumbMore} dir="ltr">
            +{formatNumber(order.lines.length - 4, 'en-US')}
          </span>
        )}
        <p className="ms-1 text-[11px] text-ink-muted">
          {formatNumber(order.lines.reduce((sum, line) => sum + line.quantity, 0), 'en-US')}{' '}
          {t.itemsCount}
        </p>
      </div>
    </section>
  );
}
