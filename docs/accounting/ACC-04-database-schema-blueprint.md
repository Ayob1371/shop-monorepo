# ACC-04 — طرح دیتابیس حسابداری، خزانه‌داری و اتصال به عملیات

- پروژه: Ayob1371/shop-monorepo
- تاریخ: 2026-12-14
- نسخه: 0.1
- وضعیت: طرح دیتابیس برای بازبینی؛ هنوز schema.prisma یا migration اجرایی تغییر نکرده است.
- مبنا: schema.prisma و migrationهای موجود در main، به‌همراه ACC-01، ACC-02 و ACC-03.
- اصل ایمنی: این سند طراحی مفهومی/فیزیکی پیشنهادی است. هیچ جدول، ستون، index یا داده‌ای در دیتابیس ایجاد یا تغییر داده نشده است.

---

## 1. هدف و محدوده

این سند ساختار پیشنهادی دیتابیس را برای ایجاد یک سیستم حسابداری دوبل حرفه‌ای در کنار هسته فروشگاهی تعریف می‌کند. هدف این نیست که همه قابلیت‌ها در یک migration بزرگ اضافه شوند؛ ساختار باید به‌صورت مرحله‌ای و سازگار با داده فعلی توسعه پیدا کند.

محدوده:
- حساب‌ها و کدینگ
- سال و دوره مالی
- اسناد حسابداری و ردیف‌های دفتر کل
- شماره‌گذاری اتمیک و idempotency
- طرف حساب‌های مالی
- پرداخت، تخصیص، بازپرداخت و تسویه درگاه
- حساب‌های صندوق/بانک و گردش خزانه‌داری
- Outbox و پردازش ثبت خودکار
- نگاشت قواعد حسابداری
- audit trail مالی
- پشتیبانی tenant، شعبه، گزارش و migration

خارج از محدوده این سند:
- نوشتن migration واقعی
- تعیین نهایی نرخ‌های مالیات یا تفسیر قوانین بازار ایران
- پیاده‌سازی درگاه پرداخت مشخص
- مهاجرت داده زنده یا تغییر ساختار production
- طراحی کامل UI

## 2. وضعیت فعلی دیتابیس و ملاحظات سازگاری

در schema فعلی، این مدل‌ها وجود دارند:
- ChartOfAccount
- JournalVoucher
- LedgerEntry
- Shop و User
- Order و OrderItem
- Shift
- Supplier و PurchaseInvoice و PurchaseInvoiceItem
- Customer
- Warehouse و Ingredient و Stock و StockMovementLog
- DomainEvent و AuditLog

محدودیت‌های مستقیم که در طراحی باید لحاظ شوند:

1. ChartOfAccount.shopId و JournalVoucher.shopId nullable هستند.
2. JournalVoucher.voucherNo به‌صورت global unique تعریف شده، نه tenant/period scoped.
3. LedgerEntry.shopId ندارد و مالکیت آن فقط از رابطه سند و حساب قابل استنباط است.
4. VoucherStatus فعلی DRAFT، POSTED و REVERSED است؛ lifecycle تأیید چندمرحله‌ای وجود ندارد.
5. برای JournalVoucher، دوره مالی، شماره ترتیبی، source event، idempotency و فیلدهای createdBy/postedBy دیده نشده‌اند.
6. ردیف‌های سند با onDelete: Cascade به سند متصل‌اند؛ این رفتار برای سند قطعی باید محدود شود.
7. Decimalهای فعلی در بیشتر مدل‌ها precision/scale صریح ندارند و migration اولیه از DECIMAL(65,30) استفاده می‌کند.
8. Payment، Refund، FinancialAccount و TreasuryMovement مستقل در schema فعلی مشاهده نشدند.
9. PurchaseInvoice.shopId مستقیم ندارد و PurchaseInvoiceItem نیز در schema خوانده‌شده shopId ندارد، در حالی که سرویس خرید هنگام ساخت آیتم shopId را در payload قرار می‌دهد. پیش از هر تغییر باید ناسازگاری schema/service جداگانه با Prisma Client تولیدشده و تست integration تعیین تکلیف شود.
10. DomainEvent فعلی فقط eventName، payload و timestamp دارد و OrderService آن را در جریان finalize سفارش می‌سازد.
11. مدل Branch در schema فعلی وجود ندارد؛ اگر چندشعبه‌ای بودن در نسخه اول لازم است، باید قبل از تثبیت ابعاد دفتر کل اضافه شود.
12. Customer و Supplier دو مدل جدا هستند؛ مدل مشترک Party فعلاً وجود ندارد.

این طرح باید تا حد امکان مدل‌های فعلی را ارتقا دهد، نه اینکه جداول عملیاتی جدید و موازی برای سفارش/خرید/موجودی بسازد.

## 3. تصمیمات فنی پایه برای schema

### 3.1 نوع شناسه و tenant

- برای سازگاری با الگوی فعلی، شناسه‌ها در نسخه اول String با UUID باقی بمانند.
- همه موجودیت‌های مالی جدید باید shopId غیر nullable داشته باشند.
- shopId از context سرور بیاید؛ مقدار ارسالی کلاینت منبع معتبر tenant نیست.
- برای اسناد/ردیف‌ها و روابط مالی حساس، نگهداری shopId روی ردیف و استفاده از composite FK یا constraint معادل پیشنهاد می‌شود تا سند tenant A به حساب tenant B وصل نشود.
- اطلاعات مالی global فقط برای قالب اولیه کدینگ/ارز مجاز است؛ حساب قابل ثبت باید نمونه tenant-specific داشته باشد.

### 3.2 دقت اعداد

پیشنهاد اولیه برای بازبینی با دامنه مبالغ و حجم واقعی داده:

| مفهوم | نوع پیشنهادی PostgreSQL | توضیح |
|---|---|---|
| مبلغ پولی و مانده | NUMERIC(24,4) | مبلغ سند، پرداخت، مانده پایه |
| قیمت واحد و هزینه واحد | NUMERIC(24,8) | جلوگیری از خطای جمع واحد/مقدار |
| مقدار کالا/موجودی | NUMERIC(24,6) | وزن، طول، حجم و مقدار کسری |
| نرخ ارز | NUMERIC(24,12) | نرخ تبدیل با دقت بالاتر |
| نرخ مالیات/درصد | NUMERIC(9,6) | نرخ اعشاری؛ نه محاسبه با float |

