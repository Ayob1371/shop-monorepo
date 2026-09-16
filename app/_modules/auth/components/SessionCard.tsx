import { Badge, Button, formatNumber } from '@ui';
import type { SessionUser } from '../data/authApi';

interface SessionCardProps {
  user: SessionUser;
  isLoggingOut: boolean;
  onLogout: () => void;
}

/** Presentational summary of the active session — no hooks, props only. */
export function SessionCard({ user, isLoggingOut, onLogout }: SessionCardProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted">خوش آمدید</p>
        <p className="text-lg font-medium text-ink">{user.name ?? user.email}</p>
        <p dir="ltr" className="text-left text-sm text-ink-muted">
          {user.email}
        </p>
      </div>
      <div className="flex items-center justify-between">
        <Badge variant="info" dir="ltr">
          {user.role}
        </Badge>
        <span className="text-xs text-ink-muted">
          {formatNumber(user.warehouseIds.length)} انبار
        </span>
      </div>
      <Button variant="secondary" loading={isLoggingOut} onClick={onLogout}>
        خروج از حساب
      </Button>
    </div>
  );
}
