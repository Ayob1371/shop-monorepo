# رستوران سنتی شبانکاره — «آرام»

فروشگاه و سامانه عملیاتی یک رستوران سنتی (حیاط، تخت پذیرایی، آلاچیق) — Next.js + tRPC + Prisma، تک‌ریپو و ماژولار.

## استک

- **Frontend:** Next.js 16 (App Router, Turbopack) · React 19 · Tailwind CSS 4 · Framer Motion
- **API:** tRPC 11 (superjson) — `server/router.ts` ریشه، `server/aram/aramRouter.ts` سرویس‌های آرام
- **Data:** Prisma 6 + PostgreSQL · BullMQ/Redis برای صف انبار
- **Monorepo:** pnpm workspaces + turbo (`packages/*`، `modules/*`)

## نقشه ماژول‌ها (مسیرها)

| مسیر | نقش | شرح |
|------|-----|-----|
| `/` | مشتری | منوی عکس‌دار دوزبانه، دو تم (Sea-Breeze / باغ ایرانی)، ریل دسته‌ها، امتیاز ستاره‌ای هر غذا |
| `/?table=bed-N` | مشتری | QR حضوری — سفارش از روی تخت/آلاچیق |
| `/cart` | مشتری | سبد، آدرس پیک، کد تخفیف باشگاه، پرداخت |
| `/orders` | مشتری | ردیاب زنده ۵ مرحله‌ای + تاریخچه + **امتیازدهی به پیک** |
| `/reserve` | مشتری | رزرو تخت پذیرایی/آلاچیق |
| `/club` | مشتری | **باشگاه مشتریان ویژه**: ثبت‌نام، شماره اشتراک `ARAM-1405-*`، امتیاز و سطح، گردونه شانس هفتگی، کوپن‌ها، کد معرف |
| `/support` | مشتری | تیکت پشتیبانی + گفتگو + امتیازدهی به پشتیبانی |
| `/receipt/[orderId]` | مشتری/صندوق | فاکتور — `?auto=1` چاپ خودکار؛ چاپ مرورگر (فارسی) یا **ESC/POS روی WebUSB** |
| `/print/tables` | صندوق | گالری QR میزها برای چاپ و نصب |
| `/login` | کارمندان | ورود نقش‌محور؛ هر تلاش (موفق/ناموفق) با IP و مرورگر در `LoginAudit` ثبت می‌شود |
| `/pos` | صندوق | شیفت، سفارش حضوری، تسویه، چاپ فاکتور |
| `/kitchen` | آشپزخانه | برد آشپزخانه — تیکت‌های زنده، آماده/تحویل |
| `/shifts` | صندوق/مدیریت | شیفت‌های باز و بسته، گردش نقدی |
| `/inventory` | انباردار | موجودی مواد، حد نصاب هشدار، دریافت/مصرف |
| `/staff` | مدیریت | ساخت کارمند و تعیین رمز توسط مدیر، ریست رمز، **لاگ ورودها** |
| `/admin` | مدیریت | سفارش‌ها، تنظیمات، نمای کلی |

## نقش‌ها (ورود)

`SUPER_ADMIN` · `MANAGER` · `CASHIER` · `WAITER` · `KITCHEN` · `SUPPORT` · `INVENTORY_MANAGER` — پس از ورود، هر نقش روی سطح خودش فرود می‌آید (CASHIER→/pos، KITCHEN→/kitchen و…).

راه‌اندازی مدیر محلی (فقط توسعه): اسکریپت `seed-admin.ts` رمز ثابت ندارد؛ مقدار `SEED_ADMIN_PASSWORD` با حداقل ۱۶ نویسه و ترجیحاً تصادفی/منحصربه‌فرد لازم است. این اسکریپت در `NODE_ENV=production` عمداً اجرا نمی‌شود. از این روش برای ساخت حساب production استفاده نکنید.

## اجرا

```bash
pnpm install
cp .env.example .env          # DATABASE_URL و JWT_SECRET
pnpm exec prisma db push --schema=packages/database/prisma/schema.prisma
SEED_ADMIN_PASSWORD='use-a-unique-local-secret-of-16+-chars' pnpm seed-admin  # فقط محیط توسعه
pnpm dev                      # وب روی 0.0.0.0:3000 + worker انبار
```

## چاپ فاکتور (خودکار)

1. **چاپ مرورگر:** `/receipt/[id]?auto=1` — دیالوگ چاپ بلافاصله باز می‌شود (فارسی کامل؛ کروم/Edge).
2. **پرینتر حرارتی ESC/POS:** دکمه «چاپ مستقیم» — WebUSB کروم، بایت‌های ESC/POS ساخته و تکه‌تکه به دستگاه ارسال می‌شود (80mm، برش جزئی).

## موبایل / Codespace

`scripts/mobile/` — بوت‌استرپ تک‌خطی ترموکس (`aram-mobile.sh`)، اسکریپت فول‌استک Codespace (PG + Redis + Prisma + tmux؛ `aram-start.sh`)، aliasهای استاندارد `shop-*` (`aliases.sh`).

## تم‌ها

دو تم کامل روی `<html data-theme>`: **Sea-Breeze** (پیش‌فرض ساحلی مدرن) و **باغ ایرانی** (خاکی-آجری/فیروزه‌ای) — جابه‌جایی با `ThemeToggle` در همه سطوح مشتری.
