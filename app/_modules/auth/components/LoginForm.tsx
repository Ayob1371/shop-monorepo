'use client';

import { useState, type FormEvent } from 'react';
import { normalizeError } from '@ui';
import { login } from '../hooks/useSession';
import { LOGIN_COPY, type LoginCopy } from '../lib/copy';
import { useLocale } from '../lib/useLocale';
import { LockIcon, MailIcon } from './icons';
import styles from './LoginForm.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8; // mirrors the backend zod contract

interface LoginFormProps {
  /** Fired exactly once after a successful login (before any redirect). */
  onSuccess?: () => void;
}

/** Client-side first line of defense, localized — server zod messages are
 *  English, so we pre-check the same two rules locally with scene copy. */
function validate(email: string, password: string, copy: LoginCopy): Record<string, string> {
  const errors: Record<string, string> = {};

  if (email === '') {
    errors.email = copy.emailRequired;
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = copy.emailInvalid;
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = copy.passwordShort;
  }

  return errors;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { locale } = useLocale();
  const copy = LOGIN_COPY[locale];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate(email.trim(), password, copy);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(undefined);
    setFieldErrors({});

    try {
      await login(email.trim(), password);
      onSuccess?.();
    } catch (error) {
      const normalized = normalizeError(error, {
        codeOverrides: { UNAUTHORIZED: copy.unauthorized },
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
      <h2 className={styles.title}>{copy.title}</h2>

      <div className={styles.inputBox}>
        <MailIcon size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="email"
          dir="ltr"
          className={styles.input}
          placeholder={copy.emailPlaceholder}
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
        <LockIcon size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="password"
          dir="ltr"
          className={styles.input}
          placeholder={copy.passwordPlaceholder}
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
          {copy.forgot}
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
        {copy.submit}
      </button>
    </form>
  );
}
