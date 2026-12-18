'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { getConfigAudit, getServerShopConfig, getShopConfig, subscribeConfig, updateShopConfig } from '@contracts';
import { trpcClient } from '@api';
import { formatNumber, useLang } from '@ui';
import { getAdminStrings } from '../lib/i18n';
import styles from './admin.module.css';

type FieldKey =
  | 'surchargeRate'
  | 'surchargeGraceMinutes'
  | 'depositAmount'
  | 'holdGraceMinutes';

/**
 * The four shop-wide knobs (the v2 DECISION fields), editing the LIVE
 * config store — POS surcharge math and reservation deposits see the
 * change immediately. Every successful save lands in the audit table
 * below (from → to → at), the frontend twin of the backend AuditLog.
 */
export function SettingsForm() {
  const { lang } = useLang();
  const strings = getAdminStrings(lang);
  const config = useSyncExternalStore(subscribeConfig, getShopConfig, getServerShopConfig);
  const audit = useSyncExternalStore(subscribeConfig, getConfigAudit, getConfigAudit);
  const [draft, setDraft] = useState<Record<FieldKey, string>>({
    surchargeRate: String(config.surchargeRate),
    surchargeGraceMinutes: String(config.surchargeGraceMinutes),
    depositAmount: String(config.depositAmount),
    holdGraceMinutes: String(config.holdGraceMinutes),
  });
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [amountUnit, setAmountUnit] = useState<'RIAL' | 'TOMAN' | null>(null);
  const [amountUnitLoaded, setAmountUnitLoaded] = useState(false);
  const [amountUnitSaving, setAmountUnitSaving] = useState(false);
  const [amountUnitError, setAmountUnitError] = useState<string | null>(null);
  const [amountUnitSaved, setAmountUnitSaved] = useState(false);

  useEffect(() => {
    let active = true;
    trpcClient.finance.settings.getAmountUnit.query()
      .then((result) => {
        if (active) setAmountUnit(result.defaultAmountUnit);
      })
      .catch(() => {
        if (active) setAmountUnitError(lang === 'en' ? 'Could not load the shop amount unit.' : 'دریافت واحد مبلغ فروشگاه ناموفق بود.');
      })
      .finally(() => {
        if (active) setAmountUnitLoaded(true);
      });
    return () => { active = false; };
  }, [lang]);

  async function saveAmountUnit(): Promise<void> {
    if (amountUnit === null || amountUnitSaving) return;
    setAmountUnitSaving(true);
    setAmountUnitError(null);
    setAmountUnitSaved(false);
    try {
      const result = await trpcClient.finance.settings.setAmountUnit.mutate({ amountUnit });
      setAmountUnit(result.defaultAmountUnit);
      setAmountUnitSaved(true);
    } catch (cause) {
      setAmountUnitError(cause instanceof Error ? cause.message : (lang === 'en' ? 'Could not save the amount unit.' : 'ذخیره واحد مبلغ انجام نشد.'));
    } finally {
      setAmountUnitSaving(false);
    }
  }

  const fields: readonly { key: FieldKey; label: string; unit: string }[] = [
    { key: 'surchargeRate', label: strings.settings.surchargeRate, unit: strings.settings.unitRate },
    { key: 'surchargeGraceMinutes', label: strings.settings.surchargeGraceMinutes, unit: strings.settings.unitMinutes },
    { key: 'depositAmount', label: strings.settings.depositAmount, unit: strings.settings.unitToman },
    { key: 'holdGraceMinutes', label: strings.settings.holdGraceMinutes, unit: strings.settings.unitMinutes },
  ];

  const parsed = fields.map((field) => {
    const raw = draft[field.key] ?? '';
    const value = Number(raw);
    const valid = raw !== '' && Number.isFinite(value) && value >= 0;
    return { ...field, raw, value, valid };
  });
  const allValid = parsed.every((field) => field.valid);
  const dirty = parsed.some((field) => Number(field.raw) !== config[field.key]);

  function save(): void {
    if (allValid === false) return;
    updateShopConfig({
      surchargeRate: Number(parsed[0]?.raw),
      surchargeGraceMinutes: Number(parsed[1]?.raw),
      depositAmount: Number(parsed[2]?.raw),
      holdGraceMinutes: Number(parsed[3]?.raw),
    });
    setSavedAt(new Date().toTimeString().slice(0, 5));
    setTimeout(() => setSavedAt(null), 2_500);
  }

  return (
    <>
    <section className={styles.zone}>
      <h2 className={styles.heading}>{lang === 'en' ? 'Shop amount unit' : 'واحد مبلغ فروشگاه'}</h2>
      <p className={styles.note}>
        {lang === 'en'
          ? 'Choose the default unit used for entering and displaying amounts. Legacy records with an unknown unit are not converted automatically. Invoice display integration is being completed separately.'
          : 'واحد پیش‌فرض ورود و نمایش مبالغ را انتخاب کنید. اسناد قدیمی با واحد نامشخص خودکار تبدیل نمی‌شوند؛ اتصال نمایش همه فاکتورها در مرحله جداگانه تکمیل می‌شود.'}
      </p>
      {!amountUnitLoaded ? (
        <p className={styles.empty}>{lang === 'en' ? 'Loading amount unit...' : 'در حال دریافت واحد مبلغ...'}</p>
      ) : (
        <div className={styles.settingField}>
          <label className={styles.fieldLabel} htmlFor="shop-default-amount-unit">
            {lang === 'en' ? 'Default amount unit' : 'واحد پیش‌فرض مبلغ'}
          </label>
          <select
            id="shop-default-amount-unit"
            className={styles.numberInput}
            value={amountUnit ?? ''}
            disabled={amountUnitSaving}
            onChange={(event) => {
              const value = event.target.value;
              setAmountUnit(value === 'RIAL' || value === 'TOMAN' ? value : null);
              setAmountUnitSaved(false);
              setAmountUnitError(null);
            }}
          >
            <option value="">{lang === 'en' ? 'Not configured' : 'هنوز انتخاب نشده'}</option>
            <option value="RIAL">{lang === 'en' ? 'Rial (IRR)' : 'ریال'}</option>
            <option value="TOMAN">{lang === 'en' ? 'Toman' : 'تومان'}</option>
          </select>
        </div>
      )}
      {amountUnitError !== null && <p className={styles.failNote} role="alert">{amountUnitError}</p>}
      <div className={styles.actionsRow}>
        <button type="button" className={styles.primaryButton} disabled={!amountUnitLoaded || amountUnit === null || amountUnitSaving} onClick={() => void saveAmountUnit()}>
          {amountUnitSaving ? (lang === 'en' ? 'Saving...' : 'در حال ذخیره...') : (lang === 'en' ? 'Save amount unit' : 'ذخیره واحد مبلغ')}
        </button>
        {amountUnitSaved && <span className={styles.savedBadge}>{lang === 'en' ? 'Saved to shop settings' : 'در تنظیمات فروشگاه ذخیره شد'}</span>}
      </div>
    </section>
    <section className={styles.zone}>
      <h2 className={styles.heading}>{strings.settings.heading}</h2>
      <div className={styles.settingsGrid}>
        {parsed.map((field) => (
          <div key={field.key} className={styles.settingField}>
            <label className={styles.fieldLabel} htmlFor={`cfg-${field.key}`}>
              {field.label}
            </label>
            <input
              id={`cfg-${field.key}`}
              className={styles.numberInput}
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              value={field.raw}
              onChange={(event) => setDraft((prev) => ({ ...prev, [field.key]: event.target.value }))}
            />
            <span className={styles.fieldUnit}>{field.unit}</span>
          </div>
        ))}
      </div>
      {parsed.some((field) => field.valid === false) && (
        <p className={styles.failNote} dir="auto">{strings.settings.invalid}</p>
      )}
      <div className={styles.actionsRow}>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={allValid === false || dirty === false}
          onClick={save}
        >
          {strings.settings.save}
        </button>
        {savedAt !== null && (
          <span className={styles.savedBadge} dir="auto">
            {strings.settings.saved} · <span dir="ltr">{savedAt}</span>
          </span>
        )}
      </div>

      <h3 className={styles.subHeading}>{strings.settings.auditHeading}</h3>
      {audit.length === 0 ? (
        <p className={styles.empty}>{strings.settings.auditEmpty}</p>
      ) : (
        <table className={styles.auditTable}>
          <thead>
            <tr>
              <th>{strings.settings.changedAt}</th>
              <th>{strings.settings.from}</th>
              <th>{strings.settings.to}</th>
            </tr>
          </thead>
          <tbody>
            {[...audit].reverse().map((change) => (
              <tr key={`${change.field}-${change.atISO}`}>
                <td dir="auto">{change.field} · <span dir="ltr">{change.atISO.slice(11, 16)}</span></td>
                <td dir="ltr">{formatNumber(change.from)}</td>
                <td dir="ltr">{formatNumber(change.to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
    </>
  );
}