این precisionها پیشنهاد اولیه‌اند و باید با سقف مبلغ، ارزها و الزامات گزارش واقعی validate شوند. در Prisma با @db.Decimal(precision, scale) صریح می‌شوند. تا زمان این تصمیم، نباید DECIMAL(65,30) بدون سیاست واحد در تمام جداول جدید تکرار شود.

### 3.3 قرارداد ارز و پول

- یک Currency مرجع برای کد ارز، تعداد رقم اعشار قانونی/نمایشی و نام داشته باشد؛ مقدارهای تراکنش با currencyCode ذخیره شوند.
- ShopAccountingSettings یک baseCurrencyCode اجباری داشته باشد.
- واحد مبنای ذخیره در بازار ایران (ریال یا تومان) باید قبل از migration داده قدیمی نهایی شود. تبدیل نمایشی نباید در محاسبات یا چند لایه پراکنده شود.
- currencyCode اسناد قطعی پس از ایجاد مانده و گردش نباید بی‌ردپا عوض شود.
- مبلغ transaction و baseAmount در تراکنش چندارزی جدا باشند؛ نرخ و زمان نرخ تبدیل نیز ثبت شود.
- rounding mode و scale برای هر currency به‌صورت یک قرارداد مشترک اجرا و تست شود.

### 3.4 تاریخ و زمان

- voucherDate، startsOn و endsOn ماهیت date دارند و بهتر است در PostgreSQL با DATE ذخیره شوند.
- occurredAt، postedAt، createdAt و رویدادهای زمانی با timestamp دارای سیاست timezone مشخص ذخیره شوند.
- تقویم شمسی در تنظیمات/رابط کاربری است؛ مبنای ترتیب و مقایسه در DB تاریخ استاندارد است.
- تاریخ سند، زمان وقوع عملیات و زمان ثبت سیستمی سه مفهوم متفاوت‌اند.

## 4. فهرست مدل‌های پیشنهادی

| مدل | وضعیت | هدف |
|---|---|---|
| ShopAccountingSettings | جدید | تنظیمات مالی هر tenant |
| Branch | جدید، مشروط به چندشعبه‌ای | شعبه متعلق به فروشگاه |
| FiscalYear | جدید | سال مالی |
| FiscalPeriod | جدید | دوره قابل ثبت/قفل |
| VoucherSequence | جدید | شماره‌گذاری ترتیبی اتمیک |
| ChartOfAccount | توسعه مدل موجود | کدینگ حساب tenant |
| JournalVoucher | توسعه مدل موجود | lifecycle و هویت سند |
| LedgerEntry | توسعه مدل موجود | ردیف دفتر با ابعاد و کنترل tenant |
| Party | جدید | طرف حساب مالی استاندارد |
| FinancialAccount | جدید | حساب صندوق/بانک/واسط درگاه |
| Payment | جدید | تراکنش دریافت/پرداخت |
| PaymentAttempt | جدید | تلاش‌های پرداخت درگاه |
| PaymentAllocation | جدید | تخصیص پرداخت به سند عملیاتی |
| Refund | جدید | بازپرداخت |
| Settlement | جدید | تسویه ارائه‌دهنده پرداخت |
| SettlementLine | جدید | تخصیص اقلام تسویه |
| TreasuryMovement | جدید | گردش واقعی صندوق/بانک |
| OutboxEvent | جدید | رویداد پایدار برای مصرف‌کنندگان |
| OutboxDelivery | جدید | وضعیت پردازش هر مصرف‌کننده |
| PostingRule | جدید | قاعده نسخه‌دار تولید سند |
| PostingRuleLine | جدید | خطوط بدهکار/بستانکار قاعده |
| AccountingPosting | جدید | ثبت idempotent نتیجه مصرف رویداد |
| IdempotencyRecord | جدید | جلوگیری از تکرار درخواست API |
| FinanceAuditLog | جدید | تاریخچه append-only عملیات مالی |

## 5. مدل تنظیمات و ساختار tenant

### 5.1 ShopAccountingSettings

فیلدهای پیشنهادی:
- id
- shopId با unique و NOT NULL
- baseCurrencyCode
- timezone
- calendarType برای تنظیم نمایش
- roundingMode
- fiscalYearStartMonth یا سیاست آغاز سال مالی
- defaultAccountTemplateId در صورت استفاده از قالب
- createdAt و updatedAt

قواعد:
- برای هر shop فقط یک تنظیم فعال وجود داشته باشد.
- تغییر base currency پس از ثبت سند POSTED نیازمند فرایند تبدیل/مهاجرت مستقل است.
- تنظیمات مالیاتی یا نرخ جاری مالیات در این مدل به‌صورت یک فیلد ثابت ذخیره نشود؛ سیاست مالیات باید موجودیت نسخه‌دار و دارای تاریخ اثر مستقل داشته باشد.

### 5.2 Branch

در صورت پذیرش پشتیبانی چندشعبه‌ای:
- id، shopId، code، name، isActive، createdAt، updatedAt
- unique(shopId, code)
- unique(shopId, id) برای composite reference
- سند و ردیف دفتر می‌توانند branchId اختیاری داشته باشند.
- Branch واحد tenant مستقل نیست؛ همیشه زیرمجموعه Shop باقی می‌ماند.

اگر نسخه اول تنها یک شعبه دارد، مدل Branch را می‌توان از UI مخفی کرد اما حذف مفهومی آن از طراحی ابعاد بعدی دشوارتر خواهد بود. تصمیم نهایی باید در ADR ثبت شود.

## 6. دوره مالی و شماره‌گذاری

### 6.1 FiscalYear

فیلدهای پیشنهادی:
- id، shopId
- code یا yearLabel
- startsOn، endsOn
- status: OPEN / CLOSING / CLOSED
- openedAt، closedAt، closedBy
- createdAt، updatedAt

قیدها:
- unique(shopId, code)
- unique(shopId, id)
- startsOn <= endsOn
- دوره‌های یک shop نباید هم‌پوشانی داشته باشند.

### 6.2 FiscalPeriod

فیلدهای پیشنهادی:
- id، shopId، fiscalYearId
- periodNo، name
- startsOn، endsOn
- status: OPEN / CLOSING / CLOSED
- closedAt، closedBy، reopenedAt، reopenedBy، reopenReason

