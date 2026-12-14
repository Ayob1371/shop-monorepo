# طراحی اجرایی Local Runtime و پروتکل همگام‌سازی

- پروژه: `Ayob1371/shop-monorepo`
- تاریخ: 2026-12-14
- وضعیت: طراحی اجرایی پیشنهادی؛ نیازمند بازبینی پیش از migration و پیاده‌سازی
- سند والد: `docs/architecture/DEPLOYMENT-OFFLINE-FIRST.md`
- اصل ایمنی: این سند هیچ تغییری در schema یا داده‌های موجود ایجاد نمی‌کند.

## 1. یافته‌های واقعی از کد فعلی

بررسی شاخه توسعه نشان می‌دهد:

- برنامه اصلی Next.js 16 و React 19 است.
- API با tRPC 11 و TypeScript پیاده شده است.
- دسترسی داده از Prisma 6 و PostgreSQL انجام می‌شود.
- BullMQ و ioredis در وابستگی‌ها حضور دارند.
- اسکریپت فعلی `dev`، Next.js و worker موجود Inventory را اجرا می‌کند.
- مدل `DomainEvent` فعلی فقط `id`, `eventName`, `payload`, `timestamp` دارد.
- در schema فعلی مدل `OutboxEvent`, `InboxEvent`, `SyncCursor` یا هویت Node وجود ندارد.
- Shop دارای Branch است، اما مدل نصب/Edge/Node و مالکیت شعبه در یک دستگاه هنوز تعریف نشده است.

**نتیجه:** DomainEvent فعلی معادل Transactional Outbox نیست؛ چون تضمین اتمیک بودن ثبت تغییر دامنه و event، تحویل، ACK، retry و deduplication را فراهم نمی‌کند. همچنین BullMQ/Redis نباید تنها محل نگهداری پیام‌های لازم برای همگام‌سازی باشد.

## 2. تصمیم معماری پیشنهادی

### ADR-015 — یک Runtime مشترک، چند پروفایل استقرار

**تصمیم:** منطق دامنه و API مشترک باقی می‌مانند. هر استقرار یک Runtime معتبر دارد که API را ارائه می‌کند و به دیتابیس عملیاتی همان استقرار متصل است.

- Solo: Runtime و PostgreSQL روی همان کامپیوتر.
- LAN: Runtime و PostgreSQL روی سرور داخلی؛ دستگاه‌ها کلاینت هستند.
- Cloud + Edge: Runtime و PostgreSQL روی Edge شعبه؛ Cloud Runtime مرکزی جداگانه دارد.
- Cloud-only: Runtime و PostgreSQL روی VPS؛ این حالت آفلاین در محل را تضمین نمی‌کند.

در MVP برای هر Branch/محل عملیاتی فقط یک writer authority تعریف می‌شود. کلاینت‌ها مستقیماً به PostgreSQL وصل نمی‌شوند و فقط API همان Runtime را صدا می‌زنند.

### ADR-016 — PostgreSQL محلی، نه دیتابیس متفاوت برای هر نسخه

**تصمیم پیشنهادی:** برای کاهش تفاوت رفتاری بین محیط توسعه، Solo، LAN و Edge، PostgreSQL در هر سه پروفایل محلی/Edge استفاده شود.

**مزایا:**
- schema و رفتار transaction با Cloud یکسان می‌ماند.
- Prisma و migrationها بین پروفایل‌ها مشترک می‌مانند.
- Decimal، constraint، unique index و transaction semantics تغییر نمی‌کنند.
- مهاجرت Solo به LAN یا Edge به تعویض موتور دیتابیس نیاز ندارد.

**هزینه‌ها و محدودیت‌ها:**
- نصب و نگهداری PostgreSQL در کامپیوتر مشتری از SQLite پیچیده‌تر است.
- installer باید نصب، سرویس، backup، upgrade و health check دیتابیس را مدیریت کند.
- حداقل RAM، فضای دیسک، سیستم‌عامل‌های پشتیبانی‌شده و نیاز سخت‌افزاری باید با PoC اندازه‌گیری شوند.
- PostgreSQL روی همان کامپیوتر به معنی تحمل خرابی سخت‌افزار همان کامپیوتر نیست؛ backup خارج از دستگاه لازم است.

استفاده از SQLite یا embedded DB فقط در صورت وجود benchmark و اثبات سازگاری تمام constraintها و transactionهای مالی به‌عنوان تصمیم جدید قابل بررسی است؛ دو موتور دیتابیس را بدون نیاز واقعی هم‌زمان پشتیبانی نمی‌کنیم.

## 3. شکل Runtime

Runtime شامل این مسئولیت‌هاست:

