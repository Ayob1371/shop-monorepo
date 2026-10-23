'use client';

import { useEffect, useMemo, useState } from 'react';
import { trpcClient } from '@api';
import { SPACES, type SpaceView } from './spaces';

/**
 * Client-side space data: local curated defaults FIRST (the page is
 * instant and never breaks), then the DB overrides from `spaces.list`
 * (admin photos/descriptions/capacity/active) merge on top. Any network
 * failure silently keeps the defaults — the router header promises the
 * frontend works with local fallback.
 */
export interface SpaceRowOverride {
  nameFa?: string;
  nameEn?: string;
  descFa?: string;
  descEn?: string;
  capacity?: number;
  photos?: string[];
  active?: boolean;
}

export function useSpaces(): SpaceView[] {
  const [overrides, setOverrides] = useState<Record<string, SpaceRowOverride>>({});

  useEffect(() => {
    let alive = true;
    trpcClient.aram.spaces.list
      .query()
      .then((rows) => {
        if (!alive) return;
        const map: Record<string, SpaceRowOverride> = {};
        for (const row of rows) {
          map[row.id] = {
            nameFa: row.nameFa,
            nameEn: row.nameEn,
            descFa: row.descFa,
            descEn: row.descEn,
            capacity: row.capacity,
            photos: Array.isArray(row.photos) ? (row.photos as string[]) : undefined,
            active: row.active,
          };
        }
        setOverrides(map);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  return useMemo<SpaceView[]>(
    () =>
      SPACES.map((base) => {
        const o = overrides[base.id];
        if (o === undefined) return base;
        return {
          ...base,
          nameFa: o.nameFa ?? base.nameFa,
          nameEn: o.nameEn ?? base.nameEn,
          descFa: o.descFa ?? base.descFa,
          descEn: o.descEn ?? base.descEn,
          capacity: o.capacity ?? base.capacity,
          photos: o.photos !== undefined && o.photos.length > 0 ? o.photos : base.photos,
        };
      }).filter((space) => overrides[space.id]?.active !== false),
    [overrides],
  );
}