قیدها:
- unique(shopId, fiscalYearId, periodNo)
- unique(shopId, id)
- fiscalYearId باید به سال مالی همان shop اشاره کند.
- period باید داخل بازه FiscalYear باشد.
- هم‌پوشانی دوره‌ها در یک shop ممنوع باشد.
- سند POSTED فقط به یک دوره OPEN متصل شود.
- عملیات close/reopen باید مجوز، تراکنش و audit داشته باشد.

### 6.3 VoucherSequence

فیلدها:
- id، shopId، fiscalPeriodId
- seriesCode
- lastNumber
- updatedAt

قید:
- unique(shopId, fiscalPeriodId, seriesCode)

شماره بعدی با UPDATE اتمیک یا lock رکورد sequence و RETURNING تولید شود؛ الگوی MAX(voucherNo)+1 و timestamp/random برای شماره رسمی ممنوع است. اگر چند نوع سند شماره‌گذاری مستقل دارند، seriesCode آن‌ها را جدا می‌کند.

## 7. کدینگ و اسناد حسابداری

### 7.1 ChartOfAccount — توسعه مدل موجود

فیلدهای فعلی حفظ شوند:
- id، code، shopId، name، type، isActive، parentId، createdAt، updatedAt

فیلدهای پیشنهادی جدید:
- normalBalance: DEBIT / CREDIT
- allowPosting: Boolean
- level یا path در صورت نیاز کارایی/نمایش درختی
- description اختیاری
- archivedAt اختیاری

قواعد و قیود:
- shopId برای داده tenant-specific جدید NOT NULL شود، پس از backfill.
- unique(shopId, code)
- unique(shopId, id)
- parentId باید به حساب همان shop اشاره کند؛ parent account باید از خودش متفاوت و چرخه سلسله‌مراتبی غیرمجاز باشد.
- حساب گروهی allowPosting=false باشد.
- حساب غیرفعال برای سند جدید قابل انتخاب نباشد.
- حذف حساب دارای گردش ممنوع؛ فقط archive/deactivate.
- ChartOfAccount نوع گروه/کل/معین/تفصیلی را می‌تواند از level و parent مشتق کند؛ منطق سطح نباید در چند بخش برنامه متفاوت باشد.

### 7.2 JournalVoucher — توسعه مدل موجود

فیلدهای فعلی حفظ شوند:
- id، voucherNo، shopId، date، description، status، reference، createdAt، updatedAt

فیلدهای پیشنهادی:
- fiscalYearId، fiscalPeriodId
- seriesCode و sequenceNumber
- voucherType
- sourceType و sourceId
- sourceEventId اختیاری برای ارجاع به event
- idempotencyKey اختیاری
- createdBy، submittedAt، approvedBy، approvedAt، postedBy، postedAt
- reversedByVoucherId یا رابطه معکوس؛ مدل رابطه باید دقیقاً یک جهت canonical داشته باشد.
- reversalReason
- currencyCode و exchangeRate فقط در صورت نیاز سطح سند؛ در غیر این صورت در هر ردیف نگهداری شود.

وضعیت پیشنهادی:
- DRAFT
- PENDING_APPROVAL
- APPROVED
- POSTED
- REVERSED

قواعد:
- draft قابل ویرایش است؛ pending و approved فقط طبق workflow مجاز تغییر کنند.
- سند POSTED از نظر ردیف‌ها، تاریخ، مبلغ و حساب immutable است.
- اصلاح/ابطال با سند reversal/adjustment جدید و ارجاع به سند اصلی انجام شود.
- سند معکوس نیز یک سند مستقل، متوازن و POSTED است.
- سند اصلی بعد از reversal ممکن است با وضعیت REVERSED علامت بخورد؛ ردیف‌های تاریخی آن نباید تغییر کنند.
- unique شماره سند باید پس از backfill در محدوده shop + period + series enforce شود.
- اگر voucherNo فعلی در UI/API استفاده شده، تا پایان مهاجرت نام و خروجی آن حفظ شود.

### 7.3 LedgerEntry — توسعه مدل موجود

فیلدهای فعلی حفظ شوند:
- id، voucherId، accountId، debit، credit، createdAt

فیلدهای پیشنهادی:
- shopId برای tenant consistency و composite constraint
- description
- partyId اختیاری
- branchId اختیاری
- currencyCode
- transactionDebit و transactionCredit برای تراکنش چندارزی، در صورت فعال بودن
- exchangeRate و baseDebit/baseCredit فقط در صورت چندارزی
- sourceLineId یا reference metadata اختیاری

قواعد:
- debit و credit منفی نباشند.
- یک ردیف دقیقاً یکی از دو سمت مثبت را داشته باشد.
- هر ردیف دقیقاً به یک سند و یک حساب از همان shop متصل باشد.
- اگر currency سند فقط یک ارز است، currencyCode ردیف می‌تواند از سند ارث ببرد؛ برای چندارزی، currency و مبلغ معامله در ردیف الزامی شود.
- index(voucherId)، index(accountId)، index(shopId, accountId)، index(shopId, partyId, createdAt) در صورت نیاز query.
- برای سند POSTED، insert/update/delete ردیف‌ها ممنوع باشد؛ بهتر است با service transaction و database trigger دفاع شود.

**یادآوری مهم:** توازن کل سند به‌طور معمول با CHECK ساده روی یک ردیف enforce نمی‌شود؛ کنترل مجموع خطوط باید در سرویس قطعی‌سازی، داخل تراکنش و با قفل/نسخه کنترل‌شده اجرا شود. constraintهای هر ردیف فقط XOR/غیرمنفی را enforce می‌کنند.

## 8. طرف حساب‌ها و ابعاد تحلیلی

### 8.1 Party

پیشنهاد این است که یک موجودیت مالی مستقل برای طرف حساب‌ها ایجاد شود، اما Customer و Supplier فعلی به‌صورت ناگهانی حذف یا یکی نشوند.

فیلدها:
- id، shopId
- partyType: CUSTOMER / SUPPLIER / EMPLOYEE / OTHER / MIXED
- displayName
- nationalId یا registrationNo در صورت مجاز بودن/نیاز کسب‌وکار
- isActive
- createdAt، updatedAt

