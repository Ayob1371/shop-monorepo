import { Badge, Button, useLang } from '@ui';
import type { SessionUser } from '../data/authApi';
import { getAuthStrings } from '../i18n';
import { ChangePasswordCard } from './ChangePasswordCard';

interface SessionCardProps {
  user: SessionUser;
  isLoggingOut: boolean;
  onLogout: () => void;
}

/** Presentational summary of the active session — localized. */
export function SessionCard({ user, isLoggingOut, onLogout }: SessionCardProps) {
  const { lang } = useLang();
  const t = getAuthStrings(lang);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted">{t.session.welcome}</p>
        <p className="text-lg font-medium text-ink">{user.name ?? user.mobile ?? user.email}</p>
        <p dir="ltr" className="text-left text-sm text-ink-muted">
          {user.mobile ?? user.email}
        </p>
      </div>
      <div className="flex items-center justify-between">
        <Badge variant="info" dir="ltr">
          {user.role}
        </Badge>
        <span className="text-xs text-ink-muted">
          {t.session.warehouses(user.warehouseIds.length)}
        </span>
      </div>
      <ChangePasswordCard />
      <Button variant="secondary" loading={isLoggingOut} onClick={onLogout}>
        {t.session.signOut}
      </Button>
    </div>
  );
}
