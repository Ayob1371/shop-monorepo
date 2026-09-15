'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { SLIDES, AUTOPLAY_MS, type HeroSlide } from '../data/slides';
import { toFa } from '../../shared/lib/format';

const plateAnim = {
  initial: { scale: 0.5, rotate: -140, opacity: 0 },
  animate: { scale: 1, rotate: 0, opacity: 1 },
  exit: { scale: 0.5, rotate: 140, opacity: 0 },
  transition: { type: 'spring' as const, stiffness: 110, damping: 15 },
};

const textAnim = {
  hidden: { opacity: 0, y: 28 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.18 + i * 0.13, duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
  }),
  exit: { opacity: 0, y: -18, transition: { duration: 0.22 } },
};

export default function HeroSlider() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const go = useCallback((next: number) => {
    setIndex(((next % SLIDES.length) + SLIDES.length) % SLIDES.length);
  }, []);

  // پخش خودکار — با هاور متوقف می‌شود
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % SLIDES.length), AUTOPLAY_MS);
    return () => clearInterval(t);
  }, [paused]);

  // پشتیبانی کیبورد
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(index + 1);
      if (e.key === 'ArrowRight') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go]);

  const slide: HeroSlide = SLIDES[index];

  return (
    <motion.section
      dir="rtl"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      animate={{ backgroundColor: slide.theme.bg }}
      transition={{ duration: 0.8, ease: 'easeInOut' }}
      className="relative flex min-h-screen flex-col overflow-hidden"
    >
      {/* هاله‌ی نور هم‌رنگ غذا */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`glow-${slide.id}`}
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 0.35, scale: 1 }}
          exit={{ opacity: 0, scale: 1.2 }}
          transition={{ duration: 0.9 }}
          className="pointer-events-none absolute left-1/2 top-1/2 h-[70vmin] w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
          style={{ background: `radial-gradient(circle, ${slide.theme.accent}, transparent 70%)` }}
        />
      </AnimatePresence>

      <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:gap-4">
        {/* متن */}
        <div className="order-2 text-center lg:order-1 lg:text-right">
          <AnimatePresence mode="wait">
            <motion.div key={slide.id}>
              <motion.span
                variants={textAnim} custom={0} initial="hidden" animate="show" exit="exit"
                className="inline-block rounded-full px-4 py-1.5 text-sm font-medium"
                style={{ color: slide.theme.accent, border: `1px solid ${slide.theme.accent}55` }}
              >
                ✦ پیشنهاد سرآشپز
              </motion.span>

              <motion.h1
                variants={textAnim} custom={1} initial="hidden" animate="show" exit="exit"
                className="mt-5 text-5xl font-black leading-tight lg:text-7xl"
                style={{ color: slide.theme.text }}
              >
                {slide.name}
              </motion.h1>

              <motion.p
                variants={textAnim} custom={2} initial="hidden" animate="show" exit="exit"
                className="mx-auto mt-5 max-w-md text-base leading-8 lg:mx-0 lg:text-lg"
                style={{ color: slide.theme.sub }}
              >
                {slide.description}
              </motion.p>

              <motion.div
                variants={textAnim} custom={3} initial="hidden" animate="show" exit="exit"
                className="mt-8 flex items-center justify-center gap-6 lg:justify-start"
              >
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold" style={{ color: slide.theme.accent }}>
                    {toFa(slide.price)}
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
          </AnimatePresence>
        </div>

        {/* قاب دایره‌ای */}
        <div className="relative order-1 flex items-center justify-center lg:order-2">
          <div className="relative h-[78vmin] max-h-[560px] w-[78vmin] max-w-[560px]">
            <AnimatePresence mode="popLayout">
              <motion.div key={slide.id} {...plateAnim} className="absolute inset-0">
                <div
                  className="absolute inset-0 rounded-full"
                  style={{ boxShadow: `0 0 90px ${slide.theme.accent}44, inset 0 0 0 6px ${slide.theme.accent}33` }}
                />
                <motion.div
                  animate={{ y: [0, -14, 0] }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative h-full w-full overflow-hidden rounded-full"
                >
                  <Image
                    src={slide.image}
                    alt={slide.name}
                    fill
                    priority={index === 0}
                    sizes="(max-width: 1024px) 78vmin, 560px"
                    className="object-cover"
                  />
                </motion.div>
              </motion.div>
            </AnimatePresence>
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
              className="relative h-16 w-16 overflow-hidden rounded-full transition-transform duration-300 sm:h-20 sm:w-20"
              style={{
                outline: i === index ? `3px solid ${s.theme.accent}` : '3px solid transparent',
                outlineOffset: '3px',
                transform: i === index ? 'scale(1.1)' : 'scale(0.85)',
                opacity: i === index ? 1 : 0.55,
              }}
            >
              <Image src={s.image} alt="" fill sizes="80px" className="object-cover" />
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
    </motion.section>
  );
}
