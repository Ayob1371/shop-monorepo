'use client';

/**
 * «دیدگاه مشتریان» — دادهٔ نمایشی برای معرفی نمونه‌کار (استاتیک).
 * در نسخهٔ واقعی، این بخش از ماژول نظرات (Review) با امتیاز واقعی مهمان‌ها پر می‌شود.
 */
const TESTIMONIALS = [
  { name: 'مریم ک.', rating: 5, text: 'طعم قلیه ماهی واقعاً یادگار بندر بود؛ آلاچیق‌های حیاط هم فوق‌العاده.' },
  { name: 'علی ر.', rating: 5, text: 'رزرو تخت ساحلی با چند کلیک انجام شد؛ شب با موسیقی زنده عالی گذشت.' },
  { name: 'سارا م.', rating: 4, text: 'سفارش سریع رسید و ردیابی لحظه‌ای سفارش خیلی جالب بود.' },
  { name: 'حسین ن.', rating: 5, text: 'میرزا قاسمی‌شان بی‌نظیر است؛ پرسنل هم بسیار مؤدب.' },
  { name: 'زهرا ص.', rating: 5, text: 'برای مهمانی خانوادگی آلاچیق شیشه‌ای گرفتیم؛ نمای شبانهٔ حیاط خیره‌کننده بود.' },
  { name: 'نگار ت.', rating: 4, text: 'شله‌زارد پایان‌بندی خوبی برای شام بود؛ چای آتشی هم امتیاز ویژه دارد.' },
];

function Stars({ rating }: { rating: number }) {
  return (
    <div aria-label={`امتیاز ${rating} از ۵`} className="text-sm tracking-wide text-warning">
      {'★'.repeat(rating)}
      <span className="text-ink-muted/40">{'★'.repeat(5 - rating)}</span>
    </div>
  );
}

export function TestimonialsSection() {
  return (
    <section aria-label="دیدگاه مشتریان" className="mt-12">
      <h2 className="text-center text-lg font-bold text-ink">دیدگاه مشتریان ما</h2>
      <p className="mt-1 text-center text-xs text-ink-muted">روایتی از تجربهٔ مهمانان رستوران آرام</p>
      <div className="mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TESTIMONIALS.map((review) => (
          <figure
            key={review.name}
            className="w-64 shrink-0 snap-start rounded-2xl border border-line bg-card p-4 shadow-sm"
          >
            <Stars rating={review.rating} />
            <blockquote className="mt-2 text-sm leading-6 text-ink">{review.text}</blockquote>
            <figcaption className="mt-3 text-xs font-bold text-ink-muted">{review.name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
