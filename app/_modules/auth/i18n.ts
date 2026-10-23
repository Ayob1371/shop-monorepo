/**
 * Per-language UI strings of the auth module. The shared i18n store owns
 * WHICH language is active; this file owns WHAT the module says in it.
 */
import { formatNumber, type Lang } from '@ui';

export interface AuthStrings {
  title: string;
  mobilePlaceholder: string;
  passwordPlaceholder: string;
  forgotPassword: string;
  submit: string;
  showPassword: string;
  hidePassword: string;
  tabs: { login: string; register: string };
  register: {
    title: string;
    intro: string;
    namePlaceholder: string;
    submit: string;
    clubNote: string;
  };
  password: {
      title: string;
      current: string;
      next: string;
      confirm: string;
      submit: string;
      saved: string;
      mismatch: string;
      wrongCurrent: string;
    };
  errors: {
    mobileRequired: string;
    mobileInvalid: string;
    passwordShort: string;
    nameRequired: string;
    wrongCredentials: string;
    mobileTaken: string;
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
    mobilePlaceholder: '۰۹۱۲ ۳۴۵ ۶۷۸۹',
    passwordPlaceholder: 'رمز عبور',
    forgotPassword: 'رمز عبور را فراموش کرده‌اید؟',
    submit: 'ورود',
    showPassword: 'نمایش رمز',
    hidePassword: 'مخفی کردن رمز',
    tabs: { login: 'ورود', register: 'ثبت‌نام' },
    register: {
      title: 'ساخت حساب مشتری',
      intro: 'با شماره موبایل عضو شوید و مشتری ثابت آرام بمانید.',
      namePlaceholder: 'نام و نام خانوادگی',
      submit: 'ثبت‌نام',
      clubNote: 'عضویت، شماره اشتراک باشگاه مشتریان را برای شما فعال می‌کند.',
    },
    password: {
      title: 'تغییر رمز عبور',
      current: 'رمز فعلی',
      next: 'رمز جدید',
      confirm: 'تکرار رمز جدید',
      submit: 'ذخیره رمز جدید',
      saved: 'رمز با موفقیت عوض شد.',
      mismatch: 'تکرار رمز با رمز جدید یکسان نیست.',
      wrongCurrent: 'رمز فعلی اشتباه است.',
    },
    errors: {
      mobileRequired: 'شماره موبایل را وارد کنید.',
      mobileInvalid: 'شماره باید ۱۱ رقم باشد و با ۰۹ شروع شود.',
      passwordShort: 'رمز عبور باید حداقل ۸ نویسه باشد.',
      nameRequired: 'نام را وارد کنید (حداقل ۲ نویسه).',
      wrongCredentials: 'شماره موبایل یا رمز عبور اشتباه است.',
      mobileTaken: 'این شماره قبلاً ثبت شده — وارد شوید.',
    },
    session: {
      welcome: 'خوش آمدید',
      signOut: 'خروج از حساب',
      warehouses: (count) => `${formatNumber(count)} انبار`,
    },
  },
  en: {
    title: 'Sign in',
    mobilePlaceholder: '0912 345 6789',
    passwordPlaceholder: 'Password',
    forgotPassword: 'Forgot your password?',
    submit: 'Sign in',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    tabs: { login: 'Sign in', register: 'Register' },
    register: {
      title: 'Create a customer account',
      intro: 'Join with your mobile number and become a regular at Aram.',
      namePlaceholder: 'Full name',
      submit: 'Register',
      clubNote: 'Registration activates your Aram loyalty club membership number.',
    },
    password: {
      title: 'Change password',
      current: 'Current password',
      next: 'New password',
      confirm: 'Repeat new password',
      submit: 'Save new password',
      saved: 'Password changed successfully.',
      mismatch: 'The repeated password does not match.',
      wrongCurrent: 'The current password is wrong.',
    },
    errors: {
      mobileRequired: 'Enter your mobile number.',
      mobileInvalid: 'The number must be 11 digits starting with 09.',
      passwordShort: 'Password must be at least 8 characters.',
      nameRequired: 'Enter your name (at least 2 characters).',
      wrongCredentials: 'Wrong mobile number or password.',
      mobileTaken: 'This number is already registered — sign in instead.',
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