1. HTTP/API server برای UI و دستگاه‌های مجاز.
2. Domain services مشترک پروژه.
3. اتصال به PostgreSQL محلی.
4. Local authentication و session validation.
5. ثبت Outbox در همان transaction عملیات دامنه.
6. Sync worker مستقل از Redis.
7. چاپگر و peripheral adapters محلی در فاز بعد.
8. health endpoint و گزارش وضعیت اتصال Cloud.

Next.js فعلی می‌تواند UI و بخشی از API را ارائه کند، اما لازم است مرز server-only، اتصال DB، background worker و قابلیت اجرای پایدار به‌صورت سرویس سیستم‌عامل روشن شود. نباید برای اجرای محلی صرفاً به باز بودن ترمینال توسعه وابسته باشیم.

### فرآیندها

در PoC اولیه، دو سرویس منطقی تعریف می‌شوند:

- `app-runtime`: برنامه/API و منطق عملیاتی.
- `sync-worker`: خواندن Outbox، ارسال، دریافت و اعمال پیام‌های مجاز.

این دو می‌توانند در ابتدا از یک codebase و حتی یک deployment artifact ساخته شوند؛ اما lifecycle و health آن‌ها جداگانه قابل پایش باشد.

Redis/BullMQ برای کارهای داخلی و قابل بازسازی مفید است، اما برای دوام پیام‌های Sync منبع حقیقت نیست. اگر Redis خاموش شود، عملیات فروش و ذخیره Outbox باید ادامه یابد.

## 4. قرارداد Node و محل نصب

مفاهیم موردنیاز:

- **Shop:** مرز tenant فعلی.
- **Branch:** محل عملیاتی کسب‌وکار.
- **Installation:** یک نصب نرم‌افزار و محیط اجرایی.
- **Node:** هویت پایدار Runtime؛ مانند Solo PC، LAN Server یا Edge شعبه.
- **Device:** دستگاه کلاینتی که به Node وصل می‌شود.
- **Sync Peer:** مقصد/مبدأ مجاز تبادل رویداد، معمولاً Cloud.

Node باید شناسه پایدار داشته باشد و با حذف/نصب مجدد تصادفی عوض نشود. restore یک backup روی دستگاه جدید باید فرآیند claim/re-register کنترل‌شده داشته باشد تا دو Node با هویت یکسان هم‌زمان فعال نشوند.

یک Shop می‌تواند چند Branch داشته باشد؛ برای هر Branch فعال در مدل Cloud + Edge، یک Edge writer پیشنهاد می‌شود. تخصیص Branch به Node باید در Cloud و با مجوز انجام شود.

## 5. قرارداد رویداد Sync

هر رویداد حداقل شامل:

- `eventId`: UUID/شناسه globally unique.
- `shopId`: مرز tenant.
- `branchId`: محل عملیاتی، در صورت ارتباط.
- `originNodeId`: تولیدکننده اصلی.
- `aggregateType` و `aggregateId`.
- `aggregateVersion`: ترتیب تغییرات همان aggregate.
- `eventType`: نام نسخه‌دار مانند `order.created.v1`.
- `schemaVersion`: نسخه payload.
- `occurredAt`: زمان رخداد در منبع.
- `recordedAt`: زمان ثبت در DB منبع.
- `payload`: snapshot حداقلی و معتبر.
- `correlationId` و `causationId`: ردیابی زنجیره عملیات.

زمان سیستم به‌تنهایی معیار ترتیب یا حل تعارض نیست. برای ترتیب، version/sequence هر aggregate و برای هویت، eventId استفاده می‌شود.

## 6. مدل پایدار پیشنهادی برای بررسی schema

مدل‌های زیر مفهومی‌اند و هنوز نباید به schema اضافه شوند:

### InstallationNode
- id
- shopId
- branchId nullable
- nodeType: SOLO / LAN_SERVER / EDGE / CLOUD
- status
- protocolVersion
- lastSeenAt
- registeredAt
- revokedAt

### OutboxEvent
- eventId unique
- shopId
- branchId nullable
- originNodeId
- aggregateType
- aggregateId
- aggregateVersion
- eventType
- schemaVersion
- payload JSON
- occurredAt
- recordedAt
- createdAt

### OutboxDelivery
- eventId
- destinationNodeId یا peerId
- status: PENDING / DELIVERED / RETRY / DEAD
- attemptCount
- nextAttemptAt
- acknowledgedAt
- lastErrorCode
- lastErrorAt

### InboxEvent
- eventId
- sourceNodeId
- shopId
- receivedAt
- appliedAt
- status
- payloadHash
- errorCode

Unique constraint روی eventId + مقصد یا eventId در Inbox لازم است تا retry دوباره اثر تجاری ایجاد نکند.

### SyncCursor
- sourceNodeId
- destinationNodeId
- streamName
- lastAcknowledgedCursor
- updatedAt

### SyncConflict
- eventId یا aggregate reference
- conflictType
- localVersion
- remoteVersion
- status
- resolution
- resolvedBy
- resolvedAt

