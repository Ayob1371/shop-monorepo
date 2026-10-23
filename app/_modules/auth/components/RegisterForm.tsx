'use client';

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Phone, Sparkles, UserRound } from 'lucide-react';
import { cx, normalizeError, useLang } from '@ui';
import type { SessionUser } from '../data/authApi';
import { register } from '../hooks/useSession';
import { fetchSessionUser, MOBILE_PATTERN, normalizeMobileInput } from '../data/authApi';
import { getAuthStrings } from '../i18n';
import styles from './LoginForm.module.css';

const PASSWORD_MIN_LENGTH = 8;

interface RegisterFormProps {
  /** Fired after the account is created and the session is live. */
  onSuccess?: (user: SessionUser) => void;
}

/** ثبت‌نام مشتری — یوزرنیم شماره موبایل است؛ بعد از ثبت، خودکار وارد می‌شود. */
export function RegisterForm({ onSuccess }: RegisterFormProps) {
  const { lang } = useLang();
  const t = getAuthStrings(lang);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (name.trim().length < 2) errors.name = t.errors.nameRequired;
    if (mobile === '') errors.mobile = t.errors.mobileRequired;
    else if (!MOBILE_PATTERN.test(mobile)) errors.mobile = t.errors.mobileInvalid;
    if (password.length < PASSWORD_MIN_LENGTH) errors.password = t.errors.passwordShort;
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(undefined);
    setFieldErrors({});

    try {
      await register({ name: name.trim(), mobile, password });
      const user = await fetchSessionUser();
      if (user !== null) onSuccess?.(user);
    } catch (error) {
      const normalized = normalizeError(error, {
        codeOverrides: {
          CONFLICT: t.errors.mobileTaken,
          BAD_REQUEST: t.errors.mobileInvalid,
        },
      });
      setFormError(normalized.message);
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
      <h2 className={styles.title}>{t.register.title}</h2>
      <p className={styles.registerIntro}>{t.register.intro}</p>

      <div className={styles.inputBox}>
        <UserRound size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="text"
          className={styles.input}
          placeholder={t.register.namePlaceholder}
          autoComplete="name"
          value={name}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.name !== undefined || undefined}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      {fieldErrors.name !== undefined && (
        <p role="alert" className={styles.fieldError}>
          {fieldErrors.name}
        </p>
      )}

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
          autoComplete="new-password"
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
          {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
      {fieldErrors.password !== undefined && (
        <p role="alert" className={styles.fieldError}>
          {fieldErrors.password}
        </p>
      )}

      <div className={styles.clubNote}>
        <Sparkles size={15} aria-hidden className={styles.clubIcon} />
        <span>{t.register.clubNote}</span>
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
        {t.register.submit}
      </button>
    </form>
  );
}
