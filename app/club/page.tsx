import type { Metadata } from 'next';
import { SiteNav } from '@ui';
import { ClubView } from '@/app/_modules/club';

export const metadata: Metadata = {
  title: 'باشگاه مشتریان آرام',
  description: 'عضویت ویژه رستوران سنتی آرام — امتیاز، گردونه شانس، کوپن و پیشنهادهای اختصاصی',
};

export const dynamic = 'force-static';

export default function ClubPage() {
  return (
    <>
      <SiteNav />
      <ClubView />
    </>
  );
}
