'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUp, Navigation, Phone, Plus, ReceiptText } from 'lucide-react';
import { cx } from '@ui';
import { getHomeStrings } from '../lib/i18n';
import { useLang } from '@ui';
import styles from './home.module.css';

/**
 * Floating glass dock (bottom-center). Tapping the FAB fans three actions
 * out along a symmetric arc — physical offsets on purpose: the centered
 * geometry is direction-proof, so fa/en flips cannot break it.
 */
export function RadialDock() {
  const { lang } = useLang();
  const router = useRouter();
  const t = getHomeStrings(lang);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === false) return;

    function onPointerDown(event: PointerEvent): void {
      if (rootRef.current?.contains(event.target as Node) !== true) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const actions = [
    {
      key: 'orders',
      className: styles.posOrders,
      label: t.dock.orders,
      icon: ReceiptText,
      run: () => router.push('/orders'),
    },
    {
      key: 'top',
      className: styles.posTop,
      label: t.dock.top,
      icon: ArrowUp,
      run: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    },
    {
      key: 'call',
      className: styles.posCall,
      label: t.dock.call,
      icon: Phone,
      run: () => {
        window.location.href = `tel:${t.footer.phone.replace(/\s/g, '')}`;
      },
    },
    {
      key: 'directions',
      className: styles.posNav,
      label: t.dock.directions,
      icon: Navigation,
      run: () => {
        window.open(
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.dock.mapQuery)}`,
          '_blank',
          'noopener',
        );
      },
    },
  ];

  return (
    <div ref={rootRef} className={styles.dockWrap}>
      <div className={cx(styles.dock, open === true && styles.open)}>
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.key}
              type="button"
              aria-label={action.label}
              className={cx(styles.item, action.className)}
              onClick={() => {
                action.run();
                setOpen(false);
              }}
            >
              <Icon size={18} aria-hidden />
            </button>
          );
        })}

        <button
          type="button"
          aria-label={t.dock.label}
          aria-expanded={open}
          className={cx(styles.fab, open === true && styles.fabOpen)}
          onClick={() => setOpen((value) => !value)}
        >
          <Plus size={24} aria-hidden className={styles.fabIcon} />
        </button>
      </div>
    </div>
  );
}
