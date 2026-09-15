'use client';

import { trpc, tokenStore } from '@/app/_trpc/Provider';

/**
 * هوک احراز هویت — قرارداد یکسان برای فرانت هر فروشگاه:
 * login توکن را در tokenStore ذخیره می‌کند و Provider خودکار
 * آن را در هدر Authorization تزریق می‌کند.
 */
export function useAuth() {
  const utils = trpc.useUtils();
  const loginMutation = trpc.auth.login.useMutation();
  const logoutMutation = trpc.auth.logout.useMutation();

  const login = async (email: string, password: string) => {
    const res = await loginMutation.mutateAsync({ email, password });
    tokenStore.set(res.token);
    await utils.auth.me.invalidate();
    return res.user;
  };

  const logout = async () => {
    try {
      await logoutMutation.mutateAsync();
    } finally {
      tokenStore.clear();
      await utils.auth.me.invalidate();
    }
  };

  return {
    login,
    logout,
    isAuthed: !!tokenStore.get(),
    isLoggingIn: loginMutation.isPending,
    loginError: loginMutation.error,
    resetLoginError: () => loginMutation.reset(),
  };
}
