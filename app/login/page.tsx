import type { Metadata } from 'next';
import { AuthPanel } from '@/app/_modules/auth';

export const metadata: Metadata = {
  title: 'ورود | فروشگاه',
};

export default function LoginPage() {
  return <AuthPanel redirectAfterLogin="/" />;
}
