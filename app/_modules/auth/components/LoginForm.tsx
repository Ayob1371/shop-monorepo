'use client';

import { useState, type FormEvent } from 'react';
import { Lock, Mail } from 'lucide-react';
import { normalizeError, useLang } from '@ui';
import type { SessionUser } from '../data/authApi';
import { login } from '../hooks/useSession';
import { fetchSessionUser } from '../data/authApi';
import { getAuthStrings } from '../i18n';
import styles from './LoginForm.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8; // mirrors the backend zod contract

interface LoginFormProps {
  /** Fired exactly once after a successful login, carrying the hydrated
   *  session user (role included) — the parent lands the user by role. */
  onSuccess?: (user: SessionUser) => void;
}

/** Client-side first line of defense — localized Persian/English copy.
 *  Server zod messages are English, so we pre-check the same rules locally. */
function validate(
  email: string,
  password: string,
  messages: { emailRequired: string; emailInvalid: string; passwordShort: string },
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (email === '') {
    errors.email = messages.emailRequired;
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = messages.emailInvalid;
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = messages.passwordShort;
  }

  return errors;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { lang } = useLang();
  const t = getAuthStrings(lang);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate(email.trim(), password, t.errors);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(undefined);
    setFieldErrors({});

    try {
      await login(email.trim(), password);
      const user = await fetchSessionUser();
      if (user !== null) onSuccess?.(user);
    } catch (error) {
      const normalized = normalizeError(error, {
        codeOverrides: { UNAUTHORIZED: t.errors.wrongCredentials },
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
      <h2 className={styles.title}>{t.title}</h2>

      <div className={styles.inputBox}>
        <Mail size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="email"
          dir="ltr"
          className={styles.input}
          placeholder={t.emailPlaceholder}
          autoComplete="email"
          value={email}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.email !== undefined || undefined}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      {fieldErrors.email !== undefined && (
        <p role="alert" className={styles.fieldError}>
          {fieldErrors.email}
        </p>
      )}

      <div className={styles.inputBox}>
        <Lock size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="password"
          dir="ltr"
          className={styles.input}
          placeholder={t.passwordPlaceholder}
          autoComplete="current-password"
          value={password}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.password !== undefined || undefined}
          onChange={(event) => setPassword(event.target.value)}
        />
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
