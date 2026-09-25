import type { Metadata } from 'next';
import { AdminView } from '@/app/_modules/admin';

export const metadata: Metadata = {
  title: 'پنل مدیریت',
};

export default function AdminPage() {
  return <AdminView />;
}
