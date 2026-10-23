'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, RotateCcw } from 'lucide-react';
import { useLang } from '@ui';
import { trpcClient, type RouterOutputs } from '@api';

type HeroState = RouterOutputs['aram']['media']['hero'];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

/** ابعاد واقعی عکس — سمت مرورگر تشخیص داده می‌شود و با رکورد ذخیره می‌گردد. */
function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('decode failed'));
    img.src = dataUrl;
  });
}

/**
 * میز بنر سینمایی — the owner picks any photo; the site detects its real
 * size, stores it with the record, swaps the home banner instantly and
 * keeps serving a cache-busted URL. No cropping needed by the manager.
 */
export function HeroManager() {
  const { lang } = useLang();
  const fa = lang === 'fa';
  const [hero, setHero] = useState<HeroState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async (): Promise<void> => {
    const state = await trpcClient.aram.media.hero.query().catch(() => null);
    setHero(state);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    if (!file.type.startsWith('image/')) {
      setError(fa ? 'فقط فایل عکس (JPG/PNG/WebP) accepted است.' : 'Images only (JPG/PNG/WebP).');
      return;
    }
    if (file.size > 5.5 * 1024 * 1024) {
      setError(fa ? 'حجم عکس بیش از ۵ مگابایت است.' : 'Image is larger than 5 MB.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const { w, h } = await imageSize(dataUrl);
      const next = await trpcClient.aram.media.setHero.mutate({ dataUrl, w, h });
      setHero(next);
      setSavedTick(Date.now());
    } catch (caught) {
      setError(fa ? 'آپلود ناموفق بود — دوباره تلاش کنید.' : 'Upload failed — try again.');
      void caught;
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const next = await trpcClient.aram.media.resetHero.mutate();
      setHero(next);
      setSavedTick(Date.now());
    } catch {
      setError(fa ? 'بازگردانی ناموفق بود.' : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  }

  const justSaved = Date.now() - savedTick < 3000;
  const dims =
    hero !== null && hero.w > 0 && hero.h > 0 ? `${hero.w}×${hero.h}` : fa ? 'خودکار' : 'auto';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-contrast shadow-sm transition hover:-translate-y-px disabled:opacity-60"
        >
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <ImagePlus size={15} aria-hidden />}
          {fa ? 'انتخاب عکس بنر' : 'Choose banner photo'}
        </button>
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink-muted transition hover:text-ink disabled:opacity-60"
        >
          <RotateCcw size={13} aria-hidden />
          {fa ? 'بازگشت به عکس پیش‌فرض' : 'Restore default photo'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => void handleFile(event)}
        />
        <span className="text-[11px] text-ink-muted" dir="ltr">
          {fa ? 'ابعاد' : 'size'}: {dims}
        </span>
        {justSaved && (
          <span className="text-[11px] font-bold" style={{ color: '#0d9488' }}>
            {fa ? '✓ بنر صفحه اول عوض شد' : '✓ Home banner updated'}
          </span>
        )}
      </div>

      {error !== null && (
        <p className="rounded-2xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" dir="auto">
          {error}
        </p>
      )}

      {hero !== null && (
        <div className="relative h-36 w-full max-w-xl overflow-hidden rounded-2xl border border-line shadow-sm sm:h-44">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={hero.updatedAt ?? hero.url}
            src={`${hero.url}${hero.updatedAt !== null ? `?v=${encodeURIComponent(hero.updatedAt)}` : ''}`}
            alt={fa ? 'پیش‌نمایش بنر' : 'Banner preview'}
            className="h-full w-full object-cover"
          />
          <span className="absolute bottom-2 end-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white" dir="ltr">
            {hero.url.startsWith('/uploads/') ? (fa ? 'آپلودشده' : 'uploaded') : fa ? 'پیش‌فرض' : 'default'}
          </span>
        </div>
      )}

      <p className="text-[11px] leading-5 text-ink-muted">
        {fa
          ? 'هر عکسی با هر نسبتی بگذارید — سایت خودش اندازه را تشخیص می‌دهد و قاب سینمایی را پر می‌کند؛ نیازی به برش دستی نیست. عکس افقی با عرض حدود ۱۶۰۰ پیکسل ایده‌آل است.'
          : 'Any photo, any ratio — the site detects the size and fills the cinematic frame automatically; no manual cropping. A landscape photo around 1600px wide is ideal.'}
      </p>
    </div>
  );
}
