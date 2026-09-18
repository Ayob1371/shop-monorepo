/**
 * Scene-level bilingual copy (fa/en). Pure data — no React.
 * Scope note: this covers the login scene only; app-wide i18n is a
 * separate future milestone (server messages included).
 */

export type Locale = 'fa' | 'en';

export interface LoginCopy {
  title: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  forgot: string;
  submit: string;
  emailRequired: string;
  emailInvalid: string;
  passwordShort: string;
  unauthorized: string;
  welcome: string;
  logout: string;
  warehouses: string;
}

export const LOGIN_COPY: Record<Locale, LoginCopy> = {
  fa: {
    title: 'ورود',
    emailPlaceholder: 'ایمیل',
    passwordPlaceholder: 'رمز عبور',
    forgot: 'رمز عبور را فراموش کرده‌اید؟',
    submit: 'ورود',
    emailRequired: 'ایمیل را وارد کنید.',
    emailInvalid: 'فرمت ایمیل معتبر نیست.',
    passwordShort: 'رمز عبور باید حداقل ۸ نویسه باشد.',
    unauthorized: 'ایمیل یا رمز عبور اشتباه است.',
    welcome: 'خوش آمدید',
    logout: 'خروج از حساب',
    warehouses: 'انبار',
  },
  en: {
    title: 'Login',
    emailPlaceholder: 'Email',
    passwordPlaceholder: 'Password',
    forgot: 'Forgot password?',
    submit: 'Login',
    emailRequired: 'Email is required.',
    emailInvalid: 'Email format is invalid.',
    passwordShort: 'Password must be at least 8 characters.',
    unauthorized: 'Wrong email or password.',
    welcome: 'Welcome',
    logout: 'Log out',
    warehouses: 'warehouses',
  },
};
