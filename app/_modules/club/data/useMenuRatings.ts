'use client';

import { useEffect, useState } from 'react';
import { trpcClient } from '@api';

export interface MenuRating {
  avg: number;
  count: number;
}

export interface MenuRatingsMap {
  [itemId: string]: MenuRating;
}

/** نمایشگرهای زندهٔ واقعی سرور؛ تا رسیدن پاسخ از میانگین‌های نمایشی استفاده می‌کنیم */
const DEMO_SEED: MenuRatingsMap = {
  m1: { avg: 4.8, count: 96 },
  m2: { avg: 4.6, count: 71 },
  m3: { avg: 4.9, count: 120 },
  m4: { avg: 4.4, count: 38 },
  m5: { avg: 4.7, count: 55 },
  m6: { avg: 4.5, count: 44 },
  m7: { avg: 4.8, count: 67 },
  m8: { avg: 4.3, count: 29 },
  m9: { avg: 4.6, count: 41 },
  m10: { avg: 4.7, count: 52 },
  m11: { avg: 4.5, count: 33 },
  m12: { avg: 4.9, count: 88 },
};

/**
 * امتیاز زندهٔ آیتم‌های منو — یک کوئری دسته‌ای برای همهٔ کارت‌ها.
 * روی نبود سرور، میانگین‌های نمایشی ثابت برمی‌گردد تا کارت‌ها زنده بمانند.
 */
export function useMenuRatings(itemIds: string[]): MenuRatingsMap {
  const [map, setMap] = useState<MenuRatingsMap>(DEMO_SEED);
  const key = itemIds.join(',');

  useEffect(() => {
    let cancelled = false;
    if (key === '') return;
    trpcClient.aram.ratings.summary
      .query({ targetType: 'MENU_ITEM', targetIds: key.split(',') })
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        const next: MenuRatingsMap = { ...DEMO_SEED };
        for (const row of rows) {
          next[row.targetId] = { avg: row.avg, count: row.count };
        }
        setMap(next);
      })
      .catch(() => {
        /* حالت نمایشی باقی می‌ماند */
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return map;
}
