'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Badge, Button, Card, Input, LanguageToggle } from '@ui';
import { useSession, ChangePasswordCard } from '@/app/_modules/auth';
import { normalizeMobileInput } from '@/app/_modules/auth/data/authApi';
import {
  createStaff,
  fetchLoginAudit,
  listStaff,
  resetStaffPassword,
  roleFa,
  type LoginAuditRow,
  type StaffAccess,
  type StaffUser,
} from '../data/staffApi';
import styles from '../staff.module.css';

const ROLE_OPTIONS = [
  { value: 'CASHIER', label: 'صندوقدار' },
  { value: 'WAITER', label: 'گارسون' },
  { value: 'KITCHEN', label: 'آشپزخانه' },
  { value: 'SUPPORT', label: 'پشتیبانی' },
  { value: 'INVENTORY_MANAGER', label: 'انباردار' },
  { value: 'MANAGER', label: 'مدیر' },
  { value: 'ADMIN', label: 'ادمین' },
  { value: 'SUPER_ADMIN', label: 'مدیر ارشد' },
] as const;

type Tab = 'people' | 'audit';

/**
 * مدیریت پرسنل رستوران آرام — فقط مدیر.
 * ساخت یوزر برای صندوقدار/آشپزخانه/انباردار/پشتیبانی با رمز انتخابی مدیر،
 * تغییر رمز، و لاگ کامل ورودها (موفق/ناموفق با IP و مرورگر).
 */
