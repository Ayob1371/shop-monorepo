'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ImageOff, ImagePlus, Loader2, Save, Star, Trash2 } from 'lucide-react';
import { cx, useLang } from '@ui';
import { trpcClient, type RouterOutputs } from '@api';
import { SPACES, type SpaceRowOverride, type SpaceView } from '@/app/_modules/reservation';

/**
 * مدیریت فضاها — the owner's photo desk: replace the curated default
 * photos with real ones, tune descriptions/capacity, park a space
 * offline. Every mutation goes through the MANAGE_USERS-gated
 * `spaces.*` procedures; the list re-queries after each mutation so
 * what the owner sees is exactly what the guests get.
 */

type SpaceRow = RouterOutputs['aram']['spaces']['list'][number];

export function ManageSpaces() {
  const { lang } = useLang();
  const [overrides, setOverrides] = useState<Record<string, SpaceRowOverride>>({});
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const queryRows = useCallback(async (): Promise<void> => {
    const fetched = await trpcClient.aram.spaces.list.query().catch(() => []);
    const map: Record<string, SpaceRowOverride> = {};
    for (const row of fetched as SpaceRow[]) {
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
  }, []);

  useEffect(() => {
    void queryRows();
  }, [queryRows]);

  const spaces = useMemo<SpaceView[]>(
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

  useEffect(() => {
    setRows((previous) => {
      const next = { ...previous };
      for (const space of spaces) {
        if (next[space.id] === undefined) {
          next[space.id] = {
            descFa: space.descFa,
            capacity: space.capacity,
            active: true,
            saving: false,
            savedTick: 0,
          };
        }
      }
      return next;
    });
  }, [spaces]);

  const patch = useCallback((id: string, partial: Partial<RowState>) => {
    setRows((previous) => ({ ...previous, [id]: { ...previous[id], ...partial } }));
  }, []);

  async function save(space: SpaceView): Promise<void> {
    const row = rows[space.id];
    if (row === undefined) return;
    patch(space.id, { saving: true });
    setError(null);
    try {
      await trpcClient.aram.spaces.save.mutate({
        id: space.id,
        descFa: row.descFa,
        capacity: row.capacity,
        active: row.active,
      });
      patch(space.id, { saving: false, savedTick: Date.now() });
      await queryRows();
    } catch (caught) {
      patch(space.id, { saving: false });
      setError(normalizeError(caught, lang));
    }
  }

  async function upload(space: SpaceView, file: File): Promise<void> {
    setBusyId(space.id);
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      await trpcClient.aram.spaces.addPhoto.mutate({ id: space.id, dataUrl });
      await queryRows();
    } catch (caught) {
      setError(normalizeError(caught, lang));
    } finally {
      setBusyId(null);
    }
  }

  async function removePhoto(space: SpaceView, url: string): Promise<void> {
    setBusyId(space.id);
    setError(null);
    try {
      await trpcClient.aram.spaces.removePhoto.mutate({ id: space.id, url });
      await queryRows();
    } catch (caught) {
      setError(normalizeError(caught, lang));
    } finally {
      setBusyId(null);
    }
  }

  const L = bilingual(lang);

  return (
    <div className="flex flex-col gap-4">
      {error !== null && (
        <p className="rounded-2xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" dir="auto">
          {error}
        </p>
      )}
      {spaces.map((space) => {
        const row = rows[space.id];
        if (row === undefined) return null;
        const justSaved = Date.now() - row.savedTick < 2500;
        return (
          <article key={space.id} className="rounded-2xl border border-line bg-card p-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                {space.id === 'g5' && <Star size={12} aria-hidden className="text-warning" />}
                {lang === 'fa' ? space.nameFa : space.nameEn}
                <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted" dir="ltr">
                  {space.id}
                </span>
              </h3>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <input
                  type="checkbox"
                  checked={row.active}
                  onChange={(event) => patch(space.id, { active: event.target.checked })}
                  className="size-4 accent-[var(--color-brand)]"
                />
                {L.active}
              </label>
            </div>

            {/* گالری */}
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {space.photos.length === 0 && (
                <div className="grid h-16 w-24 shrink-0 place-items-center rounded-lg border border-dashed border-line text-ink-muted">
                  <ImageOff size={16} aria-hidden />
                </div>
              )}
              {space.photos.map((url, index) => (
                <div key={`${url}-${index}`} className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label={L.deletePhoto}
                    onClick={() => void removePhoto(space, url)}
                    disabled={busyId === space.id}
                    className="absolute end-1 top-1 grid size-5 place-items-center rounded-full bg-ink/60 text-white transition-transform active:scale-90"
                  >
                    <Trash2 size={11} aria-hidden />
                  </button>
                </div>
              ))}
              <label
                className={cx(
                  'grid h-16 w-24 shrink-0 cursor-pointer place-items-center rounded-lg border border-dashed border-brand/50 bg-brand-soft text-brand transition-transform active:scale-95',
                  busyId === space.id && 'pointer-events-none opacity-50',
                )}
              >
                {busyId === space.id ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ImagePlus size={16} aria-hidden />}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file !== undefined) void upload(space, file);
                  }}
                />
              </label>
            </div>

            <textarea
              value={row.descFa}
              onChange={(event) => patch(space.id, { descFa: event.target.value })}
              rows={2}
              dir="auto"
              className="mt-2 w-full resize-none rounded-xl border border-line bg-surface px-3 py-2 text-xs leading-6 text-ink outline-none transition-colors focus:border-brand"
              placeholder={L.descPlaceholder}
            />

            <div className="mt-2 flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                {L.capacity}
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={row.capacity}
                  onChange={(event) => patch(space.id, { capacity: Math.max(1, Math.min(40, Number(event.target.value) || 1)) })}
                  className="h-8 w-16 rounded-lg border border-line bg-surface px-2 text-center text-xs font-bold text-ink outline-none focus:border-brand"
                  dir="ltr"
                />
              </label>
              <button
                type="button"
                onClick={() => void save(space)}
                disabled={row.saving}
                className="ms-auto flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-bold text-brand-contrast transition-transform active:scale-95 disabled:opacity-50"
              >
                {row.saving ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Save size={12} aria-hidden />}
                {justSaved ? L.saved : L.save}
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

interface RowState {
  descFa: string;
  capacity: number;
  active: boolean;
  saving: boolean;
  savedTick: number;
}

/** Client-side downscale → JPEG dataUrl (keeps payloads ~a few hundred KB). */
async function fileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}

function normalizeError(error: unknown, lang: string): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : '';
  if (message.includes('دسترسی')) return message;
  return lang === 'fa' ? 'خطا در ارتباط با سرور — دوباره تلاش کنید' : 'Server error — please retry';
}

function bilingual(lang: string): Record<string, string> {
  return lang === 'fa'
    ? {
        active: 'فعال در سایت',
        deletePhoto: 'حذف عکس',
        descPlaceholder: 'توضیح فارسی این فضا…',
        capacity: 'ظرفیت',
        save: 'ذخیره',
        saved: 'ذخیره شد ✓',
      }
    : {
        active: 'Live on site',
        deletePhoto: 'Delete photo',
        descPlaceholder: 'Persian description…',
        capacity: 'Capacity',
        save: 'Save',
        saved: 'Saved ✓',
      };
}