پیش از migration باید بررسی شود که آیا بخشی از این مسئولیت‌ها در مدل دیگری وجود دارد یا خیر؛ مدل DomainEvent فعلی بدون migration و backfill به‌صورت خودکار به Outbox تبدیل نمی‌شود.

## 7. اتمیک بودن عملیات و Outbox

برای هر عملیات مهم، تغییر دامنه و event باید در یک transaction دیتابیس نوشته شوند.

الگوی مفهومی:

1. اعتبارسنجی tenant، Branch، permission و قواعد دامنه.
2. ثبت سفارش/پرداخت/حرکت موجودی در transaction.
3. ثبت OutboxEvent در همان transaction.
4. commit.
5. Sync worker بعداً event را ارسال می‌کند.
6. مقصد ابتدا Inbox را با unique eventId ثبت می‌کند.
7. اثر دامنه را در transaction مقصد اعمال می‌کند.
8. ACK پس از commit ارسال می‌شود.

اگر مرحله 5 یا 8 شکست بخورد، retry مجاز است. اگر event قبلاً در Inbox اعمال شده باشد، مقصد باید نتیجه قبلی را برگرداند و اثر تجاری را دوباره اجرا نکند.

**ممنوع:** ثبت سفارش در DB و انتشار صرفاً در حافظه یا Redis بدون Outbox پایدار.

## 8. جریان‌های Sync

### Local → Cloud
- سفارش حضوری و تغییرات عملیاتی مجاز.
- دریافت وجه نقد و گردش صندوق محلی.
- حرکت موجودی و مصرف مواد.
- اسناد و رویدادهای مالی طبق قرارداد posting مصوب.
- auditهای لازم.

### Cloud → Local
- منو، کالا و دستور پخت نسخه‌دار.
- قیمت و تنظیمات دارای effectiveAt.
- مجوزها و نقش‌های cacheشدنی با expiry مشخص.
- سفارش آنلاین مقصددار.
- تنظیمات شعبه و پیکربندی مجاز.

### ممنوعیت‌ها
- replication کورکورانه کل دیتابیس بین دو PostgreSQL.
- نوشتن مستقیم Cloud روی دیتابیس Edge.
- بازنویسی سند POSTED.
- last-write-wins برای پرداخت، موجودی و اسناد مالی.
- اعمال event با shopId/branchId ناسازگار.
- ACK پیش از commit پایدار مقصد.

## 9. رفتار سفارش آنلاین در قطعی اینترنت

1. سفارش سایت ابتدا در Cloud ثبت می‌شود.
2. Cloud آن را با شناسه یکتا به Branch مقصد صف می‌کند.
3. تا پیش از ACK از Edge، وضعیت تحویل قطعی نیست.
4. اگر Edge آفلاین باشد، سفارش در وضعیت انتظار تحویل می‌ماند.
5. پس از اتصال، Edge سفارش را دریافت و Inbox را ثبت می‌کند.
6. پس از commit، ACK صادر می‌شود.
7. Cloud وضعیت تحویل را به‌روز می‌کند.

سیاست قبول سفارش، ظرفیت آشپزخانه، زمان تحویل و لغو سفارش در زمان عدم دسترسی شعبه باید در ماژول Orders جداگانه تعریف شود. صرف ارسال موفق event به معنی قبول سفارش توسط رستوران نیست.

## 10. پرداخت و دفتر کل در حالت Edge

- پرداخت نقدی در Edge ثبت می‌شود و تا زمان Sync محلی معتبر است.
- کارت‌خوان مستقل فقط با قرارداد و قابلیت آفلاین تأییدشده PSP قابل استفاده است؛ ثبت محلی نباید به معنی تأیید بانکی تلقی شود.
- درگاه اینترنتی در حالت قطعی در دسترس نیست.
- Cloud نباید برای یک فروش محلی مستقل، سند مالی جداگانه و تکراری بسازد.
- posting authority و زمان قطعی‌شدن سند حسابداری باید در ADR مالی مجزا تعیین شوند.
- پیشنهاد اولیه: رویدادهای منبع در Edge ثبت شوند؛ posting فقط توسط authority مشخص و با idempotency انجام شود. انتخاب نهایی بین posting در Edge و posting مرکزی، نیازمند بررسی دوره مالی، آفلاین طولانی و الزامات audit است.

## 11. امنیت و احراز هویت محلی

