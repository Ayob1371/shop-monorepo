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

function accountTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    ASSET: 'دارایی', LIABILITY: 'بدهی', EQUITY: 'حقوق مالکانه', REVENUE: 'درآمد', EXPENSE: 'هزینه',
  };
  return labels[type] ?? 'سایر';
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
  const [fiscalCode, setFiscalCode] = useState('');
  const [fiscalName, setFiscalName] = useState('');
  const [fiscalStart, setFiscalStart] = useState('');
  const [fiscalEnd, setFiscalEnd] = useState('');
  const [periodName, setPeriodName] = useState('دوره اول');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodDrafts, setPeriodDrafts] = useState<Array<{ periodNo: number; name: string; startsOn: string; endsOn: string }>>([]);
  const [fiscalMessage, setFiscalMessage] = useState<string | null>(null);
  const [periodReopenReasons, setPeriodReopenReasons] = useState<Record<string, string>>({});
  const [salesDateFrom, setSalesDateFrom] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [salesDateTo, setSalesDateTo] = useState(() => {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  });
  const [ledgerAccountId, setLedgerAccountId] = useState('');
  const [ledgerDateFrom, setLedgerDateFrom] = useState('');
  const [ledgerDateTo, setLedgerDateTo] = useState('');
  const [reversalTarget, setReversalTarget] = useState<{ id: string; voucherNo: string } | null>(null);
  const [reversalDate, setReversalDate] = useState(() => {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  });
  const [reversalReason, setReversalReason] = useState('');



  const utils = trpc.useUtils();
  const fiscalYears = trpc.finance.listFiscalYears.useQuery(undefined, { retry: 1, refetchOnWindowFocus: false });
  const createFiscalYear = trpc.finance.createFiscalYear.useMutation({
    onSuccess: async () => {
      setFiscalMessage('سال مالی با موفقیت ایجاد شد.');
      setFiscalCode(''); setFiscalName(''); setFiscalStart(''); setFiscalEnd('');
      setPeriodDrafts([]); setPeriodName('دوره اول'); setPeriodStart(''); setPeriodEnd('');
      await fiscalYears.refetch();
    },
    onError: error => setFiscalMessage(error.message || 'ایجاد سال مالی انجام نشد.'),
  });
  const setFiscalYearStatus = trpc.finance.setFiscalYearStatus.useMutation({
    onSuccess: async () => { setFiscalMessage('وضعیت سال مالی به‌روزرسانی شد.'); await fiscalYears.refetch(); },
    onError: error => setFiscalMessage(error.message || 'تغییر وضعیت سال مالی انجام نشد.'),
  });
  const setFiscalPeriodStatus = trpc.finance.setFiscalPeriodStatus.useMutation({
    onSuccess: async () => { setFiscalMessage('وضعیت دوره مالی به‌روزرسانی شد.'); await fiscalYears.refetch(); },
    onError: error => setFiscalMessage(error.message || 'تغییر وضعیت دوره انجام نشد.'),
  });
  const trialBalance = trpc.finance.getTrialBalance.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const drafts = trpc.finance.getDraftVouchers.useQuery(undefined, { retry: 1, refetchOnWindowFocus: false });
  const postedVouchers = trpc.finance.getPostedVouchers.useQuery(undefined, { retry: 1, refetchOnWindowFocus: false });
  const accountLedger = trpc.finance.getAccountLedger.useQuery({ accountId: ledgerAccountId, ...(ledgerDateFrom ? { dateFrom: new Date(`${ledgerDateFrom}T00:00:00`) } : {}), ...(ledgerDateTo ? { dateTo: new Date(`${ledgerDateTo}T23:59:59.999`) } : {}) }, { enabled: !!ledgerAccountId, retry: 1, refetchOnWindowFocus: false });
  const salesSummary = trpc.finance.getSalesSummary.useQuery({
    dateFrom: new Date(`${salesDateFrom}T00:00:00`),
    dateTo: new Date(`${salesDateTo}T23:59:59.999`),
  }, {
    enabled: !!salesDateFrom && !!salesDateTo && salesDateFrom <= salesDateTo,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const postVoucher = trpc.finance.postVoucher.useMutation({
    onSuccess: async () => {
      setFormMessage('سند با موفقیت در دوره مالی باز قطعی شد.');
      await Promise.all([utils.finance.getTrialBalance.invalidate(), utils.finance.getDraftVouchers.invalidate(), utils.finance.getPostedVouchers.invalidate(), utils.finance.getAccountLedger.invalidate()]);
    },
    onError: error => setFormMessage(error.message || 'قطعی‌سازی سند انجام نشد.'),
  });
  const reverseVoucher = trpc.finance.reverseVoucher.useMutation({
    onSuccess: async () => {
      setFormMessage('پیش‌نویس سند برگشت ایجاد شد؛ پس از بررسی می‌توانید آن را قطعی کنید.');
      await Promise.all([utils.finance.getDraftVouchers.invalidate(), utils.finance.getPostedVouchers.invalidate(), utils.finance.getAccountLedger.invalidate()]);
    },
    onError: error => setFormMessage(error.message || 'ایجاد سند برگشت انجام نشد.'),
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

  useEffect(() => { if (!ledgerAccountId && accounts.data?.length) setLedgerAccountId(accounts.data[0].accountId); }, [accounts.data, ledgerAccountId]);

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
            onClick={() => { void trialBalance.refetch(); void accounts.refetch(); void settings.refetch(); void drafts.refetch(); void fiscalYears.refetch(); }}
            disabled={trialBalance.isFetching}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm disabled:opacity-50"
          >
            <RefreshCw size={16} className={trialBalance.isFetching ? 'animate-spin' : ''} /> به‌روزرسانی
          </button>
        </header>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          <strong>یادآوری:</strong> مبالغ اسناد جدید در دفترکل به ریال ذخیره می‌شوند و واحد انتخابی فقط واحد ورود مبلغ است. اسناد قدیمی که واحدشان مشخص نیست عمداً وارد تراز جدید نمی‌شوند.
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">گزارش فروش</h2>
              <p className="mt-1 text-sm text-slate-500">خلاصه فروش بر اساس اسناد حسابداری قطعی‌شده و سرفصل‌های نگاشت‌شده</p>
            </div>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">گزارش حسابداری</span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-sm font-semibold text-slate-700">از تاریخ
              <input type="date" value={salesDateFrom} max={salesDateTo || undefined} onChange={event => setSalesDateFrom(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
            </label>
            <label className="text-sm font-semibold text-slate-700">تا تاریخ
              <input type="date" value={salesDateTo} min={salesDateFrom || undefined} onChange={event => setSalesDateTo(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" />
            </label>
            <button type="button" onClick={() => void salesSummary.refetch()} disabled={salesSummary.isFetching || !salesDateFrom || !salesDateTo || salesDateFrom > salesDateTo} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-40">
              <RefreshCw size={15} className={salesSummary.isFetching ? 'animate-spin' : ''} /> به‌روزرسانی گزارش
            </button>
          </div>
          {salesDateFrom > salesDateTo && <p role="alert" className="mt-3 text-sm text-rose-700">تاریخ شروع نباید بعد از تاریخ پایان باشد.</p>}
          {salesSummary.isLoading && <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">در حال محاسبه گزارش فروش…</p>}
          {salesSummary.isError && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm leading-6 text-rose-800">{salesSummary.error.message || 'دریافت گزارش فروش انجام نشد. نگاشت حساب درآمد فروش را بررسی کنید.'}</p>}
          {salesSummary.data && (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {([
                  { label: 'فروش ناخالص', value: salesSummary.data.grossSales, tone: 'text-slate-900' },
                  { label: 'تخفیفات', value: salesSummary.data.discounts, tone: 'text-amber-700' },
                  { label: 'برگشت از فروش', value: salesSummary.data.returns, tone: 'text-rose-700' },
                  { label: 'فروش خالص', value: salesSummary.data.netSales, tone: 'text-teal-800' },
                  { label: 'مالیات', value: salesSummary.data.tax, tone: 'text-indigo-700' },
                ]).map(item => (
                  <article key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <p className="text-xs font-semibold text-slate-500">{item.label}</p>
                    <p className={`mt-2 break-words text-xl font-extrabold tabular-nums ${item.tone}`}>{formatAmount(fromCanonicalRial(item.value, amountUnit))}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{unitLabel}</p>
                  </article>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-6 text-slate-600">
                <span>مبنای گزارش: اسناد قطعی‌شده با واحد پول مشخص</span>
                <span>بازه: {new Date(`${salesDateFrom}T12:00:00`).toLocaleDateString('fa-IR')} تا {new Date(`${salesDateTo}T12:00:00`).toLocaleDateString('fa-IR')}</span>
              </div>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4"><h2 className="text-lg font-extrabold text-slate-900">مدیریت سال‌ها و دوره‌های مالی</h2><p className="mt-1 text-xs leading-6 text-slate-500">تاریخ‌ها را وارد کنید. پایان هر بازه، مرز انحصاری است؛ بنابراین دوره بعد می‌تواند از همان تاریخ شروع شود.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold">کد سال مالی<input value={fiscalCode} onChange={e=>setFiscalCode(e.target.value)} placeholder="۱۴۰۵" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
            <label className="text-sm font-semibold">عنوان سال مالی<input value={fiscalName} onChange={e=>setFiscalName(e.target.value)} placeholder="سال مالی ۱۴۰۵" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
            <label className="text-sm font-semibold">شروع سال مالی<input type="date" value={fiscalStart} onChange={e=>setFiscalStart(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
            <label className="text-sm font-semibold">پایان سال مالی (انحصاری)<input type="date" value={fiscalEnd} onChange={e=>setFiscalEnd(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 p-4">
            <h3 className="font-bold text-slate-800">افزودن بازه دوره</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-semibold">نام دوره<input value={periodName} onChange={e=>setPeriodName(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2"/></label>
              <label className="text-sm font-semibold">شروع دوره<input type="date" value={periodStart} onChange={e=>setPeriodStart(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2"/></label>
              <label className="text-sm font-semibold">پایان دوره (انحصاری)<input type="date" value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2"/></label>
            </div>
            <button type="button" onClick={() => {
              if (!periodName.trim() || !periodStart || !periodEnd || periodEnd <= periodStart) { setFiscalMessage('نام و بازه معتبر برای دوره وارد کنید.'); return; }
              setPeriodDrafts(current => [...current, { periodNo: current.length + 1, name: periodName.trim(), startsOn: periodStart, endsOn: periodEnd }]);
              setPeriodName(''); setPeriodStart(''); setPeriodEnd('');
              setFiscalMessage(null);
            }} className="mt-3 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold">افزودن دوره به فهرست</button>
            {periodDrafts.length > 0 && <div className="mt-3 space-y-2">{periodDrafts.map((p,i)=><div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"><span>{p.periodNo}. {p.name}</span><span dir="ltr" className="text-xs text-slate-500">{p.startsOn} تا {p.endsOn}</span><button type="button" onClick={()=>setPeriodDrafts(current=>current.filter((_,index)=>index!==i).map((item,index)=>({...item,periodNo:index+1})))} className="text-rose-700">حذف</button></div>)}</div>}
          </div>
          {fiscalMessage && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{fiscalMessage}</p>}
          <div className="mt-4 flex justify-end"><button type="button" disabled={createFiscalYear.isPending || !fiscalCode.trim() || !fiscalName.trim() || !fiscalStart || !fiscalEnd || fiscalEnd<=fiscalStart || !periodDrafts.length} onClick={()=>{
            setFiscalMessage(null);
            createFiscalYear.mutate({code:fiscalCode.trim(),name:fiscalName.trim(),startsOn:new Date(fiscalStart+'T12:00:00'),endsOn:new Date(fiscalEnd+'T12:00:00'),periods:periodDrafts.map(p=>({...p,startsOn:new Date(p.startsOn+'T12:00:00'),endsOn:new Date(p.endsOn+'T12:00:00')}))});
          }} className="rounded-xl bg-teal-900 px-5 py-3 text-sm font-extrabold text-white disabled:opacity-40">{createFiscalYear.isPending?'در حال ایجاد…':'ایجاد سال و دوره‌های مالی'}</button></div>
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="font-extrabold">سال‌های مالی ثبت‌شده</h3>
            {fiscalYears.isLoading ? <p className="py-4 text-sm text-slate-500">در حال دریافت…</p> : fiscalYears.isError ? <p className="py-4 text-sm text-rose-700">دریافت سال‌های مالی ناموفق بود.</p> : !fiscalYears.data?.length ? <p className="py-4 text-sm text-slate-500">هنوز سال مالی تعریف نشده است.</p> : <div className="mt-3 space-y-4">{fiscalYears.data.map(year=><div key={year.id} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold">{year.name} <span className="text-xs text-slate-500">({year.code})</span></p><p dir="ltr" className="mt-1 text-xs text-slate-500">{new Date(year.startsOn).toLocaleDateString('fa-IR')} – {new Date(year.endsOn).toLocaleDateString('fa-IR')}</p></div><div className="flex items-center gap-2"><span className="text-xs font-bold text-slate-600">{year.status==='OPEN'?'سال باز':'سال بسته'}</span><button type="button" disabled={setFiscalYearStatus.isPending || (year.status==='OPEN' && year.periods.some(period=>period.status==='OPEN'))} onClick={()=>setFiscalYearStatus.mutate({fiscalYearId:year.id,status:year.status==='OPEN'?'CLOSED':'OPEN'})} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold disabled:opacity-40">{year.status==='OPEN'?'بستن سال مالی':'بازکردن سال مالی'}</button></div></div><div className="mt-3 space-y-2">{year.periods.map(period=><div key={period.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><div><p className="text-sm font-semibold">{period.periodNo}. {period.name}</p><p dir="ltr" className="text-xs text-slate-500">{new Date(period.startsOn).toLocaleDateString('fa-IR')} – {new Date(period.endsOn).toLocaleDateString('fa-IR')}</p></div><div className="flex flex-wrap items-center gap-2"><span className={period.status==='OPEN'?'text-xs font-bold text-teal-700':'text-xs font-bold text-slate-500'}>{period.status==='OPEN'?'باز':'بسته'}</span>{period.status==='CLOSED' && <input aria-label={`دلیل بازگشایی ${period.name}`} value={periodReopenReasons[period.id] || ''} onChange={event=>setPeriodReopenReasons(current=>({...current,[period.id]:event.target.value}))} placeholder="دلیل بازگشایی (حداقل ۸ حرف)" maxLength={500} className="w-full min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:w-56" />}<button type="button" disabled={setFiscalPeriodStatus.isPending || (period.status==='CLOSED' && (periodReopenReasons[period.id] || '').trim().length<8)} onClick={()=>setFiscalPeriodStatus.mutate({periodId:period.id,status:period.status==='OPEN'?'CLOSED':'OPEN',...(period.status==='CLOSED'?{reopenReason:periodReopenReasons[period.id].trim()}:{})})} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold disabled:opacity-40">{period.status==='OPEN'?'بستن دوره':'بازکردن دوره'}</button></div></div>)}</div></div>)}</div>}
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-semibold text-slate-500">تعداد حساب‌ها</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{trialBalance.isLoading ? '…' : formatAmount(rows.length)}</p></article>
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
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-extrabold text-slate-900">دفتر معین و گردش حساب</h2>
            <p className="mt-1 text-xs text-slate-500">گردش تفصیلی هر حساب با مانده افتتاحیه، گردش بدهکار و بستانکار و مانده جاری.</p>
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">حساب
              <select value={ledgerAccountId} onChange={event => setLedgerAccountId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
                <option value="">انتخاب حساب…</option>
                {accounts.data?.map(account => <option key={account.accountId} value={account.accountId}>{account.accountCode} - {account.accountName}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">از تاریخ
              <input type="date" value={ledgerDateFrom} onChange={event => setLedgerDateFrom(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-sm font-semibold text-slate-700">تا تاریخ
              <input type="date" value={ledgerDateTo} onChange={event => setLedgerDateTo(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
            </label>
            <div className="flex items-end"><button type="button" onClick={() => { setLedgerDateFrom(''); setLedgerDateTo(''); }} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">حذف فیلتر تاریخ</button></div>
          </div>
          {accountLedger.isLoading ? <p className="p-6 text-center text-sm text-slate-500">در حال دریافت گردش حساب…</p>
          : accountLedger.isError ? <p className="p-6 text-sm text-rose-700">دریافت دفتر معین با خطا روبه‌رو شد.</p>
          : !ledgerAccountId ? <p className="p-6 text-center text-sm text-slate-500">برای مشاهده گردش، یک حساب انتخاب کنید.</p>
          : <div>
              <div className="grid gap-3 px-5 pb-4 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">مانده افتتاحیه</p><p className="mt-1 font-extrabold tabular-nums">{formatAmount(fromCanonicalRial(accountLedger.data?.openingBalance ?? 0, amountUnit))} {unitLabel}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">تعداد گردش</p><p className="mt-1 font-extrabold tabular-nums">{formatAmount(accountLedger.data?.rows.length ?? 0)}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">مانده پایان</p><p className="mt-1 font-extrabold tabular-nums">{formatAmount(fromCanonicalRial(accountLedger.data?.closingBalance ?? 0, amountUnit))} {unitLabel}</p></div>
              </div>
              {!accountLedger.data?.rows.length ? <p className="p-6 text-center text-sm text-slate-500">برای این حساب در بازه انتخاب‌شده گردش ثبت‌شده‌ای وجود ندارد.</p>
              : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-3">تاریخ</th><th className="px-4 py-3">شماره سند</th><th className="px-4 py-3">شرح</th><th className="px-4 py-3">بدهکار ({unitLabel})</th><th className="px-4 py-3">بستانکار ({unitLabel})</th><th className="px-4 py-3">مانده ({unitLabel})</th><th className="px-4 py-3">وضعیت</th></tr></thead><tbody>{accountLedger.data.rows.map(row => <tr key={row.id} className="border-t border-slate-100"><td className="whitespace-nowrap px-4 py-3">{new Intl.DateTimeFormat('fa-IR').format(new Date(row.date))}</td><td className="px-4 py-3 font-mono">{row.voucherNo}</td><td className="px-4 py-3">{row.description || '—'}{row.reversalReason && <p className="mt-1 text-xs text-slate-500">دلیل برگشت: {row.reversalReason}</p>}</td><td className="px-4 py-3 tabular-nums">{formatAmount(fromCanonicalRial(row.debit, amountUnit))}</td><td className="px-4 py-3 tabular-nums">{formatAmount(fromCanonicalRial(row.credit, amountUnit))}</td><td className="px-4 py-3 font-bold tabular-nums">{formatAmount(fromCanonicalRial(Math.abs(row.runningBalance), amountUnit))} {row.runningBalance < 0 ? 'بستانکار' : row.runningBalance > 0 ? 'بدهکار' : '—'}</td><td className="px-4 py-3">{row.voucherStatus === 'REVERSED' ? 'سند اصلی برگشت‌خورده' : row.reversalOfId ? 'سند برگشت' : 'قطعی'}</td></tr>)}</tbody></table></div>}
            </div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-slate-900">پیش‌نویس‌های آماده بررسی</h2><p className="mt-1 text-xs text-slate-500">پیش‌نویس‌ها تا زمان قطعی‌سازی در دفترکل و تراز آزمایشی اثر ندارند.</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{formatAmount(drafts.data?.length ?? 0)} سند</span></div>
          {drafts.isLoading ? <p className="p-6 text-center text-sm text-slate-500">در حال دریافت پیش‌نویس‌ها…</p>
          : drafts.isError ? <p className="p-6 text-sm text-rose-700">دریافت پیش‌نویس‌ها با خطا روبه‌رو شد.</p>
          : !drafts.data?.length ? <p className="p-6 text-center text-sm text-slate-500">پیش‌نویس ثبت‌شده‌ای وجود ندارد.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">تاریخ</th><th className="px-5 py-3">شماره سند</th><th className="px-5 py-3">شرح</th><th className="px-5 py-3">واحد</th><th className="px-5 py-3">عملیات</th></tr></thead><tbody>{drafts.data.map(voucher => <tr key={voucher.id} className="border-t border-slate-100"><td className="px-5 py-3">{new Intl.DateTimeFormat('fa-IR').format(new Date(voucher.date))}</td><td className="px-5 py-3 font-mono">{voucher.voucherNo}</td><td className="px-5 py-3">{voucher.description || '—'}</td><td className="px-5 py-3">{voucher.amountUnit === 'TOMAN' ? 'تومان' : 'ریال'}</td><td className="px-5 py-3"><button type="button" disabled={postVoucher.isPending} onClick={() => postVoucher.mutate({ voucherId: voucher.id })} className="rounded-lg bg-teal-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">قطعی‌سازی در دوره باز</button></td></tr>)}</tbody></table></div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-slate-900">دفتر اسناد قطعی‌شده</h2><p className="mt-1 text-xs text-slate-500">نمایش فقط‌خواندنی ۱۰۰ سند قطعی اخیر؛ تغییر مستقیم سند قطعی در این بخش وجود ندارد.</p></div><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">{formatAmount(postedVouchers.data?.length ?? 0)} سند</span></div>
          {postedVouchers.isLoading ? <p className="p-6 text-center text-sm text-slate-500">در حال دریافت اسناد قطعی…</p>
          : postedVouchers.isError ? <p className="p-6 text-sm text-rose-700">دریافت دفتر اسناد قطعی با خطا روبه‌رو شد.</p>
          : !postedVouchers.data?.length ? <p className="p-6 text-center text-sm text-slate-500">هنوز سند قطعی‌شده‌ای ثبت نشده است.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-3">تاریخ</th><th className="px-4 py-3">شماره سند</th><th className="px-4 py-3">شرح</th><th className="px-4 py-3">دوره مالی</th><th className="px-4 py-3">مبلغ بدهکار</th><th className="px-4 py-3">واحد نمایش</th><th className="px-4 py-3">زمان قطعی‌سازی</th><th className="px-4 py-3">وضعیت و ارتباط سند</th></tr></thead><tbody>{postedVouchers.data.map(voucher=>{const total= voucher.entries.reduce((sum,entry)=>sum+Number(entry.debit),0);return <tr key={voucher.id} className="border-t border-slate-100"><td className="px-4 py-3 whitespace-nowrap">{new Intl.DateTimeFormat('fa-IR').format(new Date(voucher.date))}</td><td className="px-4 py-3 font-mono">{voucher.voucherNo}</td><td className="px-4 py-3">{voucher.description || '—'}</td><td className="px-4 py-3">{voucher.fiscalPeriod ? `${voucher.fiscalPeriod.periodNo}. ${voucher.fiscalPeriod.name}` : '—'}</td><td className="px-4 py-3 tabular-nums">{formatAmount(fromCanonicalRial(total, amountUnit))}</td><td className="px-4 py-3">{unitLabel}</td><td className="px-4 py-3 whitespace-nowrap">{voucher.postedAt ? new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short'}).format(new Date(voucher.postedAt)) : '—'}</td><td className="px-4 py-3"><div className="flex min-w-44 flex-col items-start gap-1">{voucher.status==='REVERSED' ? <><span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">برگشت‌خورده</span>{voucher.reversedBy && <span className="text-xs text-slate-600">سند برگشت: {voucher.reversedBy.voucherNo}</span>}</> : <span className="text-xs font-bold text-teal-700">قطعی</span>}{voucher.reversalOf && <span className="text-xs text-slate-600">برگشتِ سند: {voucher.reversalOf.voucherNo}</span>}{voucher.reversalReason && <span className="max-w-52 text-xs text-slate-500">دلیل: {voucher.reversalReason}</span>}{voucher.status==='POSTED' && <button type="button" disabled={reverseVoucher.isPending} onClick={() => { setReversalTarget({ id: voucher.id, voucherNo: voucher.voucherNo }); setReversalReason(''); setFormMessage(null); }} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 disabled:opacity-40">ایجاد سند برگشت</button>}</div></td></tr>})}</tbody></table></div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-slate-900">تراز آزمایشی</h2><p className="mt-1 text-xs text-slate-500">مبالغ دفترکل از ریال به واحد نمایش انتخاب‌شده تبدیل شده‌اند.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">اسناد دارای واحد مشخص</span></div>
          {trialBalance.isLoading ? <div className="p-8 text-center text-sm text-slate-500">در حال دریافت اطلاعات دفترکل…</div>
          : trialBalance.isError ? <div className="p-8 text-center"><p className="font-bold text-rose-700">دریافت تراز آزمایشی با خطا روبه‌رو شد.</p><button type="button" onClick={() => void trialBalance.refetch()} className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">تلاش دوباره</button></div>
          : displayRows.length === 0 ? <div className="p-10 text-center"><BookOpen className="mx-auto text-slate-300" size={32}/><p className="mt-3 font-bold text-slate-700">هنوز مانده قابل نمایش وجود ندارد.</p><p className="mt-1 text-sm text-slate-500">پس از ثبت اسناد جدید با واحد مشخص، اطلاعات در این بخش نمایش داده می‌شود.</p></div>
          : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">کد حساب</th><th className="px-5 py-3">عنوان حساب</th><th className="px-5 py-3">گروه حساب</th><th className="px-5 py-3">ماهیت مانده</th><th className="px-5 py-3 text-left">مبلغ ({unitLabel})</th></tr></thead><tbody>{displayRows.map(row => <tr key={row.accountCode} className="border-t border-slate-100"><td className="px-5 py-3 font-mono tabular-nums">{row.accountCode}</td><td className="px-5 py-3 font-semibold">{row.accountName}</td><td className="px-5 py-3">{accountTypeLabel(row.accountType)}</td><td className="px-5 py-3">{row.balance > 0 ? 'بدهکار' : row.balance < 0 ? 'بستانکار' : 'تسویه'}</td><td className="px-5 py-3 text-left font-bold tabular-nums">{formatAmount(Math.abs(row.displayBalance))}</td></tr>)}</tbody></table></div>}
        </section>
      </div>
      {reversalTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !reverseVoucher.isPending) setReversalTarget(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="reversal-dialog-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="reversal-dialog-title" className="text-lg font-extrabold text-slate-900">ایجاد سند برگشت</h2><p className="mt-1 text-sm text-slate-500">سند شماره <span className="font-mono font-bold text-slate-800">{reversalTarget.voucherNo}</span> پس از قطعی‌سازی سند برگشت، با ثبت سند معکوس خنثی می‌شود.</p></div>
            <button type="button" aria-label="بستن پنجره" disabled={reverseVoucher.isPending} onClick={() => setReversalTarget(null)} className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100 disabled:opacity-40">×</button>
          </div>
          <div className="mt-5 space-y-4">
            <label className="block text-sm font-bold text-slate-700">تاریخ سند برگشت
              <input type="date" value={reversalDate} onChange={event => setReversalDate(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 font-normal" />
            </label>
            <label className="block text-sm font-bold text-slate-700">دلیل برگشت <span className="font-normal text-slate-400">(۸ تا ۵۰۰ نویسه)</span>
              <textarea value={reversalReason} onChange={event => setReversalReason(event.target.value)} rows={4} maxLength={500} placeholder="علت اصلاح یا ابطال اثر سند را دقیق توضیح دهید…" className="mt-2 w-full resize-y rounded-xl border border-slate-200 px-3 py-3 font-normal leading-7 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100" />
              <span className="mt-1 block text-left text-xs font-normal text-slate-400">{reversalReason.trim().length}/500</span>
            </label>
            <p className="rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-900">این عملیات سند اصلی را حذف نمی‌کند. ابتدا پیش‌نویس سند برگشت ساخته می‌شود و فقط پس از بررسی و قطعی‌سازی آن، وضعیت سند اصلی به «برگشت‌خورده» تغییر می‌کند.</p>
            {reverseVoucher.isError && <p role="alert" className="text-sm text-rose-700">{reverseVoucher.error.message || 'ایجاد سند برگشت انجام نشد.'}</p>}
          </div>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" disabled={reverseVoucher.isPending} onClick={() => setReversalTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-40">انصراف</button>
            <button type="button" disabled={reverseVoucher.isPending || reversalReason.trim().length < 8 || reversalReason.trim().length > 500 || !/^\d{4}-\d{2}-\d{2}$/.test(reversalDate) || !Number.isFinite(new Date(reversalDate + 'T12:00:00').getTime())} onClick={() => {
              const [year, month, day] = reversalDate.split('-').map(Number);
              const date = new Date(year, month - 1, day, 12, 0, 0, 0);
              if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return;
              reverseVoucher.mutate({ voucherId: reversalTarget.id, date, reason: reversalReason.trim() }, {
                onSuccess: () => { setReversalTarget(null); setReversalReason(''); },
              });
            }} className="rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-40">{reverseVoucher.isPending ? 'در حال ایجاد پیش‌نویس…' : 'ایجاد پیش‌نویس برگشت'}</button>
          </div>
        </section>
      </div>}
    </main>
  );
}
