import type { Metadata } from 'next';
import { HomeView } from '@/app/_modules/home';

export const metadata: Metadata = {
  title: 'رستوران آرام | منوی آنلاین',
};

export default function Page() {
  return <HomeView />;
}
