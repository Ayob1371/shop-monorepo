import { Clock, Navigation, Phone } from 'lucide-react';
import type { HomeStrings } from '../lib/i18n';

interface SiteFooterProps {
  t: HomeStrings;
}

/** Compact glass footer — name, address, phone, hours in a tidy column. */
export function SiteFooter({ t }: SiteFooterProps) {
  return (
    <footer className="mt-10 flex flex-col gap-3 rounded-t-3xl border-t border-line bg-card/60 px-5 py-6 backdrop-blur-md">
      <p className="text-sm font-semibold text-ink">{t.shopName}</p>

      <p className="flex items-center gap-2 text-xs text-ink-muted">
        <Navigation size={14} aria-hidden className="shrink-0 text-brand" />
        {t.footer.address}
      </p>

      <a
        href={`tel:${t.footer.phone.replace(/\s/g, '')}`}
        dir="ltr"
        className="flex items-center gap-2 text-xs text-ink-muted transition-colors hover:text-ink"
      >
        <Phone size={14} aria-hidden className="shrink-0 text-brand" />
        {t.footer.phone}
      </a>

      <p className="flex items-center gap-2 text-xs text-ink-muted">
        <Clock size={14} aria-hidden className="shrink-0 text-brand" />
        {t.footer.hours}
      </p>
    </footer>
  );
}
