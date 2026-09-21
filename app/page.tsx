import type { Metadata } from 'next';
import { HomeView } from '@/app/_modules/home';

export const metadata: Metadata = {
  title: 'منوی آنلاین',
};

export default function Page() {
  return <HomeView />;
}
