'use client';

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import { createTRPCReact } from '@trpc/react-query';
import superjson from 'superjson';
import type { AppRouter } from '@/server/router';

export const trpc = createTRPCReact<AppRouter>();

/**
 * مدیریت توکن سمت کلاینت — فرانت هر فروشگاه با همین قرارداد کار می‌کند:
 * بعد از auth.login: tokenStore.set(token) | بعد از auth.logout: tokenStore.clear()
 */
export const tokenStore = {
  get: (): string | null =>
    typeof window !== 'undefined' ? localStorage.getItem('shop_token') : null,
  set: (token: string) => {
    if (typeof window !== 'undefined') localStorage.setItem('shop_token', token);
  },
  clear: () => {
    if (typeof window !== 'undefined') localStorage.removeItem('shop_token');
  },
};

function getBaseUrl() {
  if (typeof window !== 'undefined') return '';
  return process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3000';
}

/**
 * Vanilla client at module scope — the imperative escape hatch for non-React
 * code (data layers, stores). The `trpc` proxy above only exposes hooks;
 * procedural .query()/.mutate() calls MUST go through this client.
 */
export const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: `${getBaseUrl()}/api/trpc`,
      transformer: superjson,
      // Fix: قبلاً هیچ هدری فرستاده نمی‌شد و Authorization هرگز به سرور نمی‌رسید
      headers: () => {
        const token = tokenStore.get();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
    }),
  ],
});

export function TRPCProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}
