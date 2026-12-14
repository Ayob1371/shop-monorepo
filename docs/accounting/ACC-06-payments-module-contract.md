# ACC-06 — قرارداد ماژول پرداخت و خزانه‌داری

- پروژه: Ayob1371/shop-monorepo
- تاریخ: 2026-12-14
- نسخه: 0.2
- وضعیت: قرارداد پیاده‌سازی فعلی و مرزهای قابلیت؛ درگاه واقعی و گردش بازپرداخت نهایی هنوز فعال نیست.
- وابستگی: ACC-03 معماری، ACC-04 طرح دیتابیس و ACC-05 تصمیمات MVP.
- شاخه پیاده‌سازی: docs/accounting-phase-1-audit

## 1. هدف و مرز مسئولیت

ماژول مستقل \`modules/payments\` چرخه تراکنش دریافت وجه را از چرخه سفارش و دفتر کل جدا می‌کند.

### مالکیت‌ها
- **Payments:** ایجاد Payment، PaymentAttempt، تخصیص به سفارش، ثبت درخواست refund و دریافت وضعیت پرداخت.
- **Finance/Treasury:** نگهداری FinancialAccount و TreasuryMovement، دفتر صندوق/بانک و در مرحله بعد سند حسابداری و تطبیق.
- **Orders:** مالک سفارش و وضعیت fulfillment؛ paymentStatus فقط وضعیت تجمیعی سفارش است.
- **Provider Adapter:** درگاه بانکی، callback، امضای پاسخ و تسویه در فاز بعد.

Payments مجاز نیست مستقیماً JournalVoucher یا LedgerEntry بسازد.

## 2. مدل داده پیاده‌سازی‌شده

| مدل | مسئولیت | وضعیت |
|---|---|---|
| FinancialAccount | صندوق، بانک، درگاه واسط و کیف پول | schema موجود |
| Payment | تراکنش دریافت وجه، وضعیت و idempotency | schema + service |
| PaymentAttempt | تلاش‌های پرداخت provider | schema + ایجاد attempt برای gateway intent |
| PaymentAllocation | تخصیص پرداخت به Order | schema + service |
| Refund | درخواست بازپرداخت | schema + ایجاد درخواست |
| Settlement | سربرگ تسویه provider | schema |
| SettlementLine | ردیف‌های تطبیق تسویه و پرداخت/بازپرداخت | schema |
| TreasuryMovement | گردش خزانه‌داری | schema + ثبت دریافت در capture دستی |

مبالغ Payment، Refund، Settlement و TreasuryMovement با \`NUMERIC(24,4)\` ذخیره می‌شوند. API مبلغ را به‌صورت string با حداکثر چهار رقم اعشار می‌پذیرد و در سرویس از Prisma Decimal استفاده می‌شود.

## 3. قرارداد API فعلی

Router در \`server/router.ts\` با namespace \`payments\` ثبت شده است.

### 3.1 createIntent

ورودی:
- \`method\`: CASH، POS_CARD، GATEWAY یا BANK_TRANSFER در مسیر UI فعلی
- \`amount\`: رشته مثبت ده‌دهی با حداکثر چهار رقم اعشار
- \`currencyCode\`: کد سه‌حرفی ارز
- \`financialAccountId\`: حساب مالی فعال متعلق به Shop جاری
- \`orderId\`: اختیاری؛ در صورت وجود، تخصیص به همان سفارش
- \`provider\`: برای روش GATEWAY الزامی
- \`idempotencyKey\`: کلید یکتا برای درخواست
- \`description\`: شرح اختیاری

رفتار:
1. shopId فقط از context کاربر احراز‌شده گرفته می‌شود.
2. حساب مالی با shopId، وضعیت فعال و ارز یکسان کنترل می‌شود.
3. اگر orderId ارائه شده باشد، سفارش باید متعلق به همان Shop و قابل پرداخت باشد.
4. ارز سفارش باید صریحاً ثبت شده و با currencyCode پرداخت برابر باشد؛ سفارش legacy با ارز نامشخص قابل تخصیص نیست.
5. برای سفارش IRR، هم Payment و هم Order باید amountUnit صریح و یکسان RIAL/TOMAN داشته باشند؛ currencyCode به‌تنهایی کافی نیست.
6. مجموع تخصیص‌های Paymentهای PENDING و CAPTURED به سفارش به‌علاوه مبلغ جدید نباید از total سفارش بیشتر شود.
7. Payment با وضعیت PENDING و واحد ورودی ثبت‌شده (در صورت معلوم بودن) ایجاد می‌شود.
8. PaymentAllocation به‌صورت تراکنشی ایجاد و همان واحد را نگهداری می‌کند.
9. برای GATEWAY یک PaymentAttempt با وضعیت STARTED ساخته می‌شود.
10. تکرار idempotencyKey با همان requestHash همان Payment را برمی‌گرداند؛ همان کلید با ورودی متفاوت conflict می‌دهد.

### 3.2 captureManual

این عملیات فقط برای CASH، POS_CARD و BANK_TRANSFER مجاز است. روش GATEWAY نباید از این endpoint به‌صورت دستی capture شود.

رفتار:
1. Payment با ترکیب id و shopId واکشی می‌شود.
2. Payment باید PENDING باشد؛ CAPTURED تکراری به‌صورت idempotent همان نتیجه را برمی‌گرداند.
3. FinancialAccount باید متعلق به Shop، فعال و هم‌ارز Payment باشد.
4. Payment در همان transaction به CAPTURED تغییر می‌کند.
5. TreasuryMovement از نوع RECEIVE با مقصد حساب مالی ساخته می‌شود.
6. کلید movement به‌صورت deterministic از Payment ساخته می‌شود تا حرکت تکراری تولید نشود.
7. برای سفارش‌های تخصیص‌یافته، paymentStatus از جمع allocationهای CAPTURED محاسبه و به PAID یا PARTIALLY_PAID تغییر می‌کند.

Payment capture و TreasuryMovement در یک transaction انجام می‌شوند؛ در صورت rollback، هر دو rollback می‌شوند.

### 3.3 requestRefund

این endpoint فقط درخواست refund را ثبت می‌کند:
- Payment باید CAPTURED یا PARTIALLY_REFUNDED باشد.
- reason و idempotencyKey الزامی‌اند.
- مبلغ refund مثبت و حداکثر چهار رقم اعشار است.
- مجموع refundهای REQUESTED، PENDING و COMPLETED از مبلغ Payment بیشتر نمی‌شود.
- رکورد Refund با وضعیت REQUESTED ساخته می‌شود.
- پول به provider یا بانک برگردانده نمی‌شود و PaymentStatus سفارش تا تکمیل واقعی refund تغییر نمی‌کند.

### 3.4 getById

Payment فقط با شرط \`{ id, shopId }\` خوانده می‌شود و allocations، attempts، refunds و settlement lines را برمی‌گرداند.

## 4. مجوزها

Permissionهای جدید:
- \`PAYMENTS_READ\`
- \`PAYMENTS_CREATE\`
- \`PAYMENTS_REFUND\`

Mapping:
- \`payments:read\` → PAYMENTS_READ
- \`payments:create\` → PAYMENTS_CREATE
- \`payments:refund\` → PAYMENTS_REFUND

سیاست فعلی نقش‌ها:
- CASHIER: خواندن و ایجاد/ثبت پرداخت
- MANAGER: خواندن، ایجاد/ثبت و درخواست refund
- ADMIN / SUPER_ADMIN: مطابق ALL_PERMISSIONS
- سایر نقش‌ها دسترسی پرداخت ندارند مگر در تغییر آتی RBAC مجوز جدید دریافت کنند.

این مجوزها در scopedProcedure اعمال می‌شوند؛ UI نباید تنها لایه کنترل امنیت باشد.

## 5. قیود tenant در دیتابیس

- Payment دارای shopId اجباری و یکتایی \`(shopId,id)\` است.
- PaymentAttempt، PaymentAllocation و Refund با FK مرکب \`(shopId,paymentId)\` به Payment متصل می‌شوند.
- PaymentAllocation علاوه بر FK مستقیم Order، با FK مرکب \`(shopId,orderId)\` به Order همان فروشگاه محدود شده است.
- FinancialAccount، Payment، Settlement و TreasuryMovement به Shop متصل‌اند.
- FinancialAccount و حساب‌های متصل، از طریق قید مرکب به Shop مربوط محدود می‌شوند.
- SettlementLine با FK مرکب به Settlement، Payment یا Refund همان Shop محدود می‌شود.
- TreasuryMovement از طریق FK مرکب مبدأ و مقصد را به FinancialAccount همان Shop محدود می‌کند.
- یکتایی idempotency در محدوده Shop اعمال می‌شود.
- CHECKهای SQL مبلغ مثبت، currencyCode، شکل گردش خزانه‌داری، و دقیقاً یک منبع برای SettlementLine را کنترل می‌کنند.

## 6. وضعیت واقعی تطبیق صندوق و ارتباط با Shift

**بستن شیفت در مسیر قدیمی فعلاً عمداً غیرفعال است.** `ShiftService.closeShift` پس از کنترل tenant، مالکیت صندوق‌دار و تطابق واحد شیفت، با خطای `SHIFT_RECONCILIATION_NOT_READY` متوقف می‌شود و هیچ aggregate یا update انجام نمی‌دهد.

علت: در همه مسیرهای ایجاد PaymentAllocation و Refund هنوز قرارداد واحد مبلغِ اجباری و قابل اثبات وجود ندارد. در schema فعلی:
- `Order.amountUnit` و `Shift.amountUnit` صریح و nullable هستند؛ NULL به معنی legacy مبهم است.
- `Payment.amount`، `PaymentAllocation.allocatedAmount` و `Refund.amount` فقط Decimal هستند و واحد ریال/تومان را ثبت نمی‌کنند.
- `currencyCode = IRR` به تنهایی مشخص نمی‌کند عدد ورودی ریال بوده یا تومان.
- سرویس پرداخت مبلغ Decimal را در همان واحد اعلام‌شده ذخیره می‌کند و هنوز تبدیل به canonical Rial انجام نمی‌دهد؛ بنابراین نباید اعداد Payment یا Allocation را در محاسبه صندوق با مبالغ canonical Rial شیفت جمع کرد.

فرمول مفهومی آینده، پس از استانداردسازی و افزودن پوشش تمام گردش‌های نقدی، خواهد بود:
[
ExpectedCash = OpeningFloat_{IRR} + CapturedCashAllocations_{IRR} - CompletedCashRefunds_{IRR} + OtherPostedCashMovements_{IRR}
]

این فرمول هنوز در مسیر عملیاتی close اجرا نمی‌شود. TreasuryMovementهای خارج از سفارش نیز هنوز به Shift متصل نیستند و باید قبل از فعال‌سازی reconciliation پوشش داده شوند.

## 6.1. قرارداد واحد مبلغ — شکاف‌های باز

قبل از فعال‌سازی پرداخت و تطبیق کامل:
1. قرارداد canonical Rial برای Payment، PaymentAllocation، Refund، Settlement و TreasuryMovement باید پیاده‌سازی شود؛ metadata واحد ورودی در Payment، Allocation، Refund و TreasuryMovement اضافه شده اما تبدیل canonical هنوز انجام نشده است.
2. مرز API باید واحد ورودی را صریح بگیرد و تبدیل را فقط یک بار در backend انجام دهد؛ کلاینت مجاز به تعیین مقدار canonical نهایی نیست.
3. سفارش فقط وقتی قابل تخصیص است که amountUnit آن معلوم باشد و مبلغ سفارش به canonical Rial قابل تبدیل باشد. صرف وجود currencyCode کافی نیست.
4. refund باید واحد و مبلغ canonical پرداخت اصلی را به ارث ببرد؛ جمع refundهای legacy بدون واحد نباید برای سقف بازپرداخت قابل اعتماد تلقی شود.
5. مهاجرت داده‌های قبلی نباید حدس بزند اعداد ریال‌اند یا تومان. رکوردهای نامعلوم باید legacy باقی بمانند و در گزارش/تطبیق کنار گذاشته شوند تا ممیزی مستند شوند.
6. تمام writerها و importها باید در یک ممیزی جست‌وجو شوند؛ اضافه‌کردن فیلد به schema بدون اصلاح همه writerها قرارداد را enforce نمی‌کند.

## 6.2. وضعیت رابط کاربری شیفت

`app/_modules/shifts/data/shifts.ts` هنوز یک store حافظه‌ای با داده demo است. `ShiftsView` در mount داده نمونه را seed می‌کند و open/close/preview را محلی انجام می‌دهد؛ به API شیفت متصل نیست. بنابراین:
- اعداد و تاریخچه فعلی، داده عملیاتی سرور نیستند.
- preview محلی، تطبیق مالی معتبر محسوب نمی‌شود.
- UI نباید تا آماده‌شدن API خواندن شیفت، summary معتبر و endpoint بستن شیفت دوباره به‌عنوان گردش واقعی فعال شود.
- مسیر درست، حذف seed و store نمایشی پس از آماده‌شدن API سرور و سپس اتصال UI با وضعیت loading/error/empty واقعی است.

## 7. مرزهای عمداً غیرفعال

موارد زیر هنوز پیاده‌سازی/فعال نشده‌اند و نباید در UI یا قرارداد محصول به‌عنوان قابلیت آماده معرفی شوند:

1. callback واقعی درگاه، اعتبارسنجی امضا، verify server-to-server و capture خودکار.
2. تکمیل Refund از طریق provider یا ثبت دستی تأییدشده، ایجاد TreasuryMovement خروجی و تغییر وضعیت Payment به PARTIALLY_REFUNDED/REFUNDED.
3. انتقال وجه، ثبت پرداخت خروجی به Supplier، کیف پول و ON_ACCOUNT.
4. import فایل تسویه provider، تطبیق SettlementLine و ثبت کارمزد/مبلغ خالص.
5. اتصال TreasuryMovement به PostingRule و ایجاد JournalVoucher خودکار.
6. پشتیبانی چندارزی عملیاتی و تسعیر.
7. گزارش مغایرت بانک/درگاه و reconcile اتوماتیک.
8. ایجاد/مدیریت FinancialAccount از API/پنل؛ مدل دیتابیس موجود است اما router مدیریت حساب هنوز در scope این commit نیست.

برای جلوگیری از جعل وضعیت:
- client نمی‌تواند Payment را مستقیماً CAPTURED اعلام کند؛ فقط endpoint دستی روش‌های مجاز یا adapter مورد اعتماد آینده مجاز است.
- Refund از REQUESTED بدون تأیید واقعی provider به COMPLETED تبدیل نمی‌شود.
- هیچ callback عمومی و بدون امضای معتبر نباید state مالی را تغییر دهد.

## 8. مدیریت حساب‌های مالی

Router مستقل financialAccounts در server/router.ts ثبت شده است:
- list: فهرست حساب‌های Shop جاری؛ پیش‌فرض فقط فعال‌ها.
- create: ایجاد حساب صندوق، بانک، حساب واسط درگاه، کیف پول یا سایر؛ کد در محدوده Shop یکتا و currencyCode سه‌حرفی است.
- deactivate: غیرفعال‌سازی بدون حذف تاریخچه؛ حساب دارای پرداخت PENDING غیرفعال نمی‌شود.
- حساب دفتر کل متصل باید متعلق به همان Shop، فعال، قابل ثبت و از نوع ASSET باشد.
- در هر Shop برای هر ترکیب نوع حساب و ارز، حداکثر یک حساب پیش‌فرض فعال با unique partial index تضمین می‌شود.
- مجوزهای مستقل FINANCIAL_ACCOUNTS_READ و FINANCIAL_ACCOUNTS_MANAGE به MANAGER داده شده‌اند؛ CASHIER فقط عملیات پرداخت را انجام می‌دهد.

## 9. تست و اعتبارسنجی

در Unit Tests:
- tenant scope در lookup پرداخت بررسی می‌شود.
- تخصیص به سفارش IRR بدون واحد مشخص صریح رد می‌شود.
- GATEWAY از capture دستی رد می‌شود.
- تکرار idempotencyKey با request متفاوت conflict می‌دهد.
- مسیر legacy بستن شیفت به‌صورت fail-closed تست شده است؛ این تست تأییدکنندهٔ محاسبهٔ cash drawer نیست.

CI برای commit کد \`6d31bfcf\` موفق شد:
- pnpm install --frozen-lockfile
- Prisma generate
- migrate deploy روی PostgreSQL 16 تمیز
- TypeScript typecheck
- Unit tests

این نتیجه تست end-to-end درگاه، محیط بانکی، داده production یا تست کارایی نیست.

## 10. گام‌های بعدی

1. تعیین و enforce کردن قرارداد canonical Rial برای Payment، PaymentAllocation، Refund، Settlement و TreasuryMovement؛ backfill legacy فقط پس از ممیزی شواهد.
2. اضافه‌کردن provider adapter با callback signed و verify server-to-server.
3. تکمیل refund lifecycle و TreasuryMovement خروجی.
4. اتصال Settlement و SettlementLine به import/reconciliation واقعی.
5. افزودن shiftId به TreasuryMovement و پوشش هزینه‌ها/برداشت‌های نقدی خارج از فروش؛ سپس فعال‌سازی reconciliation پس از اثبات واحد تمام ورودی‌ها.
6. افزودن Outbox/Posting Worker برای تبدیل Payment و TreasuryMovement به اسناد حسابداری.
7. تست integration با PostgreSQL و provider sandbox.
8. افزودن build/lint و تست‌های tenant/performance پیش از خروج از Draft.

---

**وضعیت:** Order فیلد nullable به نام currencyCode دارد و PaymentsService تخصیص به سفارش فاقد ارز یا دارای ارز متفاوت را رد می‌کند. سفارش‌های فعلی و legacy عمداً NULL باقی می‌مانند؛ واحد ریال/تومان و تعیین currencyCode برای سفارش‌های جدید هنوز نیازمند سیاست و ممیزی است. دریافت واقعی درگاه، refund واقعی و ثبت حسابداری خودکار هنوز خارج از دامنه پیاده‌سازی فعلی‌اند.