اتصال تدریجی:
- Customer یک partyId nullable و unique بگیرد.
- Supplier یک partyId nullable و unique بگیرد.
- جدول Party مرجع ابعاد دفتر کل و گردش حساب باشد.
- backfill Party برای مشتری/تأمین‌کننده‌های موجود انجام شود؛ رکوردها به‌صورت خودکار بر اساس نام مشابه merge نشوند، چون تشابه نام اثبات هویت نیست.

قیود:
- unique(shopId, id)
- partyId مشتری/تأمین‌کننده باید به Party همان shop متصل شود.
- party دارای گردش مالی حذف نشود؛ فقط غیرفعال شود.

### 8.2 Branch و Cost Center

- Branch در صورت نیاز به حسابداری چندشعبه‌ای، بعد تحلیلی اختیاری ردیف دفتر باشد.
- CostCenter می‌تواند در فاز بعد اضافه شود؛ تا زمانی که موجودیت و مسئولیت آن تعریف نشده، فقط یک رشته آزاد به ledger اضافه نشود.
- برای همه ابعاد، tenant ownership و وضعیت فعال بررسی شود.
- ابعاد نباید جای حساب کل/معین را بگیرند؛ حساب دفتر و بعد تحلیلی مفاهیم جدا هستند.

## 9. پرداخت، بازپرداخت و تسویه

### 9.1 FinancialAccount

حساب عملیاتی صندوق/بانک/واسط درگاه:
- id، shopId، code، name
- kind: CASH / BANK / GATEWAY_CLEARING / WALLET
- chartOfAccountId
- branchId اختیاری
- currencyCode
- isActive، isDefault
- createdAt، updatedAt

قیود:
- unique(shopId, code)
- unique(shopId, id)
- chartOfAccountId باید حسابی از همان shop و قابل ثبت باشد.
- غیرفعال‌سازی به‌جای حذف پس از گردش مالی.

### 9.2 Payment

تراکنش دریافت یا پرداخت:
- id، shopId
- direction: INBOUND / OUTBOUND
- method: CASH / POS_CARD / GATEWAY / BANK_TRANSFER / WALLET / ON_ACCOUNT / OTHER
- status: PENDING / CAPTURED / FAILED / CANCELLED / PARTIALLY_REFUNDED / REFUNDED
- amount، currencyCode
- financialAccountId
- provider و providerReference اختیاری
- idempotencyKey
- occurredAt، capturedAt
- createdBy، createdAt

قیود:
- unique(shopId, idempotencyKey)
- unique(shopId, provider, providerReference) در صورت غیر null بودن شناسه مرجع بیرونی، با partial unique index در SQL
- amount > 0
- financialAccount متعلق به همان shop باشد.
- تغییر وضعیت به CAPTURED فقط پس از اعتبارسنجی قطعی نتیجه پرداخت مجاز باشد.
- روش پرداخت از منبع حقیقت جمع وجه است؛ Order.paymentStatus فقط وضعیت تجمیعی/کش‌شده باقی بماند.

### 9.3 PaymentAttempt

برای تلاش‌های اتصال به درگاه:
- id، shopId، paymentId
- provider، attemptNo، status
- providerRequestId و providerReference
- requestHash، responseCode و safeResponseMetadata
- startedAt، completedAt

قیود:
- unique(shopId, paymentId, attemptNo)
- اطلاعات حساس کارت، CVV، رمز یا token محرمانه provider در این جدول ذخیره نشود.
- payload خام provider فقط پس از redaction و با محدودیت دسترسی نگهداری شود.

### 9.4 PaymentAllocation

تخصیص مبلغ پرداخت به سند عملیاتی:
- id، shopId، paymentId
- orderId nullable
- purchaseInvoiceId nullable
- allocatedAmount
- createdAt

در نسخه اول هر allocation باید دقیقاً یک مقصد داشته باشد: یا orderId یا purchaseInvoiceId، نه هر دو و نه هیچ‌کدام. این قاعده با CHECK دیتابیس enforce شود. هر دو رابطه باید tenant-consistent باشند.

قواعد:
- یک Payment می‌تواند چند allocation داشته باشد.
- یک Order یا PurchaseInvoice می‌تواند با چند Payment تسویه شود.
- مجموع allocation از مبلغ قابل تخصیص Payment بیشتر نشود.
- برای جلوگیری از race، محاسبه سقف تخصیص و درج allocation در یک تراکنش با lock/version انجام شود.
- اعتبار/کیف پول مشتری نباید صرفاً با تغییر walletBalance بدون ledger transaction قابل حسابرسی ایجاد یا مصرف شود.

### 9.5 Refund

فیلدها:
- id، shopId، paymentId
- amount، currencyCode
- status: REQUESTED / PENDING / COMPLETED / FAILED / CANCELLED
- reason، providerReference، idempotencyKey
- requestedBy، completedAt، createdAt

قیود:
- unique(shopId, idempotencyKey)
- amount > 0
- مبلغ مجموع refundهای completed از مبلغ capture شده منهای refund قبلی تجاوز نکند.
- Refund جزئی و کامل هر دو پشتیبانی شوند.
- refund باید به Payment اصلی متصل باشد؛ تغییر مستقیم Payment یا Order برای پنهان‌کردن refund ممنوع.
- سقف refund با قفل/تراکنش کنترل شود تا دو درخواست همزمان over-refund نکنند.

### 9.6 Settlement و SettlementLine

Settlement:
- id، shopId، provider، externalSettlementId
- financialAccountId مقصد بانک
- grossAmount، feeAmount، netAmount، currencyCode
- status: IMPORTED / MATCHED / POSTED / DISPUTED
- settledAt، importedAt

SettlementLine:
- id، shopId، settlementId
- paymentId nullable، refundId nullable
- grossAmount، feeAmount، netAmount
- reference و metadata امن

هر SettlementLine دقیقاً به یک payment یا refund اشاره می‌کند. شناسه تسویه provider در محدوده shop/provider یکتا باشد. یک payment می‌تواند در صورت تسویه مرحله‌ای در چند SettlementLine باشد، اما جمع تسویه از مبلغ مانده قابل تسویه تجاوز نکند.

## 10. خزانه‌داری و گردش واقعی وجه

### TreasuryMovement

هدف: ثبت دفتر عملیاتی صندوق/بانک؛ مستقل از سفارش و مستقل از ثبت JournalVoucher.

