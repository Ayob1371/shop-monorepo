'use client';

import { useState, type FormEvent } from 'react';
import { Lock, Mail } from 'lucide-react';
import { normalizeError } from '@ui';
import { login } from '../hooks/useSession';
import styles from './LoginForm.module.css';

/** The backend maps wrong credentials to UNAUTHORIZED — but its generic copy
 *  («ابتدا وارد حساب خود شوید») is nonsense mid-login, so we override it. */
const UNAUTHORIZED_COPY = 'ایمیل یا رمز عبور اشتباه است.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8; // mirrors the backend zod contract

interface LoginFormProps {
  /** Fired exactly once after a successful login (before any redirect). */
  onSuccess?: () => void;
}

/** Client-side first line of defense with Persian copy — server zod
 *  messages are English, so we pre-check the same two rules locally. */
function validate(email: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {};

  if (email === '') {
    errors.email = 'ایمیل را وارد کنید.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'فرمت ایمیل معتبر نیست.';
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = 'رمز عبور باید حداقل ۸ نویسه باشد.';
  }

  return errors;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate(email.trim(), password);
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
        codeOverrides: { UNAUTHORIZED: UNAUTHORIZED_COPY },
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
      <h2 className={styles.title}>ورود</h2>

      <div className={styles.inputBox}>
        <Mail size={20} aria-hidden className={styles.inputIcon} />
        <input
          type="email"
          dir="ltr"
          className={styles.input}
          placeholder="ایمیل"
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
          placeholder="رمز عبور"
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
          رمز عبور را فراموش کرده‌اید؟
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
        ورود
      </button>
    </form>
  );
}
