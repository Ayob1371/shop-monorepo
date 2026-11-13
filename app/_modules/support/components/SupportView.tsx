'use client';

import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, Input, LanguageToggle, StarRating } from '@ui';
import { LogoutButton } from '@/app/_modules/auth';
import {
  createTicket,
  fetchMyTickets,
  rateTicket,
  replyTicket,
  STATUS_FA,
  type TicketView,
} from '../data/supportApi';
import styles from '../support.module.css';

/**
 * پشتیبانی مشتریان آرام — ثبت تیکت، پیگیری با شماره موبایل، گفتگو
 * و امتیازدهی به کیفیت حل. تجربه‌ای که رضایت را می‌سازد.
 */
export function SupportView() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);

  const [lookupPhone, setLookupPhone] = useState('');
  const [tickets, setTickets] = useState<TicketView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const cached = typeof window !== 'undefined' ? window.localStorage.getItem('aram_support_phone') : null;
    if (cached) {
      setLookupPhone(cached);
      fetchMyTickets(cached).then((rows) => {
        setTickets(rows);
        setLoaded(true);
      });
    }
  }, []);

  const loadTickets = useCallback(async (targetPhone: string) => {
    const rows = await fetchMyTickets(targetPhone);
    setTickets(rows);
    setLoaded(true);
    if (typeof window !== 'undefined') window.localStorage.setItem('aram_support_phone', targetPhone);
  }, []);

  const handleCreate = async () => {
    if (subject.trim().length < 2 || message.trim().length < 3) {
      setFormMsg('موضوع و متن پیام را کامل بنویسید');
      return;
    }
    setBusy(true);
    setFormMsg(null);
    try {
      const r = await createTicket({
        name: name.trim() || undefined,
        phone: /^09\d{9}$/.test(phone.trim()) ? phone.trim() : undefined,
        subject: subject.trim(),
        message: message.trim(),
        orderRef: orderRef.trim() || undefined,
      });
      setFormMsg(r.message);
      setSubject('');
      setMessage('');
      setOrderRef('');
      if (/^09\d{9}$/.test(phone.trim())) {
        setLookupPhone(phone.trim());
        await loadTickets(phone.trim());
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (ticketId: string) => {
    const body = replyDrafts[ticketId]?.trim();
    if (!body) return;
    const ok = await replyTicket(ticketId, body);
    setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
    if (ok) await loadTickets(lookupPhone);
  };

  const handleRate = async (ticketId: string, stars: number) => {
    const ok = await rateTicket(ticketId, stars);
    if (ok) await loadTickets(lookupPhone);
  };

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>پشتیبانی آرام</h1>
          <p className={styles.subtitle}>هر سؤال یا غریفی دارید، همین‌جا بگویید — سریع جواب می‌دهیم</p>
        </div>
        <LanguageToggle />
        <LogoutButton />
      </div>

      {/* فرم تیکت جدید */}
      <Card className={styles.formCard}>
        <h2>تیکت جدید</h2>
        <div className={styles.formGrid}>
          <Input label="نام شما" value={name} onChange={(e) => setName(e.target.value)} placeholder="اختیاری" />
          <Input label="شماره موبایل" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxxx" inputMode="numeric" dir="ltr" />
          <Input label="موضوع" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="مثلا تأخیر سفارش پیک" />
          <Input label="کد سفارش (اگر هست)" value={orderRef} onChange={(e) => setOrderRef(e.target.value)} placeholder="اختیاری" dir="ltr" />
        </div>
        <textarea
          className={styles.textarea}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          placeholder="شرح کامل برای رسیدگی سریع‌تر…"
        />
        {formMsg ? <p className={styles.formMsg}>{formMsg}</p> : null}
        <Button onClick={handleCreate} loading={busy}>ثبت تیکت</Button>
      </Card>

      {/* پیگیری */}
      <section className={styles.trackZone}>
        <h2 className={styles.sectionTitle}>پیگیری تیکت‌های من</h2>
        <div className={styles.trackBar}>
          <Input
            label="شماره موبایل ثبت‌شده"
            value={lookupPhone}
            onChange={(e) => setLookupPhone(e.target.value)}
            placeholder="09xxxxxxxxx"
            inputMode="numeric"
            dir="ltr"
          />
          <Button
            variant="secondary"
            onClick={() => /^09\d{9}$/.test(lookupPhone.trim()) && loadTickets(lookupPhone.trim())}
          >
            نمایش تیکت‌ها
          </Button>
        </div>

        {loaded && tickets.length === 0 ? (
          <p className={styles.empty}>تیکتی با این شماره پیدا نشد.</p>
        ) : null}

        <div className={styles.ticketList}>
          {tickets.map((t) => (
            <div key={t.id} className={styles.ticket}>
              <div className={styles.ticketHead}>
                <strong>{t.subject}</strong>
                <Badge
                  variant={t.status === 'RESOLVED' ? 'success' : t.status === 'IN_PROGRESS' ? 'info' : 'warning'}
                >
                  {STATUS_FA[t.status]}
                </Badge>
                <span className={styles.ticketTime}>{new Date(t.createdAtISO).toLocaleString('fa-IR')}</span>
              </div>
              <p className={styles.ticketMsg}>{t.message}</p>

              {t.replies.length > 0 ? (
                <div className={styles.thread}>
                  {t.replies.map((r) => (
                    <div key={r.id} className={r.author === 'STAFF' ? styles.replyStaff : styles.replyCustomer}>
                      <span className={styles.replyAuthor}>{r.author === 'STAFF' ? 'تیم آرام' : 'شما'}</span>
                      <p>{r.body}</p>
                      <time>{new Date(r.createdAtISO).toLocaleString('fa-IR')}</time>
                    </div>
                  ))}
                </div>
              ) : null}

              {t.status !== 'RESOLVED' ? (
                <div className={styles.replyBar}>
                  <input
                    className={styles.replyInput}
                    value={replyDrafts[t.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="پیام خود را بنویسید…"
                  />
                  <Button size="sm" variant="secondary" onClick={() => handleReply(t.id)}>ارسال</Button>
                </div>
              ) : (
                <div className={styles.rateZone}>
                  {t.rating ? (
                    <span className={styles.rated}>امتیاز شما ثبت شده: {t.rating.toLocaleString('fa-IR')} ★</span>
                  ) : (
                    <>
                      <span>کیفیت حل این تیکت:</span>
                      <StarRating value={0} onChange={(stars) => handleRate(t.id, stars)} size="md" />
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