فیلدها:
- id، shopId
- movementType: RECEIVE / PAY / TRANSFER / ADJUST_IN / ADJUST_OUT
- fromFinancialAccountId nullable
- toFinancialAccountId nullable
- amount، currencyCode
- paymentId nullable، refundId nullable
- referenceType و referenceId برای مرجع عملیاتی کنترل‌شده
- idempotencyKey
- status: DRAFT / POSTED / REVERSED
- occurredAt، postedAt، createdBy

قواعد:
- RECEIVE: حساب مقصد الزامی و حساب مبدأ null.
- PAY: حساب مبدأ الزامی و حساب مقصد null.
- TRANSFER: هر دو حساب الزامی و متفاوت باشند.
- ADJUST_IN/ADJUST_OUT فقط با reason، مجوز و audit قابل ثبت‌اند.
- payment capture و refund completed باید TreasuryMovement مرتبط و یکتا ایجاد کنند.
- انتقال بین دو صندوق/بانک نباید درآمد یا هزینه تلقی شود؛ ثبت حسابداری آن صرفاً جابه‌جایی بین حساب‌های دارایی است.
- بستن شیفت از گردش نقدی واقعی استفاده کند، نه جمع total سفارش‌های PAID.
- unique(shopId, idempotencyKey)، unique(paymentId) برای حرکت متناظر با capture و unique(refundId) برای خروج متناظر با refund، در صورت یک حرکت به ازای هر source.

## 11. Outbox، قواعد ثبت و پردازش idempotent

### 11.1 OutboxEvent

به‌جای تغییر ناگهانی معنای DomainEvent فعلی، یک OutboxEvent جدید اضافه شود و برای مدتی DomainEvent فعلی حفظ گردد.

فیلدها:
- id، shopId
- eventType، schemaVersion
- aggregateType، aggregateId
- sourceEventId
- payloadSnapshot
- occurredAt، createdAt
- correlationId

قیود:
- unique(shopId, sourceEventId)
- index(status, createdAt) از طریق جدول delivery، نه با mutable status روی event اصلی.
- payload فقط snapshot لازم برای ثبت مالی را شامل شود؛ secret و داده حساس provider ذخیره نشود.

### 11.2 OutboxDelivery

یک event می‌تواند چند مصرف‌کننده داشته باشد؛ بنابراین وضعیت پردازش برای هر consumer جدا باشد:
- id، outboxEventId، consumerName
- status: PENDING / PROCESSING / PROCESSED / FAILED / DEAD_LETTER
- attemptCount، nextAttemptAt، lockedAt، lockedBy
- processedAt، lastError

قید:
- unique(outboxEventId, consumerName)
- worker باید claim اتمیک داشته باشد؛ پردازش تکراری event نباید اثر تکراری بسازد.
- خطاهای داده‌ای به DLQ/رسیدگی دستی بروند و retry نامحدود نداشته باشند.

### 11.3 PostingRule و PostingRuleLine

PostingRule:
- id، shopId، eventType، version
- effectiveFrom، effectiveTo
- conditionJson محدود و validate‌شده
- isActive، createdBy، createdAt

PostingRuleLine:
- id، postingRuleId، lineNo
- accountId
- side: DEBIT / CREDIT
- amountSource یا formulaKey از فهرست whitelist‌شده
- dimensionMappingJson کنترل‌شده

قواعد:
- unique(shopId, eventType, version)
- unique(postingRuleId, lineNo)
- حساب‌ها متعلق به همان shop باشند.
- اجرای formula از eval یا کد دلخواه tenant ممنوع است؛ فقط selector و expressionهای whitelisted.
- تغییر قاعده فقط روی eventهای بعدی اثر کند؛ سند تاریخی تغییر نکند.

### 11.4 AccountingPosting

ثبت نتیجه مصرف event:
- id، shopId، outboxEventId
- postingPurpose برای تفکیک مثلاً درآمد، بهای تمام‌شده یا مالیات
- postingRuleId و ruleVersion
- status: PENDING / POSTED / FAILED / SKIPPED
- journalVoucherId nullable
- idempotencyKey
- attemptCount، lastError، createdAt، completedAt

قید:
- unique(shopId, outboxEventId, postingPurpose)
- journalVoucherId در صورت مقدار داشتن به سند همان shop متصل باشد.
- سند و AccountingPosting در یک تراکنش commit شوند؛ سپس OutboxDelivery processed شود.
- event واحد می‌تواند چند postingPurpose داشته باشد، اما هر هدف ثبت فقط یک بار اثر ایجاد کند.

### 11.5 IdempotencyRecord

برای mutationهای حساس API:
- id، shopId، actorId
- operationName، idempotencyKey
- requestHash، status، responseSnapshot
- createdAt، expiresAt

قید unique(shopId, actorId, operationName, idempotencyKey). استفاده مجدد از همان key با requestHash متفاوت باید خطای conflict بدهد، نه اینکه عملیات دیگری اجرا شود.

## 12. Audit trail مالی

FinanceAuditLog:
- id، shopId، actorId
- action، entityType، entityId
- reason
- beforeSnapshot و afterSnapshot به‌صورت JSON redacted
- correlationId، sourceEventId
- createdAt

قواعد:
- append-only؛ کاربر عادی مجوز update/delete نداشته باشد.
- برای ثبت/تأیید/قطعی‌سازی/معکوس‌سازی سند، بازگشایی دوره، اصلاح کدینگ، ثبت پرداخت، refund، settlement و تعدیل صندوق audit ثبت شود.
- رمز، token، CVV، داده کارت و secret در snapshot/log ذخیره نشود.
- AuditLog فعلی می‌تواند برای رویدادهای عمومی باقی بماند؛ FinanceAuditLog کنترل‌های مالی تخصصی را فراهم کند.

## 13. روابط اصلی و قیود دیتابیس

روابط پایه پیشنهادی:

