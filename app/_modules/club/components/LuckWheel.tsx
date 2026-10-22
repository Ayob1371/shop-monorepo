'use client';

import { useCallback, useRef, useState } from 'react';
import { spinWheel, type SpinResult } from '../data/clubApi';
import { Button } from '@ui';
import styles from '../club.module.css';

const SEGMENTS = [
  '۱۰ امتیاز',
  '۲۵ امتیاز',
  '۵۰ امتیاز',
  '۱۵٪ تخفیف',
  '۱۰۰ امتیاز',
  'شام رایگان',
  '۲۵ امتیاز',
  '۱۰ امتیاز',
] as const;

/** نگاشت جایزه سرور → زاویه قطعه متناظر روی گردونه */
function prizeToSegment(prize: string): number {
  if (prize.includes('کد تخفیف') || prize.includes('۱۵٪')) return 3;
  if (prize.includes('شام') || prize.includes('۱۰۰')) return 4;
  if (prize.includes('۵۰')) return 2;
  if (prize.includes('۲۵')) return SEGMENTS.indexOf('۲۵ امتیاز') === 6 ? 1 : 6;
  return 0; // ۱۰ امتیاز
}

export interface LuckWheelProps {
  phone: string;
  name?: string;
  alreadySpun?: boolean;
  onSpun: (result: SpinResult) => void;
}

/**
 * گردونه شانس هفتگی باشگاه آرام — چرخش واقعی با CSS، جایزه از سرور،
 * توقف دقیق روی قطعه جایزه (زوایای وزن‌دار نه — قطعه برنده انتخاب می‌شود).
 */
export function LuckWheel({ phone, name, alreadySpun, onSpun }: LuckWheelProps) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<SpinResult | null>(null);
  const turns = useRef(0);

  const spin = useCallback(async () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    // جایزه از سرور (یا حالت نمایشی) — قبل از شروع چرخش
    const prize = await spinWheel(phone, name);
    const segment = prizeToSegment(prize.prize);
    const segmentAngle = 360 / SEGMENTS.length;
    // قطعه i از زاویه i*seg تا (i+1)*seg — اشاره‌گر بالاست؛ چرخش تا مرکز قطعه
    const targetAngle = 360 - (segment * segmentAngle + segmentAngle / 2);
    turns.current += 5; // هر بار ۵ دور کامل + تنظیم روی قطعه
    setRotation(turns.current * 360 + targetAngle - (rotation % 360));
    window.setTimeout(() => {
      setSpinning(false);
      setResult(prize);
      onSpun(prize);
    }, 4200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, name, spinning, onSpun]);

  const gradient = SEGMENTS.map((_, i) => {
    const from = (i * 100) / SEGMENTS.length;
    const to = ((i + 1) * 100) / SEGMENTS.length;
    const color = i % 2 === 0 ? 'var(--color-brand)' : 'var(--color-accent)';
    return `${color} ${from}% ${to}%`;
  }).join(', ');

  return (
    <div className={styles.wheelZone}>
      <div className={styles.wheelStage}>
        <div className={styles.wheelPin} aria-hidden />
        <div
          className={styles.wheel}
          style={{
            background: `conic-gradient(${gradient})`,
            transform: `rotate(${rotation}deg)`,
          }}
          aria-hidden
        >
          {SEGMENTS.map((label, i) => {
            const angle = (i * 100) / SEGMENTS.length + 100 / SEGMENTS.length / 2;
            return (
              <span
                key={`${label}-${i}`}
                className={styles.wheelLabel}
                style={{ transform: `rotate(${angle * 3.6}deg) translateY(-86px) rotate(-${angle * 3.6}deg)` }}
              >
                {label}
              </span>
            );
          })}
        </div>
        <div className={styles.wheelHub} aria-hidden>آ</div>
      </div>

      <div className={styles.wheelSide}>
        <h3 className={styles.wheelTitle}>گردونه شانس هفتگی</h3>
        <p className={styles.wheelText}>
          هر هفته یک چرخش رایگان — جایزه‌ها از امتیاز وفاداری تا کد تخفیف و شام دو نفره.
          {alreadySpun === true ? ' چرخش این هفته‌تان انجام شده؛ جمعه دوباره بیایید!' : ''}
        </p>
        <Button onClick={spin} disabled={spinning || alreadySpun === true} size="lg">
          {spinning ? 'در حال چرخش…' : alreadySpun ? 'چرخش این هفته انجام شد' : 'بچرخان!'}
        </Button>
        {result ? (
          <div className={`${styles.prizeBox} ${result.won ? styles.prizeWon : ''}`}>
            <strong>{result.alreadySpun ? 'جایزه این هفته شما:' : result.won ? '🎉 تبریک! برنده شدید:' : 'جایزه شما:'}</strong>
            <span>{result.prize}</span>
            {result.points > 0 ? <em>{result.points.toLocaleString('fa-IR')} امتیاز به کارت شما اضافه شد</em> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
