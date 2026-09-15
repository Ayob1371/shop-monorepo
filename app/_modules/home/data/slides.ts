// داده‌ی Hero Slider — عکس‌ها: public/hero/dish-1.jpg تا dish-3.jpg
// (سه ظحمت ایرانی: ترکی مخصوص، برگ، کوبیده)
export interface HeroSlide {
  id: number;
  name: string;
  description: string;
  price: number;
  image: string;
  theme: { bg: string; text: string; sub: string; accent: string };
}

export const SLIDES: HeroSlide[] = [
  {
    id: 1,
    name: 'کباب ترکی مخصوص',
    description:
      'ترکیب بی‌نظیر کباب کوبیده و جوجه‌کباب زعفرانی با برنج ایرانی و گوجه کبابی — سلطان سفره‌های ایرانی.',
    price: 285000,
    image: '/hero/dish-1.jpg',
    theme: { bg: '#1F130C', text: '#FAF3EA', sub: '#C9B8A6', accent: '#F0A04B' },
  },
  {
    id: 2,
    name: 'کباب برگِ اعلا',
    description:
      'برش‌های نازک و لطیف برگ ممتاز با زعفران اصیل، برنج دم‌کشیده و گوجه آتشین — انتخاب اهل ذوق.',
    price: 420000,
    image: '/hero/dish-2.jpg',
    theme: { bg: '#33200F', text: '#FFF6EC', sub: '#D8B99C', accent: '#E8834E' },
  },
  {
    id: 3,
    name: 'کباب کوبیده سنتی',
    description:
      'کوبیده‌ی آبدار با ادویه‌ی مخفی سرآشپز، کره‌ی محلی روی برنج داغ و سبزی خوردن تازه — طعم خانه.',
    price: 198000,
    image: '/hero/dish-3.jpg',
    theme: { bg: '#F6EEDF', text: '#33241A', sub: '#8A7563', accent: '#C96F2E' },
  },
];

export const AUTOPLAY_MS = 6000;
