/**
 * The reservation-side view of the REAL Aram grounds, mapped from the
 * owner's on-site walkthrough. Every `id` IS the canonical refId of the
 * dine-in registry (single source of the physical space).
 *
 * Geometry: x/y/w/h are PERCENT boxes inside the courtyard's own canvas
 * (direction-proof, like the old plan — but now real architecture).
 * Photos default to the generated courtyard collection; the admin
 * panel (پنل مدیریت → فضاها) overrides photos/descriptions/capacity
 * through `spaces.*` procedures — DB rows win over these defaults.
 */

export type SpaceKind = 'gazebo' | 'gazebo-open' | 'glass' | 'bed';
export type CourtyardId = 'main' | 'upper';

export interface SpaceView {
  /** Canonical refId — g1, gg6, bed-1, open-2 … */
  id: string;
  kind: SpaceKind;
  nameFa: string;
  nameEn: string;
  capacity: number;
  courtyard: CourtyardId;
  /** Box on the courtyard canvas, percent of canvas size. */
  x: number;
  y: number;
  w: number;
  h: number;
  descFa: string;
  descEn: string;
  /** Photo URLs — first one is the cover. */
  photos: string[];
  amenityFa: string[];
  amenityEn: string[];
}

const P = '/spaces';
const ALL: string[] = [`${P}/courtyard.png`];

const GAZEBO_AMENITIES_FA = ['دیوار کاه‌گلی', 'سقف چوبی مسقف', 'درب و پنجره فلزی', 'چای آتشی'];
const GAZEBO_AMENITIES_EN = ['Mud-straw walls', 'Wooden roofed ceiling', 'Metal door & windows', 'Fire-brewed tea'];
const GLASS_AMENITIES_FA = ['دیوارهای شیشه‌ای', 'دید کامل حیاط', 'دو پله بالاتر', 'رشته‌چراغ گرم'];
const GLASS_AMENITIES_EN = ['Glass walls', 'Full courtyard view', 'Two steps up', 'Warm fairy lights'];
const BED_AMENITIES_FA = ['کنار صحنهٔ موسیقی', 'جلیم و بالش سنتی', 'سینی چای برنجی'];
const BED_AMENITIES_EN = ['By the music stage', 'Kilim & traditional cushions', 'Brass tea tray'];
const OPEN_AMENITIES_FA = ['رو به حیاط', 'هوای آزاد', 'پرگولای چوبی'];
const OPEN_AMENITIES_EN = ['Facing the courtyard', 'Open air', 'Wooden pergola'];

