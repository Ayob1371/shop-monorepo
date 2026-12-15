'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { trpc } from '@/app/_trpc/Provider';
import { fromCanonicalRial } from '@/modules/core-finance/domain/amount-unit';

type AmountUnit = 'RIAL' | 'TOMAN';
type EntryDraft = { accountCode: string; side: 'DEBIT' | 'CREDIT'; amount: string };
const newEntry = (): EntryDraft => ({ accountCode: '', side: 'DEBIT', amount: '' });

function formatAmount(value: number): string {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(value);
}

export function AccountingView() {
  const [amountUnit, setAmountUnit] = useState<AmountUnit>('RIAL');
  const [voucherDate, setVoucherDate] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [entries, setEntries] = useState<EntryDraft[]>([
    { accountCode: '', side: 'DEBIT', amount: '' },
    { accountCode: '', side: 'CREDIT', amount: '' },
  ]);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const utils = trpc.useUtils();
  const trialBalance = trpc.finance.getTrialBalance.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const drafts = trpc.finance.getDraftVouchers.useQuery(undefined, { retry: 1, refetchOnWindowFocus: false });
  const postVoucher = trpc.finance.postVoucher.useMutation({
    onSuccess: async () => {
      setFormMessage('سند با موفقیت در دوره مالی باز قطعی شد.');
      await Promise.all([utils.finance.getTrialBalance.invalidate(), utils.finance.getDraftVouchers.invalidate()]);
    },
    onError: error => setFormMessage(error.message || 'قطعی‌سازی سند انجام نشد.'),
  });
  const accounts = trpc.finance.getPostingAccounts.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const settings = trpc.finance.settings.getAmountUnit.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const createVoucher = trpc.finance.createVoucher.useMutation({
    onSuccess: async () => {
      setFormMessage('پیش‌نویس سند ذخیره شد؛ پس از انتخاب دوره مالی باز و قطعی‌سازی، وارد دفترکل می‌شود.');
      setDescription('');
      setReference('');
      setEntries([
        { accountCode: '', side: 'DEBIT', amount: '' },
        { accountCode: '', side: 'CREDIT', amount: '' },
      ]);
      await Promise.all([utils.finance.getTrialBalance.invalidate(), utils.finance.getDraftVouchers.invalidate()]);
    },
    onError: (error) => setFormMessage(error.message || 'ثبت سند انجام نشد.'),
  });

  useEffect(() => {
    if (settings.data?.defaultAmountUnit) setAmountUnit(settings.data.defaultAmountUnit);
  }, [settings.data?.defaultAmountUnit]);

  const rows = useMemo(() => trialBalance.data ?? [], [trialBalance.data]);
  const displayRows = useMemo(() => rows.map(row => ({
    ...row,
    displayBalance: fromCanonicalRial(Math.abs(row.balance), amountUnit) * Math.sign(row.balance),
  })), [rows, amountUnit]);
  const debitNet = displayRows.reduce((sum, row) => sum + Math.max(row.displayBalance, 0), 0);
  const creditNet = displayRows.reduce((sum, row) => sum + Math.max(-row.displayBalance, 0), 0);
  const unitLabel = amountUnit === 'TOMAN' ? 'تومان' : 'ریال';

  const debitTotal = entries.reduce((sum, entry) => sum + (entry.side === 'DEBIT' ? Number(entry.amount || 0) : 0), 0);
  const creditTotal = entries.reduce((sum, entry) => sum + (entry.side === 'CREDIT' ? Number(entry.amount || 0) : 0), 0);
  const amountsValid = entries.length >= 2 && entries.every(entry =>
    entry.accountCode && entry.amount.trim() !== '' &&
    Number.isSafeInteger(Number(entry.amount)) && Number(entry.amount) > 0,
  );
  const balanced = amountsValid && debitTotal === creditTotal;

  const updateEntry = (index: number, patch: Partial<EntryDraft>) => {
    setEntries(current => current.map((entry, i) => i === index ? { ...entry, ...patch } : entry));
  };

  const submitVoucher = () => {
    setFormMessage(null);
    if (!voucherDate) {
      setFormMessage('تاریخ سند را انتخاب کنید.');
      return;
    }
    if (!balanced) {
      setFormMessage('سند باید حداقل دو ردیف معتبر داشته باشد و جمع بدهکار و بستانکار آن برابر باشد.');
      return;
    }
    createVoucher.mutate({
      date: new Date(`${voucherDate}T12:00:00`),
      amountUnit,
      description: description.trim() || undefined,
      reference: reference.trim() || undefined,
      entries: entries.map(entry => ({
        accountCode: entry.accountCode,
        debit: entry.side === 'DEBIT' ? Number(entry.amount) : 0,
        credit: entry.side === 'CREDIT' ? Number(entry.amount) : 0,
      })),
    });
  };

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
                <p className="mt-1 text-sm text-slate-500">ثبت پیش‌نویس سند و مرور تراز آزمایشی فروشگاه</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void trialBalance.refetch(); void accounts.refetch(); void settings.refetch(); void drafts.refetch(); }}
            disabled={trialBalance.isFetching}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm disabled:opacity-50"
          >
            <RefreshCw size={16} className={trialBalance.isFetching ? 'animate-spin' : ''} /> به‌روزرسانی
          </button>
        </header>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          <strong>یادآوری:</strong> مبالغ اسناد جدید در دفترکل به ریال ذخیره می‌شوند و واحد انتخابی فقط واحد ورود مبلغ است. اسناد قدیمی که واحدشان مشخص نیست عمداً وارد تراز جدید نمی‌شوند.
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-semibold text-slate-500">تعداد حساب‌های برگشتی</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(rows.length)}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-semibold text-slate-500">مانده‌های بدهکار ({unitLabel})</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(debitNet)}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-semibold text-slate-500">مانده‌های بستانکار ({unitLabel})</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(creditNet)}</p></article>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-extrabold text-slate-900">ثبت پیش‌نویس سند حسابداری</h2><p className="mt-1 text-xs text-slate-500">ذخیره پیش‌نویس؛ قطعی‌سازی فقط در دوره مالی باز انجام می‌شود</p></div>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">سند دستی</span>
          </div>

          {accounts.isError ? (
            <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">دریافت کدینگ حساب‌ها با خطا روبه‌رو شد. دسترسی حسابداری و اتصال سرویس را بررسی کنید.</p>
          ) : accounts.isLoading ? (
            <p className="p-5 text-center text-sm text-slate-500">در حال دریافت کدینگ حساب‌ها…</p>
          ) : accounts.data?.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-5 text-sm leading-7 text-slate-600">برای این فروشگاه هنوز حساب قابل ثبت وجود ندارد. ابتدا کدینگ حساب‌ها باید تعریف شود؛ در این وضعیت ثبت سند غیرفعال است.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm font-semibold text-slate-700">تاریخ سند<input type="date" value={voucherDate} onChange={event => setVoucherDate(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-700" /></label>
                <label className="text-sm font-semibold text-slate-700">واحد مبلغ<select value={amountUnit} onChange={event => setAmountUnit(event.target.value as AmountUnit)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="RIAL">ریال</option><option value="TOMAN">تومان</option></select></label>
                <label className="text-sm font-semibold text-slate-700">شرح سند<input value={description} onChange={event => setDescription(event.target.value)} placeholder="شرح مختصر سند" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-700" /></label>
                <label className="text-sm font-semibold text-slate-700">شماره مرجع (اختیاری)<input value={reference} onChange={event => setReference(event.target.value)} placeholder="شماره فاکتور یا مرجع" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-700" /></label>
              </div>

              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[680px] text-right text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-3">ردیف</th><th className="px-3 py-3">حساب</th><th className="px-3 py-3">ماهیت</th><th className="px-3 py-3">مبلغ ({unitLabel})</th><th className="px-3 py-3">عملیات</th></tr></thead>
                  <tbody>
                    {entries.map((entry, index) => (
                      <tr key={index} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-bold">{formatAmount(index + 1)}</td>
                        <td className="px-3 py-3"><select value={entry.accountCode} onChange={event => updateEntry(index, { accountCode: event.target.value })} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2"><option value="">انتخاب حساب…</option>{accounts.data?.map(account => <option key={account.accountCode} value={account.accountCode}>{account.accountCode} - {account.accountName}</option>)}</select></td>
                        <td className="px-3 py-3"><select value={entry.side} onChange={event => updateEntry(index, { side: event.target.value as EntryDraft['side'] })} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><option value="DEBIT">بدهکار</option><option value="CREDIT">بستانکار</option></select></td>
                        <td className="px-3 py-3"><input inputMode="numeric" value={entry.amount} onChange={event => updateEntry(index, { amount: event.target.value.replace(/[^0-9]/g, '') })} placeholder="مبلغ صحیح" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left tabular-nums" /></td>
                        <td className="px-3 py-3"><button type="button" disabled={entries.length <= 2} onClick={() => setEntries(current => current.filter((_, i) => i !== index))} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label="حذف ردیف"><Trash2 size={16}/></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={() => setEntries(current => [...current, newEntry()])} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><Plus size={16}/> افزودن ردیف</button>
                <div className="flex flex-wrap gap-4 text-sm font-bold"><span className="text-slate-600">بدهکار: {formatAmount(debitTotal)} {unitLabel}</span><span className="text-slate-600">بستانکار: {formatAmount(creditTotal)} {unitLabel}</span><span className={balanced ? 'text-teal-700' : 'text-rose-700'}>{balanced ? 'سند تراز است' : 'سند تراز نیست'}</span></div>
              </div>
              {formMessage && <p role="status" className={createVoucher.isError ? 'mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700' : 'mt-4 rounded-xl bg-teal-50 p-3 text-sm text-teal-800'}>{formMessage}</p>}
              <div className="mt-5 flex justify-end"><button type="button" onClick={submitVoucher} disabled={!balanced || !voucherDate || createVoucher.isPending || !accounts.data?.length} className="rounded-xl bg-teal-900 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40">{createVoucher.isPending ? 'در حال ثبت…' : 'ذخیره پیش‌نویس سند'}</button></div>
            </>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-slate-900">پیش‌نویس‌های آماده بررسی</h2><p className="mt-1 text-xs text-slate-500">پیش‌نویس‌ها تا زمان قطعی‌سازی در دفترکل و تراز آزمایشی اثر ندارند.</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{formatAmount(drafts.data?.length ?? 0)} سند</span></div>
          {drafts.isLoading ? <p className="p-6 text-center text-sm text-slate-500">در حال دریافت پیش‌نویس‌ها…</p>
          : drafts.isError ? <p className="p-6 text-sm text-rose-700">دریافت پیش‌نویس‌ها با خطا روبه‌رو شد.</p>
          : !drafts.data?.length ? <p className="p-6 text-center text-sm text-slate-500">پیش‌نویس ثبت‌شده‌ای وجود ندارد.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">تاریخ</th><th className="px-5 py-3">شماره سند</th><th className="px-5 py-3">شرح</th><th className="px-5 py-3">واحد</th><th className="px-5 py-3">عملیات</th></tr></thead><tbody>{drafts.data.map(voucher => <tr key={voucher.id} className="border-t border-slate-100"><td className="px-5 py-3">{new Intl.DateTimeFormat('fa-IR').format(new Date(voucher.date))}</td><td className="px-5 py-3 font-mono">{voucher.voucherNo}</td><td className="px-5 py-3">{voucher.description || '—'}</td><td className="px-5 py-3">{voucher.amountUnit === 'TOMAN' ? 'تومان' : 'ریال'}</td><td className="px-5 py-3"><button type="button" disabled={postVoucher.isPending} onClick={() => postVoucher.mutate({ voucherId: voucher.id })} className="rounded-lg bg-teal-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">قطعی‌سازی در دوره باز</button></td></tr>)}</tbody></table></div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-slate-900">تراز آزمایشی</h2><p className="mt-1 text-xs text-slate-500">مبالغ دفترکل از ریال به واحد نمایش انتخاب‌شده تبدیل شده‌اند.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">اسناد دارای واحد مشخص</span></div>
          {trialBalance.isLoading ? <div className="p-8 text-center text-sm text-slate-500">در حال دریافت اطلاعات دفترکل…</div>
          : trialBalance.isError ? <div className="p-8 text-center"><p className="font-bold text-rose-700">دریافت تراز آزمایشی با خطا روبه‌رو شد.</p><button type="button" onClick={() => void trialBalance.refetch()} className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">تلاش دوباره</button></div>
          : displayRows.length === 0 ? <div className="p-10 text-center"><BookOpen className="mx-auto text-slate-300" size={32}/><p className="mt-3 font-bold text-slate-700">هنوز مانده قابل نمایش وجود ندارد.</p><p className="mt-1 text-sm text-slate-500">پس از ثبت اسناد جدید با واحد مشخص، اطلاعات در این بخش نمایش داده می‌شود.</p></div>
          : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">کد حساب</th><th className="px-5 py-3">عنوان حساب</th><th className="px-5 py-3">ماهیت مانده</th><th className="px-5 py-3 text-left">مبلغ ({unitLabel})</th></tr></thead><tbody>{displayRows.map(row => <tr key={row.accountCode} className="border-t border-slate-100"><td className="px-5 py-3 font-mono tabular-nums">{row.accountCode}</td><td className="px-5 py-3 font-semibold">{row.accountName}</td><td className="px-5 py-3">{row.balance > 0 ? 'بدهکار' : row.balance < 0 ? 'بستانکار' : 'تسویه'}</td><td className="px-5 py-3 text-left font-bold tabular-nums">{formatAmount(Math.abs(row.displayBalance))}</td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </main>
  );
}
