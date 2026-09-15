'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { SLIDES, AUTOPLAY_MS, type HeroSlide } from '../data/slides';
import { toFa } from '../../shared/lib/format';

const textAnim = {
  hidden: { opacity: 0, y: 28 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.18 + i * 0.13, duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

export default function HeroSlider() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const go = useCallback((next: number) => {
    setIndex(((next % SLIDES.length) + SLIDES.length) % SLIDES.length);
  }, []);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % SLIDES.length), AUTOPLAY_MS);
    return () => clearInterval(t);
  }, [paused]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(index + 1);
      if (e.key === 'ArrowRight') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go]);

  const slide: HeroSlide = SLIDES[index];
  const faPrice = slide.price.toLocaleString('fa-IR');

  return (
    <section
      dir="rtl"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative flex min-h-screen flex-col overflow-hidden"
      style={{ backgroundColor: slide.theme.bg, transition: 'background-color 0.8s ease-in-out' }}
    >
      {/* هاله‌ی نور */}
      <div
        className="pointer-events-none absolute rounded-full blur-3xl"
        style={{
          width: '70vmin', height: '70vmin',
          left: '50%', top: '45%', transform: 'translate(-50%, -50%)',
          background: `radial-gradient(circle, ${slide.theme.accent}, transparent 70%)`,
          opacity: 0.35,
          transition: 'background 0.9s',
        }}
      />

      <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:gap-4">
        {/* متن */}
        <div className="order-2 text-center lg:order-1 lg:text-right">
          <motion.div key={`txt-${slide.id}`} initial="hidden" animate="show" exit="hidden" variants={{}}>
            <motion.span
              variants={textAnim} custom={0} initial="hidden" animate="show"
              className="inline-block rounded-full px-4 py-1.5 text-sm font-medium"
              style={{ color: slide.theme.accent, border: `1px solid ${slide.theme.accent}55` }}
            >
              ✦ پیشنهاد سرآشپز
            </motion.span>
            <motion.h1
              variants={textAnim} custom={1} initial="hidden" animate="show"
              className="mt-5 text-5xl font-black leading-tight lg:text-7xl"
              style={{ color: slide.theme.text }}
            >
              {slide.name}
            </motion.h1>
            <motion.p
              variants={textAnim} custom={2} initial="hidden" animate="show"
              className="mx-auto mt-5 max-w-md text-base leading-8 lg:mx-0 lg:text-lg"
              style={{ color: slide.theme.sub }}
            >
              {slide.description}
            </motion.p>
            <motion.div
              variants={textAnim} custom={3} initial="hidden" animate="show"
              className="mt-8 flex items-center justify-center gap-6 lg:justify-start"
            >
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-extrabold" style={{ color: slide.theme.accent }}>
                  {faPrice}
                </span>
                <span className="text-sm" style={{ color: slide.theme.sub }}>تومان</span>
              </div>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="rounded-2xl px-8 py-3.5 text-lg font-bold shadow-lg"
                style={{ backgroundColor: slide.theme.accent, color: slide.theme.bg }}
              >
                افزودن به سبد خرید 🛒
              </motion.button>
            </motion.div>
          </motion.div>
        </div>

        {/* بشقاب — همیشه در DOM، remount با key */}
        <div className="relative order-1 flex items-center justify-center lg:order-2">
          <div
            className="relative"
            style={{ width: 'min(78vmin, 560px)', height: 'min(78vmin, 560px)' }}
          >
            {/* حلقه‌ی نور — لایه‌ی مستقل */}
            <div
              className="absolute inset-0 rounded-full"
              style={{ boxShadow: `0 0 90px ${slide.theme.accent}44, inset 0 0 0 6px ${slide.theme.accent}33`, transition: 'box-shadow 0.9s' }}
            />
            <motion.div
              key={`plate-${slide.id}`}
              initial={{ scale: 0.5, rotate: -140, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 110, damping: 15 }}
              className="absolute inset-0"
            >
              <motion.div
                animate={{ y: [0, -14, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                className="h-full w-full overflow-hidden rounded-full"
              >
                <Image
                  src={slide.image}
                  alt={slide.name}
                  width={900}
                  height={900}
                  priority={index === 0}
                  className="h-full w-full object-cover"
                />
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* ناوبری */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 pb-10">
        <div className="flex items-center gap-4">
          {SLIDES.map((s, i) => (
            <button
              key={s.id}
              onClick={() => go(i)}
              aria-label={`نمایش ${s.name}`}
              className="relative overflow-hidden rounded-full transition-transform duration-300"
              style={{
                width: i === index ? 80 : 64,
                height: i === index ? 80 : 64,
                outline: i === index ? `3px solid ${s.theme.accent}` : '3px solid transparent',
                outlineOffset: '3px',
                opacity: i === index ? 1 : 0.55,
              }}
            >
              <Image src={s.image} alt="" width={80} height={80} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>

        <div className="flex flex-col items-end gap-3">
          <span className="text-lg font-bold" style={{ color: slide.theme.sub }}>
            {toFa(index + 1)} / {toFa(SLIDES.length)}
          </span>
          <div className="h-1.5 w-36 overflow-hidden rounded-full" style={{ background: `${slide.theme.sub}33` }}>
            {!paused && (
              <motion.div
                key={slide.id}
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: AUTOPLAY_MS / 1000, ease: 'linear' }}
                className="h-full rounded-full"
                style={{ backgroundColor: slide.theme.accent }}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