export const SPACES: SpaceView[] = [
  // ── حیاط اصلی — زنجیرهٔ دیوار شرقی (دست راستِ ورودی) ──
  {
    id: 'open-1', kind: 'gazebo-open', nameFa: 'آلاچیق باز ۱', nameEn: 'Open Gazebo 1',
    capacity: 4, courtyard: 'main', x: 78, y: 58, w: 20, h: 16,
    descFa: 'اولین آلاچیقِ باز، بلافاصله بعد از سرویس بهداشتی؛ رو به حیاط با پرگولای چوبی و هوای آزاد — برای چای و گپ‌های کوتاه عالی است.',
    descEn: 'The first open gazebo right past the restrooms, facing the courtyard under a wooden pergola — perfect for tea and short visits.',
    photos: [`${P}/gazebo-open.png`, ...ALL], amenityFa: OPEN_AMENITIES_FA, amenityEn: OPEN_AMENITIES_EN,
  },
  {
    id: 'open-2', kind: 'gazebo-open', nameFa: 'آلاچیق باز ۲', nameEn: 'Open Gazebo 2',
    capacity: 4, courtyard: 'main', x: 78, y: 40, w: 20, h: 16,
    descFa: 'دومین آلاچیق باز رو به حیاط؛ صندلی‌های نرم و دید کامل به ردپای نورهای حیاط. جای دوستانه‌ای برای چهار نفره‌ها.',
    descEn: 'The second open gazebo facing the courtyard; soft seating and a full view of the courtyard lights. A friendly spot for four.',
    photos: [`${P}/gazebo-open.png`, ...ALL], amenityFa: OPEN_AMENITIES_FA, amenityEn: OPEN_AMENITIES_EN,
  },
  {
    id: 'g1', kind: 'gazebo', nameFa: 'آلاچیق ۱', nameEn: 'Gazebo 1',
    capacity: 6, courtyard: 'main', x: 78, y: 22, w: 20, h: 16,
    descFa: 'نخستین آلاچیق مسقفِ کاه‌گلی؛ سقف چوبی تخت، درب و پنجره‌های فلزی و نسیمی که از حیاط می‌آید. برای شام خانوادگی دنج است.',
    descEn: 'The first roofed mud-straw gazebo; flat wooden ceiling, metal door and windows, and a breeze drifting from the courtyard.',
    photos: [`${P}/gazebo-1.png`, ...ALL], amenityFa: GAZEBO_AMENITIES_FA, amenityEn: GAZEBO_AMENITIES_EN,
  },
  {
    id: 'g2', kind: 'gazebo', nameFa: 'آلاچیق ۲', nameEn: 'Gazebo 2',
    capacity: 6, courtyard: 'main', x: 78, y: 4, w: 20, h: 16,
    descFa: 'آلاچیق مسقف کنار گوشهٔ حیاط؛ رشته‌چراغ‌های گرم روی تیرهای چوبی و فضایی صمیمی برای شش نفر.',
    descEn: 'A roofed gazebo by the courtyard corner; warm string lights over wooden beams and an intimate space for six.',
    photos: [`${P}/gazebo-2.png`, ...ALL], amenityFa: GAZEBO_AMENITIES_FA, amenityEn: GAZEBO_AMENITIES_EN,
  },
  {
    id: 'g3', kind: 'gazebo', nameFa: 'آلاچیق ۳ (ال)', nameEn: 'Gazebo 3 (L-shape)',
    capacity: 8, courtyard: 'main', x: 56, y: 4, w: 20, h: 16,
    descFa: 'آلاچیق ویژهٔ ال‌شکل، چسبیده به آلاچیق ۲ و رو به درب ورودی؛ دو گوشهٔ نشیمن جدا و سقف چوبی بلند — محبوب‌ترین جای دورهمی‌های بزرگ.',
    descEn: 'The signature L-shaped gazebo attached to Gazebo 2, facing the entrance; two seating corners and a tall wooden ceiling.',
    photos: [`${P}/gazebo-3.png`, ...ALL], amenityFa: [...GAZEBO_AMENITIES_FA, 'دو گوشهٔ نشیمن'], amenityEn: [...GAZEBO_AMENITIES_EN, 'Two seating corners'],
  },
  {
    id: 'g4', kind: 'gazebo', nameFa: 'آلاچیق ۴', nameEn: 'Gazebo 4',
    capacity: 6, courtyard: 'main', x: 34, y: 4, w: 20, h: 16,
    descFa: 'اولین آلاچیقِ ردیفِ شمالی، چسبیده به آلاچیق ۳؛ گلدان‌های سبز و نور رشته‌ای گرم، رو به قلب حیاط.',
    descEn: 'The first gazebo of the north row, attached to Gazebo 3; green planters and warm string lights facing the heart of the yard.',
    photos: [`${P}/gazebo-4.png`, ...ALL], amenityFa: GAZEBO_AMENITIES_FA, amenityEn: GAZEBO_AMENITIES_EN,
  },
  {
    id: 'g5', kind: 'gazebo', nameFa: 'آلاچیق ۵', nameEn: 'Gazebo 5',
    capacity: 6, courtyard: 'main', x: 12, y: 4, w: 20, h: 16,
    descFa: 'آخرین آلاچیق مسقف، چسبیده به ۴ و دقیقاً کنار جایگاه گروه نوازندگی — نزدیک‌ترین جای نشسته به موسیقی زنده!',
    descEn: 'The last roofed gazebo, attached to Gazebo 4 and right beside the band stage — the closest seat to the live music!',
    photos: [`${P}/gazebo-4.png`, `${P}/stage.png`, ...ALL], amenityFa: [...GAZEBO_AMENITIES_FA, 'کنار صحنه'], amenityEn: [...GAZEBO_AMENITIES_EN, 'Next to the stage'],
  },

  // ── حیاط اصلی — تخت‌ها رو به صحنه ──
  {
    id: 'bed-1', kind: 'bed', nameFa: 'تخت ۱', nameEn: 'Bed 1',
    capacity: 4, courtyard: 'main', x: 14, y: 38, w: 18, h: 18,
    descFa: 'تخت سنتی روبروی جایگاه گروه؛ جلیم سرخ، بالش‌های دوزی‌شده و سینی چای برنجی — تجربهٔ کلاسیک آرام.',
    descEn: 'A traditional daybed right opposite the band stage; red kilim, embroidered cushions and a brass tea tray.',
    photos: [`${P}/bed.png`, ...ALL], amenityFa: BED_AMENITIES_FA, amenityEn: BED_AMENITIES_EN,
  },
  {
    id: 'bed-2', kind: 'bed', nameFa: 'تخت ۲', nameEn: 'Bed 2',
    capacity: 4, courtyard: 'main', x: 36, y: 38, w: 18, h: 18,
    descFa: 'کنار تخت ۱ به سمت راست؛ همان دیدِ صحنه با کمی فاصله‌ی بیشتر — برای چهارسفره‌هایی که گپ می‌زنند.',
    descEn: 'Next to Bed 1 on its right; the same stage view with a little more distance — great for chatting foursomes.',
    photos: [`${P}/bed.png`, ...ALL], amenityFa: BED_AMENITIES_FA, amenityEn: BED_AMENITIES_EN,
  },
  {
    id: 'bed-3', kind: 'bed', nameFa: 'تخت ۳', nameEn: 'Bed 3',
    capacity: 6, courtyard: 'main', x: 14, y: 60, w: 18, h: 18,
    descFa: 'پشت تخت ۱، موازی با آن؛ آرام‌تر و خلوت‌تر با همان حال‌وهوای حیاط — برای شش نفره‌ها.',
    descEn: 'Behind Bed 1, parallel to it; quieter and more private with the same courtyard vibe — for six.',
    photos: [`${P}/bed.png`, ...ALL], amenityFa: BED_AMENITIES_FA, amenityEn: BED_AMENITIES_EN,
  },
  {
    id: 'bed-4', kind: 'bed', nameFa: 'تخت ۴', nameEn: 'Bed 4',
    capacity: 6, courtyard: 'main', x: 36, y: 60, w: 18, h: 18,
    descFa: 'پشت تخت ۲، موازی با آن؛ دید باز به کل حیاط و نورهای رشته‌ای — جای محبوب خانواده‌ها.',
    descEn: 'Behind Bed 2, parallel to it; an open view across the courtyard and the string lights — a family favourite.',
    photos: [`${P}/bed.png`, ...ALL], amenityFa: BED_AMENITIES_FA, amenityEn: BED_AMENITIES_EN,
  },

  // ── حیاط دوم — آلاچیق‌های شیشه‌ای، دو پله بالاتر ──
  {
    id: 'gg6', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۶', nameEn: 'Glass Gazebo 6',
    capacity: 4, courtyard: 'upper', x: 52, y: 4, w: 44, h: 28,
    descFa: 'اولین کابین شیشه‌ای ردیف راستِ حیاط دوم؛ دیوارهای شیشه‌ای با قاب فلزی، دو پله بالاتر از حیاط اصلی با دید کامل.',
    descEn: 'The first glass cabin on the upper courtyard\'s right row; glass walls in metal frames, two steps above the main yard.',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
  {
    id: 'gg7', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۷', nameEn: 'Glass Gazebo 7',
    capacity: 4, courtyard: 'upper', x: 52, y: 36, w: 44, h: 28,
    descFa: 'کابین شیشه‌ای وسط ردیف راست؛ غروب‌ها نور طلایی داخل شیشه‌ها می‌نشیند — بهترین جای عکس گرفتن!',
    descEn: 'The middle glass cabin of the right row; at sunset the golden light settles inside the glass — the best photo spot!',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
  {
    id: 'gg8', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۸', nameEn: 'Glass Gazebo 8',
    capacity: 4, courtyard: 'upper', x: 52, y: 68, w: 44, h: 28,
    descFa: 'آخرین کابین شیشه‌ای ردیف راست؛ دنج و کم‌گذر، رو به آلاچیق‌های ۹ و ۱۰.',
    descEn: 'The last glass cabin of the right row; cozy and quiet, facing Glass Gazebos 9 and 10.',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
  {
    id: 'gg9', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۹', nameEn: 'Glass Gazebo 9',
    capacity: 4, courtyard: 'upper', x: 4, y: 4, w: 44, h: 28,
    descFa: 'اولین کابین شیشه‌ای ردیف چپ، روبروی آلاچیق ۶؛ با چراغ‌های رشته‌ای گرم و نشیمن نرم.',
    descEn: 'The first glass cabin of the left row, facing Glass Gazebo 6; warm fairy lights and soft seating.',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
  {
    id: 'gg10', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۱۰', nameEn: 'Glass Gazebo 10',
    capacity: 4, courtyard: 'upper', x: 4, y: 36, w: 44, h: 28,
    descFa: 'کابین شیشه‌ای وسط ردیف چپ، روبروی آلاچیق ۷؛ صمیمی و روشن، مناسب شب‌های خنک.',
    descEn: 'The middle glass cabin of the left row, facing Glass Gazebo 7; intimate and bright, lovely on cool nights.',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
  {
    id: 'gg11', kind: 'glass', nameFa: 'آلاچیق شیشه‌ای ۱۱', nameEn: 'Glass Gazebo 11',
    capacity: 4, courtyard: 'upper', x: 4, y: 68, w: 44, h: 28,
    descFa: 'آخرین کابین شیشه‌ای، روبروی آلاچیق ۸؛ خلوت‌ترین گوشهٔ حیاط دوم برای مهمان‌های خاص.',
    descEn: 'The last glass cabin, facing Glass Gazebo 8; the quietest corner of the upper yard for special guests.',
    photos: [`${P}/gazebo-glass.png`, ...ALL], amenityFa: GLASS_AMENITIES_FA, amenityEn: GLASS_AMENITIES_EN,
  },
];

/** Non-bookable landmarks drawn on the main-courtyard canvas. */
export interface MapLandmark {
  id: string;
  fa: string;
  en: string;
  x: number;
  y: number;
  w: number;
  h: number;
  icon: 'wc' | 'entrance' | 'stage';
}

export const MAIN_LANDMARKS: MapLandmark[] = [
  { id: 'wc', fa: 'سرویس بهداشتی', en: 'Restroom', x: 78, y: 80, w: 20, h: 16, icon: 'wc' },
  { id: 'entrance', fa: 'درب ورودی', en: 'Entrance', x: 30, y: 84, w: 26, h: 14, icon: 'entrance' },
  { id: 'stage', fa: 'جایگاه موسیقی', en: 'Music stage', x: 2, y: 4, w: 8, h: 16, icon: 'stage' },
];

/** DB rows override these defaults; geometry always stays local. */
export function spaceById(id: string): SpaceView | undefined {
  return SPACES.find((space) => space.id === id);
}

/** DEMO slots — the admin schedule replaces these after the melt. */
export const TIME_SLOTS: readonly string[] = ['19:00', '20:30', '22:00'] as const;
