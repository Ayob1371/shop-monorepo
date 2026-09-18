/**
 * Per-language UI strings of the auth module. The shared i18n store owns
 * WHICH language is active; this file owns WHAT the module says in it.
 */
import { formatNumber, type Lang } from '@ui';

export interface AuthStrings {
  title: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  forgotPassword: string;
  submit: string;
  errors: {
    emailRequired: string;
    emailInvalid: string;
    passwordShort: string;
    wrongCredentials: string;
  };
  session: {
    welcome: string;
    signOut: string;
    warehouses: (count: number) => string;
  };
}

const STRINGS: Record<Lang, AuthStrings> = {
  fa: {
    title: 'ورود',
    emailPlaceholder: 'ایمیل',
    passwordPlaceholder: 'رمز عبور',
    forgotPassword: 'رمز عبور را فراموش کرده‌اید؟',
    submit: 'ورود',
    errors: {
      emailRequired: 'ایمیل را وارد کنید.',
      emailInvalid: 'فرمت ایمیل معتبر نیست.',
      passwordShort: 'رمز عبور باید حداقل ۸ نویسه باشد.',
      wrongCredentials: 'ایمیل یا رمز عبور اشتباه است.',
    },
    session: {
      welcome: 'خوش آمدید',
      signOut: 'خروج از حساب',
      warehouses: (count) => `${formatNumber(count)} انبار`,
    },
  },
  en: {
    title: 'Sign in',
    emailPlaceholder: 'Email',
    passwordPlaceholder: 'Password',
    forgotPassword: 'Forgot your password?',
    submit: 'Sign in',
    errors: {
      emailRequired: 'Enter your email.',
      emailInvalid: 'Invalid email format.',
      passwordShort: 'Password must be at least 8 characters.',
      wrongCredentials: 'Wrong email or password.',
    },
    session: {
      welcome: 'Welcome',
      signOut: 'Sign out',
      warehouses: (count) =>
        `${formatNumber(count, 'en-US')} ${count === 1 ? 'warehouse' : 'warehouses'}`,
    },
  },
};

export function getAuthStrings(lang: Lang): AuthStrings {
  return STRINGS[lang];
}
