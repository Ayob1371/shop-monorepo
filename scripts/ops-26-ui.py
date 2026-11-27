#!/usr/bin/env python3
# ops-26-ui.py — اتصال UI: تب‌های صندوق + حسابداری ادمین + چک‌باکس صندوقدار ارشد
import io, sys

ROOT = "/workspaces/shop-monorepo"

def read(p):
    with io.open(p, "r", encoding="utf-8") as f:
        return f.read()

def write(p, s):
    with io.open(p, "w", encoding="utf-8") as f:
        f.write(s)

def sub1(s, old, new, tag):
    n = s.count(old)
    if n != 1:
        print("PATCH_FAIL:", tag, "| matches:", n)
        sys.exit(1)
    print("OK:", tag)
    return s.replace(old, new, 1)

# ───────────── PosView: سه‌تب با StaffShell ─────────────
P = ROOT + "/app/_modules/pos/components/PosView.tsx"
s = read(P)

s = sub1(
    s,
    "import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';",
    "import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';\n"
    "import { StaffShell } from './StaffShell';\n"
    "import { AccountingView } from './accounting/AccountingView';\n"
    "import { fetchMySections } from '../data/accApi';",
    "PosView imports",
)

s = sub1(
    s,
    "/**\n * The cashier desk, three zones of the signed contract:",
    """/** زون رمز — همان کارت تغییر رمز، این‌بار در تب خودش تا صفحهٔ صندوق شلوغ نشود */
function PasswordZone() {
  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <ChangePasswordCard />
    </div>
  );
}

/**
 * The cashier desk, three zones of the signed contract:""",
    "PosView PasswordZone",
)

s = sub1(
    s,
    "  const [guestQuery, setGuestQuery] = useState('');",
    """  const [guestQuery, setGuestQuery] = useState('');
  const [tab, setTab] = useState<'orders' | 'accounting' | 'password'>('orders');
  const [mySections, setMySections] = useState<string[] | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchMySections().then((sections) => {
      if (alive) setMySections(sections);
    });
    return () => {
      alive = false;
    };
  }, []);
  const accAllowed = mySections?.includes('accounting') === true;""",
    "PosView tab state",
)

s = sub1(
    s,
    "  return (\n    <main className={styles.page}>",
    "  const desk = (\n    <div className={styles.page}>",
    "PosView desk div",
)

s = sub1(
    s,
    "\n      <div className=\"mt-6 flex justify-center\">\n        <ChangePasswordCard />\n      </div>\n    </main>\n  );\n}",
    "\n      </div>\n  );\n\n  const items: Array<{ key: 'orders' | 'accounting' | 'password'; label: string; hint?: string }> = [\n"
    "    { key: 'orders', label: lang === 'fa' ? 'صندوق' : 'Counter', hint: lang === 'fa' ? 'سفارش‌ها و میزها' : 'Orders & tables' },\n"
    "    ...(accAllowed\n      ? [{ key: 'accounting' as const, label: lang === 'fa' ? 'حسابداری' : 'Accounting', hint: lang === 'fa' ? 'فقط صندوقدار ارشد' : 'Senior cashier only' }]\n      : []),\n"
    "    { key: 'password', label: lang === 'fa' ? 'تغییر رمز' : 'Password', hint: lang === 'fa' ? 'امنیت حساب من' : 'Account security' },\n  ];\n\n"
    "  return (\n"
    "    <StaffShell items={items} activeKey={tab} onChange={(key) => setTab(key as 'orders' | 'accounting' | 'password')}>\n"
    "      {tab === 'orders' ? desk : tab === 'accounting' ? <AccountingView /> : <PasswordZone />}\n"
    "    </StaffShell>\n"
    "  );\n}",
    "PosView shell return",
)

write(P, s)

