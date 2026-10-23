'use client';

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { cx, normalizeError, useLang } from '@ui';
import { changePassword } from '../data/authApi';
import { getAuthStrings } from '../i18n';
import styles from './ChangePasswordCard.module.css';

/**
 * تغییر رمز توسط خود کاربر — the card every role gets INSIDE its own panel:
 * customer session card, admin desk, pos, kitchen, warehouse, shifts, staff.
 * Self-contained; collapses to a one-row toggle so panels stay tidy.
 */
export function ChangePasswordCard() {
  const { lang } = useLang();
  const t = getAuthStrings(lang);

  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [savedTick, setSavedTick] = useState(0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;

    if (next.length < 8) {
      setError(t.errors.passwordShort);
      return;
    }
    if (next !== confirm) {
      setError(t.password.mismatch);
      return;
    }

    setBusy(true);
    setError(undefined);
    try {
      await changePassword({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      setSavedTick(Date.now());
    } catch (caught) {
      const normalized = normalizeError(caught, {
        codeOverrides: { UNAUTHORIZED: t.password.wrongCurrent },
      });
      setError(normalized.message);
    } finally {
      setBusy(false);
    }
  }

  const justSaved = Date.now() - savedTick < 3000;

  if (!open) {
    return (
      <button type="button" className={styles.toggle} onClick={() => setOpen(true)}>
        <KeyRound size={15} aria-hidden />
        <span>{t.password.title}</span>
      </button>
    );
  }

  return (
    <form className={styles.card} onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className={styles.head}>
        <KeyRound size={15} aria-hidden />
        <span className={styles.title}>{t.password.title}</span>
        <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="×">
          ×
        </button>
      </div>

      <label className={styles.label}>
        <Lock size={14} aria-hidden className={styles.icon} />
        <input
          type={show ? 'text' : 'password'}
          dir="ltr"
          className={cx(styles.input, styles.inputWithEye)}
          placeholder={t.password.current}
          autoComplete="current-password"
          value={current}
          disabled={busy}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <button
          type="button"
          className={styles.eye}
          onClick={() => setShow((value) => !value)}
          aria-label={show ? t.hidePassword : t.showPassword}
        >
          {show ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
        </button>
      </label>

      <input
        type={show ? 'text' : 'password'}
        dir="ltr"
        className={styles.inputPlain}
        placeholder={t.password.next}
        autoComplete="new-password"
        value={next}
        disabled={busy}
        onChange={(event) => setNext(event.target.value)}
      />
      <input
        type={show ? 'text' : 'password'}
        dir="ltr"
        className={styles.inputPlain}
        placeholder={t.password.confirm}
        autoComplete="new-password"
        value={confirm}
        disabled={busy}
        onChange={(event) => setConfirm(event.target.value)}
      />

      {error !== undefined && (
        <p role="alert" className={styles.error} dir="auto">
          {error}
        </p>
      )}
      {error === undefined && justSaved && (
        <p role="status" className={styles.saved} dir="auto">
          {t.password.saved}
        </p>
      )}

      <button type="submit" className={styles.submit} disabled={busy} aria-busy={busy || undefined}>
        {busy ? '…' : t.password.submit}
      </button>
    </form>
  );
}