| والد | فرزند | رابطه | قاعده مالکیت |
|---|---|---|---|
| Shop | ChartOfAccount | 1:N | حساب متعلق به یک shop |
| Shop | FiscalYear / FiscalPeriod | 1:N | دوره tenant-scoped |
| FiscalYear | FiscalPeriod | 1:N | period داخل سال مالی |
| FiscalPeriod | JournalVoucher | 1:N | سند فقط در دوره همان tenant |
| ChartOfAccount | LedgerEntry | 1:N | حساب و ردیف هم‌tenant |
| JournalVoucher | LedgerEntry | 1:N | ردیف سند هم‌tenant |
| Party | LedgerEntry | 1:N | تفصیلی مالی |
| Branch | LedgerEntry | 1:N | بعد شعبه‌ای اختیاری |
| FinancialAccount | Payment | 1:N | حساب دریافت‌کننده/پرداخت‌کننده |
| Payment | PaymentAttempt | 1:N | تلاش‌های provider |
| Payment | PaymentAllocation | 1:N | تخصیص به سند منبع |
| Payment | Refund | 1:N | بازپرداخت‌ها |
| Payment / Refund | SettlementLine | 1:N | تطبیق تسویه |
| FinancialAccount | TreasuryMovement | 1:N | مبدأ/مقصد گردش |
| OutboxEvent | OutboxDelivery | 1:N | یک delivery برای هر consumer |
| OutboxEvent | AccountingPosting | 1:N | اثر حسابداری idempotent |
| PostingRule | PostingRuleLine | 1:N | خطوط نگاشت |
| AccountingPosting | JournalVoucher | N:1 یا 1:1 با postingPurpose | سند تولیدشده |

### Composite tenant constraints

در طراحی نهایی، موجودیت‌های دارای shopId باید unique(shopId, id) داشته باشند تا FK مرکب از فرزند، مالکیت tenant را enforce کند. برای نمونه:
- LedgerEntry(shopId, voucherId) → JournalVoucher(shopId, id)
- LedgerEntry(shopId, accountId) → ChartOfAccount(shopId, id)
- JournalVoucher(shopId, fiscalPeriodId) → FiscalPeriod(shopId, id)
- Payment(shopId, financialAccountId) → FinancialAccount(shopId, id)
- TreasuryMovement(shopId, fromFinancialAccountId/toFinancialAccountId) → FinancialAccount(shopId, id)

Prisma ممکن است برای بخشی از این FKهای مرکب نیاز به تغییر ساختار relationها داشته باشد؛ اگر generator نتواند همه قیدها را مدل کند، constraint در migration SQL اضافه و در schema مستند شود. هر constraint سفارشی باید در migration بعدی نیز پایدار بماند.

## 14. قیدها و indexهای ضروری

| جدول | Unique / Check / Index پیشنهادی |
|---|---|
| ChartOfAccount | unique(shopId, code)، unique(shopId, id)، index(shopId, parentId) |
| FiscalYear | unique(shopId, code)، check(startsOn <= endsOn) |
| FiscalPeriod | unique(shopId, fiscalYearId, periodNo)، check(startsOn <= endsOn)، عدم هم‌پوشانی tenant |
| VoucherSequence | unique(shopId, fiscalPeriodId, seriesCode) |
| JournalVoucher | unique(shopId, fiscalPeriodId, seriesCode, sequenceNumber)، index(shopId, fiscalPeriodId, date, status)، idempotency unique مناسب |
| LedgerEntry | check(debit >= 0 AND credit >= 0)، check دقیقاً یک سمت مثبت، index(voucherId)، index(shopId, accountId, createdAt)، index(shopId, partyId) |
| Party | unique(shopId, id)، index(shopId, displayName) |
| FinancialAccount | unique(shopId, code)، unique(shopId, id) |
| Payment | unique(shopId, idempotencyKey)، index(shopId, status, occurredAt)، partial unique provider reference |
| PaymentAllocation | index(shopId, orderId)، index(shopId, purchaseInvoiceId)، check exactly-one-target، check(amount > 0) |
| Refund | unique(shopId, idempotencyKey)، index(shopId, paymentId, status)، check(amount > 0) |
| Settlement | unique(shopId, provider, externalSettlementId) |
| TreasuryMovement | unique(shopId, idempotencyKey)، index(shopId, financial account, occurredAt)، check(amount > 0) |
| OutboxEvent | unique(shopId, sourceEventId)، index(shopId, occurredAt) |
| OutboxDelivery | unique(outboxEventId, consumerName)، index(status, nextAttemptAt) |
| AccountingPosting | unique(shopId, outboxEventId, postingPurpose)، unique(shopId, idempotencyKey) |
| FinanceAuditLog | index(shopId, entityType, entityId, createdAt)، index(shopId, actorId, createdAt) |

CHECKهایی مانند exactly-one-target، مبلغ مثبت، side XOR، و سازگاری نوع حرکت خزانه‌داری باید با SQL migration واقعی ایجاد و در تست schema بررسی شوند؛ صرف comment در Prisma کافی نیست.

## 15. سیاست نگهداری و حذف

- سند قطعی، ردیف دفتر کل، پرداخت capture شده، refund تکمیل‌شده و حرکت خزانه‌داری دارای اثر مالی نباید hard-delete شوند.
- حذف draft تنها با سیاست مجاز و audit انجام شود؛ پیشنهاد امن‌تر تبدیل به VOID با ثبت علت است.
- Party، account و financial account دارای گردش فقط deactivate/archive می‌شوند.
- حذف Shop نباید باعث cascade حذف دفتر کل شود؛ lifecycle حذف tenant باید archive/suspend و retention حقوقی باشد.
- OutboxEvent و FinanceAuditLog پس از پردازش حذف فوری نشوند؛ دوره نگهداری و archive باید تعریف شود.
- داده provider باید حداقل‌گرایی، redaction و retention مشخص داشته باشد.

## 16. طرح migration مرحله‌ای

هر مرحله migration مستقل، قابل تست و قابل بازبینی باشد. هیچ migration در این سند اجرا نشده است.

### Migration A — زیرساخت تنظیمات و دوره مالی
1. ایجاد enums و جدول‌های ShopAccountingSettings، FiscalYear، FiscalPeriod، VoucherSequence.
2. افزودن relationهای جدید به Shop.
3. backfill تنظیمات پایه برای Shopهای موجود با مقدارهای مورد تأیید محصول.
4. گزارش‌گیری از Shopهای فاقد owner/تنظیمات معتبر.
5. افزودن NOT NULL و unique پس از تکمیل backfill.