# ───────────── pos/index.ts: درِ عمومی حسابداری ─────────────
P = ROOT + "/app/_modules/pos/index.ts"
s = read(P)
s = sub1(
    s,
    "} from './data/sessions';",
    "} from './data/sessions';\nexport { AccountingView } from './components/accounting/AccountingView';",
    "pos door exports AccountingView",
)
write(P, s)

# ───────────── staffApi: برچسب و پیش‌فرض حسابداری ─────────────
P = ROOT + "/app/_modules/staff/data/staffApi.ts"
s = read(P)
s = sub1(
    s,
    "export const SECTION_LABELS: Record<string, string> = {\n  kitchen: 'آشپزخانه',\n  pos: 'صندوق',\n  inventory: 'انبار',\n};",
    "export const SECTION_LABELS: Record<string, string> = {\n  kitchen: 'آشپزخانه',\n  pos: 'صندوق',\n  inventory: 'انبار',\n  accounting: 'حسابداری (صندوقدار ارشد)',\n};",
    "staffApi SECTION_LABELS",
)
s = sub1(
    s,
    "export const ROLE_DEFAULT_SECTIONS: Record<string, string[]> = {\n  ADMIN: ['kitchen', 'pos', 'inventory'],\n  SUPER_ADMIN: ['kitchen', 'pos', 'inventory'],\n  MANAGER: ['kitchen', 'pos', 'inventory'],",
    "export const ROLE_DEFAULT_SECTIONS: Record<string, string[]> = {\n  ADMIN: ['kitchen', 'pos', 'inventory', 'accounting'],\n  SUPER_ADMIN: ['kitchen', 'pos', 'inventory', 'accounting'],\n  MANAGER: ['kitchen', 'pos', 'inventory', 'accounting'],",
    "staffApi ROLE_DEFAULT_SECTIONS",
)
s = sub1(
    s,
    "      sections: sections as Array<'kitchen' | 'pos' | 'inventory'>,",
    "      sections: sections as Array<'kitchen' | 'pos' | 'inventory' | 'accounting'>,",
    "staffApi setStaffAccess cast",
)
write(P, s)

# ───────────── StaffView: چک‌باکس حسابداری ─────────────
P = ROOT + "/app/_modules/staff/components/StaffView.tsx"
s = read(P)
s = sub1(
    s,
    "{(['kitchen', 'pos', 'inventory'] as const).map((sec) => (",
    "{(['kitchen', 'pos', 'inventory', 'accounting'] as const).map((sec) => (",
    "StaffView accounting checkbox",
)
write(P, s)

# ───────────── AdminView: زون حسابداری مدیر ─────────────
P = ROOT + "/app/_modules/admin/components/AdminView.tsx"
s = read(P)
s = sub1(
    s,
    "import { usePosOrders } from '@pos';",
    "import { AccountingView, usePosOrders } from '@pos';",
    "AdminView import AccountingView",
)
s = sub1(
    s,
    "      <section className={styles.zone}>\n        <h2 className={styles.heading}>{lang === 'fa' ? 'استخدام و نظارت بر پرسنل' : 'Hiring & staff supervision'}</h2>",
    """      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'حسابداری رستوران' : 'Restaurant accounting'}</h2>
        <p className={styles.note}>
          {lang === 'fa'
            ? 'چرخهٔ پول: فروش و وصولی، دفتر بدهی مشتری‌های ثابت، هزینه‌ها و جریان نقدی صندوق. این بخش فقط برای مدیران و صندوقدارِ ارشد باز است؛ کاسیر عادی هیچ دسترسی‌ای به آن ندارد.'
            : 'The money cycle: sales and collections, the customer debt ledger, expenses and cash-box flow. Only managers and the senior cashier can open this — regular cashiers have no access.'}
        </p>
        <AccountingView />
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'استخدام و نظارت بر پرسنل' : 'Hiring & staff supervision'}</h2>""",
    "AdminView accounting zone",
)
write(P, s)

print("UI_PATCH_DONE")
