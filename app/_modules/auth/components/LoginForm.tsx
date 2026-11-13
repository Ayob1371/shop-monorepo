'use client';

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Phone } from 'lucide-react';
import { cx, normalizeError, useLang } from '@ui';
import type { SessionUser } from '../data/authApi';
import { login } from '../hooks/useSession';
import { fetchSessionUser, MOBILE_PATTERN, normalizeMobileInput } from '../data/authApi';
import { getAuthStrings } from '../i18n';
import styles from './LoginForm.module.css';

const PASSWORD_MIN_LENGTH = 4; // mirrors the backend zod contract

interface LoginFormProps {
  /** Fired exactly once after a successful login, carrying the hydrated
   *  session user (role included) — the parent lands the user by role. */
  onSuccess?: (user: SessionUser) => void;
}

/** Client-side first line of defense — localized Persian/English copy.
 *  Server zod messages are English, so we pre-check the same rules locally. */
function validate(
  mobile: string,
  password: string,
  messages: { mobileRequired: string; mobileInvalid: string; passwordShort: string },
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (mobile === '') {
    errors.mobile = messages.mobileRequired;
  } else if (!MOBILE_PATTERN.test(mobile)) {
    errors.mobile = messages.mobileInvalid;
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = messages.passwordShort;
  }

  return errors;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { lang } = useLang();
  const t = getAuthStrings(lang);

  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate(mobile, password, t.errors);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(undefined);
    setFieldErrors({});

    try {
      await login(mobile, password);
      const user = await fetchSessionUser();
      if (user !== null) onSuccess?.(user);
    } catch (error) {
      const normalized = normalizeError(error, {
        codeOverrides: { UNAUTHORIZED: t.errors.wrongCredentials },
      });
      const typedMobile = normalizeMobileInput(mobile);
      const faDigits = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      setFormError(
        normalized.message === t.errors.wrongCredentials && typedMobile !== ''
          ? `${t.errors.wrongCredentials} — ${lang === 'fa' ? 'شمارهٔ واردشده' : 'entered number'}: ${faDigits(typedMobile)}`
          : normalized.message,
      );
      setFieldErrors(normalized.fieldErrors);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
    >
      <h2 className={styles.title}>{t.title}</h2>

      <div className={styles.inputBox}>
        <Phone size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="tel"
          dir="ltr"
          className={styles.input}
          placeholder={t.mobilePlaceholder}
          value={mobile}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.mobile !== undefined || undefined}
          onChange={(event) => setMobile(normalizeMobileInput(event.target.value))}
        />
      </div>
      {fieldErrors.mobile !== undefined && (
        <p role="alert" className={styles.fieldError}>
          {fieldErrors.mobile}
        </p>
      )}

      <div className={styles.inputBox}>
        <Lock size={20} aria-hidden className={styles.inputIcon} />
        <input
          type={showPassword ? 'text' : 'password'}
          dir="ltr"
          className={cx(styles.input, styles.inputWithEye)}
          placeholder={t.passwordPlaceholder}
          autoComplete="current-password"
          value={password}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.password !== undefined || undefined}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button
          type="button"
          className={styles.eyeBtn}
          onClick={() => setShowPassword((value) => !value)}
          aria-label={showPassword ? t.hidePassword : t.showPassword}
          title={showPassword ? t.hidePassword : t.showPassword}
          tabIndex={0}
        >
          {showPassword ? (
            <EyeOff size={18} aria-hidden />
          ) : (
            <Eye size={18} aria-hidden />
          )}
        </button>
      </div>
      {fieldErrors.password !== undefined && (
        <p role="alert" className={styles.fieldError}>
          {fieldErrors.password}
        </p>
      )}

      <div className={styles.forgot}>
        <a href="#" className={styles.forgotLink}>
          {t.forgotPassword}
        </a>
      </div>

      {formError !== undefined && (
        <p role="alert" className={styles.formError}>
          {formError}
        </p>
      )}

      <button
        type="submit"
        className={styles.submit}
        disabled={isSubmitting}
        aria-busy={isSubmitting || undefined}
      >
        {isSubmitting && <span aria-hidden className={styles.spinner} />}
        {t.submit}
      </button>
    </form>
  );
}