export function StaffView() {
  const { user } = useSession();
  const [tab, setTab] = useState<Tab>('people');
  const [access, setAccess] = useState<StaffAccess | null>(null);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [audit, setAudit] = useState<LoginAuditRow[]>([]);
  const [onlyFailed, setOnlyFailed] = useState(false);

  // فرم افزودن
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<string>('CASHIER');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [people, log] = await Promise.all([listStaff(), fetchLoginAudit(onlyFailed)]);
    setAccess(people.access);
    setUsers(people.users);
    setAudit(log.rows);
  }, [onlyFailed]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await createStaff({ mobile: mobile.trim(), name: name.trim(), password, role });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        setMobile('');
        setName('');
        setPassword('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (userId: string, userLabel: string) => {
    const newPassword = window.prompt(`رمز جدید برای ${userLabel} (حداقل ۸ کاراکتر):`);
    if (!newPassword) return;
    const r = await resetStaffPassword(userId, newPassword);
    setMsg({ ok: r.ok, text: r.message });
  };

  const renderAccessNote = () => {
    if (!access) return <p className={styles.note}>در حال بررسی دسترسی…</p>;
    if (access.authorized) return null;
    if (access.reason === 'NO_SESSION')
      return (
        <Card className={styles.notice}>
          <strong>اول وارد شوید</strong>
          <p>برای مدیریت پرسنل، با حساب مدیر از صفحه <a href="/login">ورود</a> وارد شوید.</p>
        </Card>
      );
    if (access.reason === 'FORBIDDEN')
      return (
        <Card className={styles.notice}>
          <strong>دسترسی محدود</strong>
          <p>مدیریت پرسنل فقط با نقش مدیر (MANAGER) امکان‌پذیر است.</p>
        </Card>
      );
    return (
      <Card className={styles.notice}>
        <strong>سرور در دسترس نیست</strong>
        <p>حالت نمایشی: مدیریت پرسنل و لاگ ورود به اتصال زنده بک‌اند نیاز دارد. بقیه صفحات سایت کار می‌کنند.</p>
      </Card>
    );
  };

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>مدیریت پرسنل</h1>
          <p className={styles.subtitle}>
            {user ? `${user.name ?? user.email} — ${roleFa(user.role)}` : 'ورود مدیر لازم است'}
          </p>
        </div>
        <LanguageToggle />
      </div>

      <div className={styles.tabs} role="tablist">
        <button
          className={tab === 'people' ? styles.tabActive : styles.tab}
          onClick={() => setTab('people')}
          role="tab"
          aria-selected={tab === 'people'}
        >
          پرسنل ({users.length})
        </button>
        <button
          className={tab === 'audit' ? styles.tabActive : styles.tab}
          onClick={() => setTab('audit')}
          role="tab"
          aria-selected={tab === 'audit'}
        >
          لاگ ورود ({audit.length})
        </button>
      </div>

      {renderAccessNote()}

      {access?.authorized && tab === 'people' ? (
        <>
          <Card className={styles.formCard}>
            <h2>افزودن عضو جدید تیم</h2>
            <div className={styles.formGrid}>
              <Input label="نام و نام خانوادگی" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلا علی رضایی" />
              <Input label="شماره موبایل (نام کاربری)" value={mobile} onChange={(e) => setMobile(normalizeMobileInput(e.target.value))} placeholder="09123456789" type="tel" inputMode="numeric" pattern="[0-9]*" dir="ltr" />
              <div className="relative">
                <Input label="رمز عبور (حداقل ۸ کاراکتر)" value={password} onChange={(e) => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} dir="ltr" />
                <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'} className="absolute end-2 top-8 grid size-7 place-items-center rounded-md text-ink-muted hover:bg-brand/10 hover:text-ink">
                  {showPassword ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                </button>
              </div>
              <label className={styles.selectLabel}>
                نقش
                <select className={styles.select} value={role} onChange={(e) => setRole(e.target.value)}>
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </label>
            </div>
            {msg ? <p className={msg.ok ? styles.okMsg : styles.errMsg}>{msg.text}</p> : null}
            <Button onClick={handleCreate} loading={busy}>ایجاد کاربر</Button>
          </Card>

          <div className={styles.peopleList}>
            {users.map((u) => (
              <div key={u.id} className={styles.peopleRow}>
                <div className={styles.peopleMain}>
                  <strong>{u.name ?? '—'}</strong>
                  <span dir="ltr" className={styles.peopleEmail}>{u.mobile ?? u.email}</span>
                </div>
                <Badge variant={u.role === 'MANAGER' || u.role === 'ADMIN' || u.role === 'SUPER_ADMIN' ? 'info' : 'neutral'}>{roleFa(u.role)}</Badge>
                <span className={styles.peopleMeta}>
                  {u.lastLoginAtISO
                    ? `آخرین ورود: ${new Date(u.lastLoginAtISO).toLocaleString('fa-IR')}`
                    : 'هنوز وارد نشده'}
                </span>
                <Button variant="ghost" size="sm" onClick={() => handleReset(u.id, u.mobile ?? u.email)}>
                  تغییر رمز
                </Button>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {access?.authorized && tab === 'audit' ? (
        <>
          <label className={styles.filterRow}>
            <input
              type="checkbox"
              checked={onlyFailed}
              onChange={(e) => setOnlyFailed(e.target.checked)}
            />
            فقط ورودهای ناموفق
          </label>
          <div className={styles.auditList}>
            {audit.map((row) => (
              <div key={row.id} className={`${styles.auditRow} ${row.ok ? '' : styles.auditFail}`}>
                <Badge variant={row.ok ? 'success' : 'error'}>{row.ok ? 'موفق' : 'ناموفق'}</Badge>
                <span dir="ltr" className={styles.auditEmail}>{row.email}</span>
                <span className={styles.auditMeta}>
                  {new Date(row.createdAtISO).toLocaleString('fa-IR')}
                  {row.ip ? ` · IP ${row.ip}` : ''}
                </span>
                {!row.ok && row.reason ? <span className={styles.auditReason}>{row.reason}</span> : null}
              </div>
            ))}
            {audit.length === 0 ? <p className={styles.note}>لاگی ثبت نشده است.</p> : null}
          </div>
        </>
      ) : null}

      <div className="mt-6 flex justify-center">
        <ChangePasswordCard />
      </div>
    </main>
  );
}