### Migration B — ارتقای هسته دفتر کل
1. افزودن ستون‌های nullable به ChartOfAccount و JournalVoucher و LedgerEntry.
2. ایجاد unique(shopId, id) لازم برای composite FK.
3. استخراج گزارش اسناد و حساب‌های فاقد shopId و تعیین مالک با شواهد.
4. backfill fiscal period برای اسناد موجود با تاریخ سند و سیاست دوره مصوب.
5. backfill sequence فقط اگر شماره تاریخی قابل تفسیر است؛ شماره‌های فعلی بازنویسی نشوند.
6. افزودن index/unique جدید پس از پاک‌سازی duplicateها.
7. enforce کردن NOT NULL برای داده‌های tenant-specific پس از تأیید.
8. حذف global unique روی voucherNo فقط در migration جداگانه و پس از بررسی مصرف API/UI؛ سپس unique scoped اعمال شود.

### Migration C — Party و ابعاد شعبه
1. ایجاد Party و Branch (در صورت تصمیم چندشعبه‌ای).
2. افزودن Customer.partyId و Supplier.partyId به‌صورت nullable.
3. backfill یک Party برای هر Customer/Supplier با حفظ شناسه و رابطه.
4. تطبیق دستی موارد تکراری/مشکوک؛ merge خودکار براساس نام انجام نشود.
5. افزودن partyId/branchId به LedgerEntry به‌صورت nullable.
6. افزودن composite FK و تست cross-tenant.

### Migration D — پرداخت و خزانه‌داری
1. ایجاد FinancialAccount، Payment، PaymentAttempt، PaymentAllocation، Refund.
2. ایجاد Settlement و SettlementLine.
3. ایجاد TreasuryMovement.
4. تعریف یک mapping برای روش‌های پرداخت موجود (در صورت وجود داده بیرونی)؛ از paymentStatus به‌تنهایی نباید تراکنش ساختگی تولید شود.
5. راه‌اندازی dual-read یا گزارش تطبیقی پیش از تغییر منبع حقیقت Order.paymentStatus.
6. پس از تأیید، Payment/Allocation منبع حقیقت و paymentStatus فیلد مشتق‌شده شود.

### Migration E — Outbox و ثبت خودکار
1. ایجاد OutboxEvent، OutboxDelivery، PostingRule، PostingRuleLine و AccountingPosting.
2. در همان transaction نهایی‌سازی سفارش/فاکتور/حرکت موجودی، رویداد منبع نسخه‌دار ثبت شود.
3. DomainEvent فعلی تا زمانی که مصرف‌کننده‌هایش شناسایی و منتقل نشده‌اند حذف نشود.
4. Worker ابتدا در حالت dry-run/shadow اجرا شود و posting پیشنهادی بدون قطعی‌سازی با گزارش کنترل ارائه دهد.
5. پس از تطبیق، ثبت واقعی فقط برای eventهای بعد از cutover فعال شود؛ event تاریخی بدون سیاست backfill سند دوباره نسازد.

### Migration F — قیود نهایی و حذف legacy
1. فعال‌کردن constraintهای نهایی پس از گزارش صفر duplicate/null ناسازگار.
2. اعمال immutable trigger یا کنترل DB معادل روی اسناد قطعی.
3. حذف فیلد/منطق legacy فقط پس از اطمینان از عدم مصرف.
4. نگهداری rollback plan و backup معتبر قبل از هر مرحله محدودکننده.

## 17. روش backfill و تطبیق

برای هر جدول پیش از migration باید گزارش زیر استخراج شود:
- تعداد کل رکوردها
- تعداد shopId null
- تعداد referenceهای شکسته
- duplicateهای کاندید unique جدید
- اسناد با وضعیت یا تاریخ نامعتبر
- مبالغ خارج از precision/scale هدف
- ردیف‌های سند نامتوازن یا دارای دو سمت
- پرداخت/سفارش‌هایی که فقط paymentStatus دارند و جزئیات تراکنش ندارند

قواعد:
- مالک tenant رکورد null فقط با رابطه و شواهد قابل اتکا تعیین شود.
- اگر مالک قابل اثبات نیست، رکورد به صف exception برود؛ به Shop پیش‌فرض نسبت داده نشود.
- داده قدیمی هرگز برای پرکردن Payment از روی PAID بودن Order تبدیل ساختگی نشود.
- قبل/بعد backfill، تعداد رکورد و جمع مبلغ‌ها مقایسه و گزارش امضا شود.
- برای حساب‌های افتتاحیه، یک سند Opening Balance با تایید کاربر مجاز و ارتباط به منبع import ساخته شود؛ مانده مستقیم در account ذخیره نشود.

## 18. نمونه منطق constraint و تراکنش

این بخش شبه‌قاعده طراحی است و SQL اجرایی migration محسوب نمی‌شود.

### ردیف دفتر کل
- debit >= 0
- credit >= 0
- دقیقاً یکی از debit یا credit بزرگ‌تر از صفر باشد
- ارز و حساب متعلق به shop همان سند باشند

### PaymentAllocation
- orderId یا purchaseInvoiceId، دقیقاً یکی non-null باشد
- allocation مثبت باشد
- مجموع allocationهای قطعی از مبلغ قابل تخصیص Payment بیشتر نشود

### Refund
- refund فقط از Payment capture شده انجام شود
- مجموع refundهای COMPLETED از مبلغ capture شده تجاوز نکند
- ثبت refund و TreasuryMovement و event در یک transaction انجام شود

### Voucher posting
1. سند و دوره را با shopId معتبر resolve کن.
2. دوره باید OPEN باشد.
3. حساب‌ها active و قابل ثبت و متعلق به همان shop باشند.
4. ردیف‌ها با Decimal محاسبه شوند.
5. مجموع بدهکار و بستانکار دقیقاً برابر باشد.
6. VoucherSequence را اتمیک افزایش بده.
7. سند و LedgerEntryها و FinanceAuditLog در یک transaction ثبت شوند.
8. پس از commit، سند immutable شود.

## 19. اثر بر مدل‌های عملیاتی فعلی

