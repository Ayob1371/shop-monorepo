import type { Metadata } from 'next';
import { AuthPanel } from '@/app/_modules/auth';

export const metadata: Metadata = {
  title: 'ورود',
};

export default function LoginPage() {
  // No forced redirect: roleLanding sends each staff role to their own
  // surface (pos/kitchen/admin/…) and customers to the storefront.
  return <AuthPanel />;
}