- کلاینت فقط از طریق HTTPS در شبکه داخلی به Runtime وصل شود؛ برای LAN باید راهکار گواهی و trust ساده و قابل پشتیبانی تعریف شود.
- هر Device شناسه و credential مستقل داشته باشد.
- مجوزهای cache شده محدود، نسخه‌دار و دارای زمان انقضا باشند.
- سیاست آفلاین برای هر نقش مشخص شود؛ مثلاً صندوق‌دار مجاز به فروش است اما تغییر حساب بانکی یا نقش کاربر نیست.
- ابطال دسترسی در Cloud تا اتصال مجدد به Node آفلاین نمی‌رسد؛ این محدودیت باید آشکار و قابل تنظیم باشد.
- secretهای Cloud در کلاینت مرورگر یا کد UI قرار نگیرند.
- دیتابیس فقط روی localhost/LAN موردنیاز listen کند؛ دسترسی عمومی مستقیم ممنوع.
- ثبت audit برای عملیات حساس و دسترسی‌های محلی ضروری است.

## 12. نصب، به‌روزرسانی و بازیابی

Installer باید این عملیات را پوشش دهد:

- پیش‌نیازها و سازگاری سیستم‌عامل/سخت‌افزار.
- نصب و تنظیم PostgreSQL.
- ایجاد دیتابیس و اجرای migration.
- ثبت اولین InstallationNode.
- راه‌اندازی سرویس Runtime و Sync Worker.
- تنظیم firewall و آدرس LAN.
- backup زمان‌بندی‌شده و رمزنگاری‌شده.
- health check و log قابل ارسال به پشتیبانی.
- به‌روزرسانی کنترل‌شده و بررسی سازگاری نسخه schema/API.
- restore آزمایشی و ثبت نتیجه.

به‌روزرسانی Cloud نباید Node آفلاین را ناگهان از کار بیندازد؛ نسخه پروتکل و API باید حداقل یک بازه سازگاری backward داشته باشند.

## 13. برنامه PoC پیش از migration واقعی

### PoC-A: Solo Runtime
- اجرای Next.js/API به‌عنوان سرویس محلی.
- PostgreSQL محلی.
- ثبت یک سفارش آزمایشی و خواندن آن بدون اینترنت.
- restart سیستم و بررسی ماندگاری داده.
- ثبت عملیات در زمان خاموش بودن Redis.

### PoC-B: LAN
- یک Runtime و DB روی سرور داخلی.
- دو کلاینت از طریق Wi-Fi/LAN.
- قطع WAN و ادامه عملیات از هر دو کلاینت.
- قطع یکی از کلاینت‌ها و اتصال مجدد.

### PoC-C: Sync
- Outbox و Inbox آزمایشی با event ساده.
- قطع ارتباط هنگام ارسال و ACK.
- retry و اثبات عدم اعمال دوباره.
- تغییر ترتیب پیام‌ها و کنترل aggregateVersion.
- payload ناسازگار و ثبت خطا به‌جای اعمال خاموش.

### معیار موفقیت
- هیچ داده commit‌شده‌ای با قطع اینترنت از بین نرود.
- عملیات محلی برای فروش نقدی بدون Redis و Cloud انجام شود.
- retry باعث اثر تجاری تکراری نشود.
- کلاینت‌ها به یک writer authority متصل باشند.
- Cloud-only به‌اشتباه Offline-First معرفی نشود.

## 14. موارد باز پیش از schema

1. تعیین سیستم‌عامل‌های هدف برای Solo و Edge.
2. benchmark مصرف RAM/CPU و فضای PostgreSQL.
3. تصمیم installer: Windows-first، Linux-first یا هر دو.
4. تصمیم TLS و certificate management برای LAN.
5. تعیین مالکیت Branch و Node در tenant model.
6. تعیین posting authority برای دفتر کل آفلاین.
7. تعیین حداکثر مدت آفلاین و expiry دسترسی‌ها.
8. تعیین سیاست دریافت سفارش آنلاین در زمان آفلاین بودن شعبه.
9. بررسی تمام عملیات مالی/موجودی برای اتمیک کردن Outbox.
10. تعیین retention، آرشیو و پاکسازی امن eventها.

## 15. گام اجرایی بعدی

1. ساخت PoC مستقل و غیرتولیدی Local Runtime با یک سفارش آزمایشی.
2. اثبات اجرای PostgreSQL و API در حالت بدون اینترنت.
3. تعریف event envelope و نمونه Outbox/Inbox در محیط آزمایشی.
4. آزمون retry، ACK گم‌شده و deduplication.
5. پس از موفقیت PoC، نوشتن ADRهای نهایی و سپس migration افزایشی.
6. بعد از تثبیت Sync، اتصال تدریجی Orders، Payments، Inventory و Accounting.

**جمع‌بندی:** ابتدا قابلیت اجرای محلی و دوام داده را اثبات می‌کنیم؛ سپس قرارداد Sync را می‌سازیم؛ بعد از آزمایش واقعی، schema و ماژول‌های تجاری را تغییر می‌دهیم. این ترتیب از ایجاد migrationهای زودهنگام و بدهی معماری جلوگیری می‌کند.
