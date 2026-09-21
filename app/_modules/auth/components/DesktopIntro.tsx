'use client';

import { CalendarCheck, Music4, ShoppingBag } from 'lucide-react';
import { useLang } from '@ui';

const FEATURES = [
  { key: 'order', icon: ShoppingBag, fa: 'سفارش آنلاین غذا', en: 'Order food online' },
  { key: 'music', icon: Music4, fa: 'موسیقی زنده هر جمعه', en: 'Live music every Friday' },
  { key: 'reserve', icon: CalendarCheck, fa: 'رزرو تخت و کلبه', en: 'Reserve beds & cabins' },
] as const;

interface DesktopIntroProps {
  shopName: string;
  tagline: string;
}

/** Desktop-only branding column of the login scene (sea-breeze colors). */
export function DesktopIntro({ shopName, tagline }: DesktopIntroProps) {
  const { lang } = useLang();

  return (
    <div className="brand">
      <h1 className="brandTitle">{shopName}</h1>
      <span aria-hidden className="brandLine" />
      <p className="brandTag">{tagline}</p>

      <div className="features">
        {FEATURES.map(({ key, icon: Icon, fa, en }) => (
          <p key={key} className="feature">
            <span aria-hidden className="featureIcon">
              <Icon size={18} />
            </span>
            {lang === 'fa' ? fa : en}
          </p>
        ))}
      </div>
    </div>
  );
}
