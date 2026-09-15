'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../hooks/useAuth';

export default function LoginForm() {
  const router = useRouter();
  const { login, isLoggingIn, loginError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await login(email, password);
      router.push('/');
    } catch {
      // خطا از طریق loginError در دسترس است
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-950 px-6" dir="rtl">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-stone-900 p-8 shadow-2xl ring-1 ring-amber-500/20"
      >
        <h1 className="text-center text-3xl font-black text-amber-50">ورود به حساب</h1>
        <p className="mt-2 text-center text-sm text-stone-400">به رستوران خوش آمدید</p>

        <label className="mt-8 block text-sm font-medium text-stone-300">
          ایمیل
          <input
            type="email"
            required
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@shop.local"
            className="mt-2 w-full rounded-xl bg-stone-800 px-4 py-3 text-amber-50 outline-none ring-1 ring-stone-700 transition focus:ring-2 focus:ring-amber-500"
          />
        </label>

        <label className="mt-5 block text-sm font-medium text-stone-300">
          رمز عبور
          <input
            type="password"
            required
            minLength={8}
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-2 w-full rounded-xl bg-stone-800 px-4 py-3 text-amber-50 outline-none ring-1 ring-stone-700 transition focus:ring-2 focus:ring-amber-500"
          />
        </label>

        {loginError && (
          <p className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-400 ring-1 ring-red-500/30">
            {loginError.message === 'Invalid input.' ? 'ایمیل یا رمز عبور نامعتبر است' : loginError.message}
          </p>
        )}

        <button
          type="submit"
          disabled={isLoggingIn}
          className="mt-8 w-full rounded-xl bg-amber-500 py-3.5 text-lg font-bold text-stone-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          {isLoggingIn ? 'در حال ورود...' : 'ورود'}
        </button>
      </form>
    </main>
  );
}
