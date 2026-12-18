'use client';

import { useEffect, useState } from 'react';
import { trpcClient } from '@api';
import { formatNumber, useLang } from '@ui';
import styles from './admin.module.css';

type AmountUnit = 'RIAL' | 'TOMAN';
interface MenuPriceRow {
  id: string;
  name: string;
  nameEn: string;
  category: string;
  price: number;
  priceAmountUnit: AmountUnit | null;
}

/** Explicitly attest legacy menu-price units; this never rewrites the price. */
export function MenuPriceUnitManager() {
  const { lang } = useLang();
  const isEnglish = lang === 'en';
  const [items, setItems] = useState<MenuPriceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    trpcClient.aram.menu.adminList.query()
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : (isEnglish ? 'Could not load menu items.' : 'دریافت اقلام منو ناموفق بود.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isEnglish]);

  async function saveUnit(item: MenuPriceRow): Promise<void> {
    if (item.priceAmountUnit === null || savingId !== null) return;
    setSavingId(item.id);
    setError(null);
    setSavedId(null);
    try {
      await trpcClient.aram.menu.setPriceUnit.mutate({
        menuItemId: item.id,
        amountUnit: item.priceAmountUnit,
      });
      setSavedId(item.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (isEnglish ? 'Could not save this item.' : 'ذخیره واحد این قلم ناموفق بود.'));
    } finally {
      setSavingId(null);
    }
  }

  const unknownCount = items.filter((item) => item.priceAmountUnit === null).length;

  return (
    <div>
      <p className={styles.note}>
        {isEnglish
          ? 'Choose the unit that the existing menu price is already expressed in. Saving only records the unit and audit log; it does not multiply, divide, or otherwise change the price.'
          : 'واحدی را انتخاب کنید که مبلغ فعلی همین حالا با آن ثبت شده است. ذخیره فقط واحد و سابقه ممیزی را ثبت می‌کند و مبلغ را ضرب، تقسیم یا تبدیل نمی‌کند.'}
      </p>
      {loading ? (
        <p className={styles.empty}>{isEnglish ? 'Loading menu items...' : 'در حال دریافت اقلام منو...'}</p>
      ) : items.length === 0 ? (
        <p className={styles.empty}>{isEnglish ? 'No menu items were found for this shop.' : 'برای این فروشگاه قلم منویی پیدا نشد.'}</p>
      ) : (
        <>
          <p className={styles.note}>
            {isEnglish
              ? `${unknownCount} item(s) still have an unknown unit.`
              : `${formatNumber(unknownCount)} قلم هنوز واحد مشخصی ندارند.`}
          </p>
          <ul className={styles.manageList}>
            {items.map((item) => (
              <li key={item.id} className={styles.manageRow}>
                <div style={{ minWidth: 0, flex: '1 1 12rem' }}>
                  <strong>{isEnglish && item.nameEn ? item.nameEn : item.name}</strong>
                  <div className={styles.note}>
                    {item.category} · {formatNumber(item.price, isEnglish ? 'en-US' : 'fa-IR')} {item.priceAmountUnit === 'RIAL' ? (isEnglish ? 'Rial' : 'ریال') : item.priceAmountUnit === 'TOMAN' ? (isEnglish ? 'Toman' : 'تومان') : (isEnglish ? 'unit unknown' : 'واحد نامشخص')}
                  </div>
                </div>
                <label className={styles.settingField}>
                  <span className={styles.fieldLabel}>{isEnglish ? 'Price unit' : 'واحد قیمت'}</span>
                  <select
                    className={styles.numberInput}
                    aria-label={isEnglish ? `Price unit for ${item.nameEn || item.name}` : `واحد قیمت ${item.name}`}
                    value={item.priceAmountUnit ?? ''}
                    disabled={savingId !== null}
                    onChange={(event) => {
                      const value = event.target.value;
                      setItems((current) => current.map((row) => row.id === item.id
                        ? { ...row, priceAmountUnit: value === 'RIAL' || value === 'TOMAN' ? value : null }
                        : row));
                      setSavedId(null);
                    }}
                  >
                    <option value="">{isEnglish ? 'Unknown' : 'نامشخص'}</option>
                    <option value="RIAL">{isEnglish ? 'Rial' : 'ریال'}</option>
                    <option value="TOMAN">{isEnglish ? 'Toman' : 'تومان'}</option>
                  </select>
                </label>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={item.priceAmountUnit === null || savingId !== null}
                  onClick={() => void saveUnit(item)}
                >
                  {savingId === item.id ? (isEnglish ? 'Saving...' : 'در حال ذخیره...') : (isEnglish ? 'Save' : 'ذخیره')}
                </button>
                {savedId === item.id && <span className={styles.savedBadge}>{isEnglish ? 'Saved' : 'ذخیره شد'}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {error !== null && <p className={styles.failNote} role="alert">{error}</p>}
    </div>
  );
}