| مدل فعلی | تغییر هدف | نکته مهاجرت |
|---|---|---|
| Order | حفظ paymentStatus به‌عنوان وضعیت تجمیعی؛ افزودن روابط/رویدادهای پرداخت در صورت نیاز | از وضعیت PAID پرداخت جعلی نساز |
| Shift | استفاده از Payment/TreasuryMovement برای محاسبه expected cash | lookup و update باید shop-scoped شوند |
| Supplier | افزودن مالکیت قطعی و link به Party | shopId فعلی nullable است؛ backfill لازم |
| PurchaseInvoice | افزودن shopId و روابط هم‌tenant | invoiceNumber global unique به scoped unique تبدیل شود |
| PurchaseInvoiceItem | یکسان‌سازی schema و service؛ shopId یا از والد enforce شود یا به‌صورت denormalized با composite FK | در حال حاضر service/schema mismatch نیازمند تست جداگانه است |
| Customer | link اختیاری Party و حفظ CRM | referralCode global unique فعلی نیاز به تصمیم محصول دارد |
| Stock | unique(shopId, warehouseId, ingredientId) | duplicateها پیش از constraint پاک‌سازی شوند |
| StockMovementLog | source event/idempotency و ارزش حرکت در صورت ثبت بهای تمام‌شده | referenceId فعلی nullable و بدون unique است |
| DomainEvent | حفظ در دوره سازگاری؛ OutboxEvent جدید برای مصرف مطمئن | حذف تنها پس از انتقال مصرف‌کنندگان |
| AuditLog | حفظ برای لاگ عمومی؛ FinanceAuditLog برای audit مالی | tenant و append-only برای مالی |

## 20. برنامه تست schema و migration

### تست ساختاری
- Prisma generate روی schema جدید
- migration diff و بررسی SQL تولیدشده
- deploy migration روی دیتابیس خالی
- deploy migration روی snapshot ناشناس‌سازی‌شده از داده واقعی
- تطبیق schema.prisma و migration history

### تست constraint
- درج cross-tenant account/voucher/party/branch باید fail شود.
- سند خارج از دوره یا دوره بسته نباید POSTED شود.
- شماره هم‌زمان سند duplicate نشود.
- debit/credit منفی، صفر یا هر دو positive رد شوند.
- allocation بیشتر از payment و refund بیشتر از captured amount رد شود.
- duplicate idempotencyKey، sourceEventId یا providerReference اثر دوم نسازد.
- سند POSTED و LedgerEntryهای آن update/delete نشوند.

### تست یکپارچه
- فروش نقدی/کارت/درگاه/اعتباری و پرداخت ترکیبی
- refund جزئی و کامل و برگشت به روش اصلی
- تسویه درگاه با کارمزد و مبلغ خالص
- خرید و پرداخت جزئی به تأمین‌کننده
- مصرف موجودی و بهای تمام‌شده
- بستن شیفت فقط با movements نقدی
- retry worker و بازپردازش outbox
- backup/restore و reconciliation دفتر کل

## 21. تصمیمات باز پیش از schema نهایی

موارد زیر باید در ADR یا تصمیم محصول مشخص شوند:
1. واحد پایه پولی tenant: ریال یا تومان؛ و قرارداد تبدیل داده موجود.
2. Branch در نسخه اول اجباری است یا ابتدا فقط shop-level accounting تحویل می‌شود.
3. Payment به‌عنوان ماژول مستقل نگهداری می‌شود یا زیرساخت پرداخت در Orders و دفتر خزانه در Finance تفکیک می‌شوند.
4. تخصیص Payment در نسخه اول فقط به Order و PurchaseInvoice محدود می‌شود یا مدل Invoice عمومی قبل از آن لازم است.
5. Party از ابتدا master مشترک CRM/Purchasing است یا فقط در حسابداری ایجاد و به موجودیت‌های عملیاتی map می‌شود.
6. روش ارزش‌گذاری موجودی و زمان شناسایی COGS در رستوران/فروشگاه.
7. نیاز چندارزی و تعداد اعشار currencyها در نسخه اول.
8. آیا هر Shop یک entity حقوقی است یا باید LegalEntity مستقل از Shop داشته باشیم.
9. آیا تایید اسناد یک‌مرحله‌ای است یا چندمرحله‌ای و بر اساس مبلغ/نوع سند.
10. دوره نگهداری audit، outbox و اسناد بر اساس الزامات بازار هدف.

پیشنهاد پیش‌فرض برای MVP:
- Shop به‌عنوان tenant مالی، یک base currency، یک entity مالی.
- Party مشترک به‌صورت bridge تدریجی بین Customer/Supplier.
- Payment مستقل از Order.
- Branch اختیاری اما قابل توسعه از ابتدا.
- یک سطح approval قابل پیکربندی؛ ایجادکننده و قطعی‌کننده می‌توانند با سیاست پیش‌فرض متفاوت باشند.
- چندارزی در schema با قابلیت پایه پیش‌بینی شود، اما قابلیت UI/گزارش آن به فاز بعد منتقل شود.

## 22. معیار پذیرش ACC-04

- [x] وضعیت schema فعلی و مدل‌های پایه ثبت شد.
- [x] مدل‌های جدید و توسعه مدل‌های فعلی فهرست شد.
- [x] فیلدها، روابط و قیود tenant طراحی شدند.
- [x] پرداخت، refund، allocation، settlement و treasury تفکیک شدند.
- [x] Outbox، delivery، posting rule و idempotency طراحی شدند.
- [x] precision پول/مقدار/نرخ و تاریخ پیشنهاد شد.
- [x] migration مرحله‌ای و backfill کنترل‌شده تعریف شد.
- [x] تست‌های schema، constraint و integration مشخص شدند.
- [ ] تصمیمات باز بخش 21 نهایی شوند.
- [ ] طرح Prisma دقیق و SQL migration در commitهای جداگانه تهیه شود.
- [ ] روی snapshot ناشناس‌سازی‌شده migration rehearsal و reconciliation انجام شود.

---

**جمع‌بندی:** ACC-04 یک نقشه دیتابیس قابل بازبینی برای تکامل تدریجی هسته مالی موجود است. ساختار فعلی ChartOfAccount، JournalVoucher و LedgerEntry حفظ و توسعه داده می‌شود؛ پرداخت و خزانه‌داری به مدل‌های مستقل تبدیل می‌شوند؛ رویدادهای عملیاتی از طریق Outbox و PostingRule به دفتر کل متصل می‌شوند. تا زمان تأیید تصمیمات باز و بازبینی طرح Prisma، هیچ migration اجرایی یا تغییر داده نباید بر اساس این سند اعمال شود.
