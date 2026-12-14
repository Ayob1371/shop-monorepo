'use client';

import { useMemo } from 'react';
import { ArrowRight, BookOpen, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { trpc } from '@/app/_trpc/Provider';

function formatAmount(value: number): string {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(value);
}

export function AccountingView() {
  const trialBalance = trpc.finance.getTrialBalance.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const amountUnit = trpc.finance.settings.getAmountUnit.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const rows = useMemo(() => trialBalance.data ?? [], [trialBalance.data]);
  const debitNet = rows.reduce((sum, row) => sum + Math.max(row.balance, 0), 0);
  const creditNet = rows.reduce((sum, row) => sum + Math.max(-row.balance, 0), 0);
  const unitLabel = amountUnit.data?.defaultAmountUnit === 'TOMAN' ? 'تومان' : 'ریال';

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/dashboard" className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800">
              <ArrowRight size={16} /> بازگشت به مرکز مدیریت
            </Link>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-900 text-amber-200"><BookOpen size={23} /></span>
              <div>
                <h1 className="text-2xl font-extrabold text-slate-900">حسابداری و دفترکل</h1>
                <p className="mt-1 text-sm text-slate-500">مرور مانده حساب‌های ثبت‌شده در دفترکل فروشگاه</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void trialBalance.refetch(); void amountUnit.refetch(); }}
            disabled={trialBalance.isFetching}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm disabled:opacity-50"
          >
            <RefreshCw size={16} className={trialBalance.isFetching ? 'animate-spin' : ''} />
            به‌روزرسانی
          </button>
        </header>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          <strong>وضعیت مرحله توسعه:</strong> این صفحه به API واقعی تراز آزمایشی متصل است؛ اما چرخه کامل ثبت سند، تبدیل یکپارچه همه مبالغ به ریال و گزارش نهایی مالی هنوز تکمیل نشده است. ارقام این صفحه را فعلاً مبنای تسویه یا تصمیم مالی قطعی قرار ندهید.
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">تعداد حساب‌های برگشتی</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(rows.length)}</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">مانده‌های بدهکار</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(debitNet)}</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">مانده‌های بستانکار</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(creditNet)}</p>
          </article>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-extrabold text-slate-900">تراز آزمایشی</h2>
              <p className="mt-1 text-xs text-slate-500">واحد پیش‌فرض تنظیمات فروشگاه: {amountUnit.isLoading ? 'در حال دریافت…' : unitLabel}</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">اسناد ثبت‌شده (POSTED)</span>
          </div>

          {trialBalance.isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">در حال دریافت اطلاعات دفترکل…</div>
          ) : trialBalance.isError ? (
            <div className="p-8 text-center">
              <p className="font-bold text-rose-700">دریافت تراز آزمایشی با خطا روبه‌رو شد.</p>
              <p className="mt-2 text-sm text-slate-500">ممکن است دسترسی حسابداری برای این کاربر فعال نباشد یا سرویس موقتاً در دسترس نباشد.</p>
              <button type="button" onClick={() => void trialBalance.refetch()} className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">تلاش دوباره</button>
            </div>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center">
              <BookOpen className="mx-auto text-slate-300" size={32} />
              <p className="mt-3 font-bold text-slate-700">هنوز مانده‌ای برای نمایش وجود ندارد.</p>
              <p className="mt-1 text-sm text-slate-500">پس از ایجاد کدینگ حساب‌ها و ثبت اسناد قطعی، اطلاعات در این بخش نمایش داده می‌شود.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-right text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-5 py-3 font-bold">کد حساب</th><th className="px-5 py-3 font-bold">عنوان حساب</th><th className="px-5 py-3 font-bold">ماهیت مانده</th><th className="px-5 py-3 text-left font-bold">مبلغ ({unitLabel})</th></tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.accountCode} className="border-t border-slate-100">
                      <td className="px-5 py-3 font-mono tabular-nums">{row.accountCode}</td>
                      <td className="px-5 py-3 font-semibold">{row.accountName}</td>
                      <td className="px-5 py-3">{row.balance > 0 ? 'بدهکار' : row.balance < 0 ? 'بستانکار' : 'تسویه'}</td>
                      <td className="px-5 py-3 text-left font-bold tabular-nums">{formatAmount(Math.abs(row.balance))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
