'use client';

import { useEffect, useState } from 'react';
import { trpcClient } from '@api';
import { MENU_ITEMS, type MenuItemView } from './menu';

let menuCache: MenuItemView[] | null = null;

/** منوی زنده از سرور (aram.menu.list)؛ fallback = دیتای محلی تا پاس سرور/شبکه آماده باشد. */
export function useMenuItems(): MenuItemView[] {
  const [items, setItems] = useState<MenuItemView[]>(menuCache ?? MENU_ITEMS);
  useEffect(() => {
    if (menuCache !== null) return;
    let alive = true;
    trpcClient.aram.menu.list
      .query()
      .then((rows) => {
        if (!alive || rows.length === 0) return;
        menuCache = rows as unknown as MenuItemView[];
        setItems(menuCache);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return items;
}
