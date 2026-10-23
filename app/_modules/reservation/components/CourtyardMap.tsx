'use client';

import { DoorOpen, Music4, Star, Toilet, TreePine, Users, X } from 'lucide-react';
import { formatNumber, type Lang } from '@ui';
import type { MapLandmark, SpaceView } from '../data/spaces';
import { MAIN_LANDMARKS } from '../data/spaces';
import type { ReserveStrings } from '../lib/i18n';
import styles from './CourtyardMap.module.css';

interface CourtyardMapProps {
  spaces: SpaceView[];
  t: ReserveStrings;
  lang: Lang;
  selectedId?: string;
  /** refId → «برای ساعت HH:MM» — present = held. */
  heldIds: Record<string, string>;
  onSelect: (space: SpaceView) => void;
}

const KIND_CLASS: Record<SpaceView['kind'], string> = {
  gazebo: styles.uGazebo,
  'gazebo-open': styles.uOpen,
  glass: styles.uGlass,
  bed: styles.uBed,
};

/** The illustrated plan of the REAL grounds — main courtyard + upper
 *  glass courtyard, drawn from the owner's walkthrough. Pure CSS art on
 *  a fixed adobe palette (it depicts the building, not the theme). */
export function CourtyardMap({ spaces, t, lang, selectedId, heldIds, onSelect }: CourtyardMapProps) {
  const main = spaces.filter((space) => space.courtyard === 'main');
  const upper = spaces.filter((space) => space.courtyard === 'upper');
  const upperCount = formatNumber(6, lang === 'fa' ? 'fa-IR' : 'en-US');

  function labelOf(id: string): string {
    if (id.startsWith('bed-')) return id.slice(4);
    if (id.startsWith('gg')) return id.slice(2);
    if (id.startsWith('open-')) return lang === 'fa' ? `باز ${id.slice(5)}` : id.slice(5);
    return id.slice(1);
  }

  function renderUnit(space: SpaceView) {
    const held = heldIds[space.id];
    const selected = selectedId === space.id;
    const number = formatNumber(Number(labelOf(space.id).replace(/\D/g, '')), lang === 'fa' ? 'fa-IR' : 'en-US');
    return (
      <button
        key={space.id}
        type="button"
        disabled={held !== undefined}
        aria-label={`${lang === 'fa' ? space.nameFa : space.nameEn} · ${formatNumber(space.capacity, 'en-US')} ${t.capacityUnit}${held !== undefined ? ` · ${t.reservedBadge}` : ''}`}
        aria-pressed={selected}
        onClick={() => onSelect(space)}
        style={{ left: `${space.x}%`, top: `${space.y}%`, width: `${space.w}%`, height: `${space.h}%` }}
        className={[
          styles.unit,
          KIND_CLASS[space.kind],
          selected ? styles.unitSelected : '',
          held !== undefined ? styles.unitHeld : '',
        ].join(' ').trim()}
      >
        {space.kind === 'glass' ? (
          <span aria-hidden className={styles.unitNum}>❄</span>
        ) : (
          <span className={styles.unitNum} dir="ltr">{number}</span>
        )}
        <span className={styles.unitCap}>{formatNumber(space.capacity, lang === 'fa' ? 'fa-IR' : 'en-US')}{lang === 'fa' ? ' نفره' : 'p'}</span>
        {space.id === 'g3' && <span aria-hidden className={styles.lBadge}>L</span>}
        {space.id === 'g5' && <Star size={9} aria-hidden className={styles.starBadge} />}
        {held !== undefined && (
          <span aria-hidden className={styles.heldBadge}>
            <X size={11} className="text-ink-muted" />
          </span>
        )}
      </button>
    );
  }

  function renderLandmark(landmark: MapLandmark) {
    const cls = landmark.icon === 'wc' ? styles.lmWc : landmark.icon === 'entrance' ? styles.lmEntrance : styles.lmStage;
    const label = lang === 'fa' ? landmark.fa : landmark.en;
    return (
      <div
        key={landmark.id}
        aria-hidden
        style={{ left: `${landmark.x}%`, top: `${landmark.y}%`, width: `${landmark.w}%`, height: `${landmark.h}%` }}
        className={`${styles.landmark} ${cls}`}
      >
        {landmark.icon === 'wc' && <Toilet size={13} />}
        {landmark.icon === 'entrance' && <DoorOpen size={13} />}
        {landmark.icon === 'stage' && <Music4 size={13} />}
        <span className={styles.lmLabel}>{label}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── حیاط اصلی ── */}
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink">
          <TreePine size={14} aria-hidden className="text-brand" />
          {t.mainCourtyard}
        </h3>
        <div className={`${styles.panel} ${styles.canvas}`}>
          {/* decor: two pomegranate trees + string lights */}
          <span aria-hidden className={styles.tree} style={{ left: '4%', top: '62%', width: '9%', aspectRatio: '1' }} />
          <span aria-hidden className={styles.tree} style={{ left: '60%', top: '70%', width: '7%', aspectRatio: '1' }} />
          <span aria-hidden className={styles.string} style={{ left: '10%', top: '33%', width: '55%', height: '26%' }} />
          <span aria-hidden className={styles.string} style={{ left: '30%', top: '6%', width: '42%', height: '20%' }} />
          {MAIN_LANDMARKS.map(renderLandmark)}
          {main.map(renderUnit)}
        </div>
      </section>

      {/* ── پله‌ها ── */}
      <div className={styles.steps} aria-hidden>
        <div className={styles.stepBox}>
          <span className={styles.stepTread} />
          <span className={styles.stepTread} />
        </div>
        <span className="text-[10.5px] font-bold">{t.stepsBadge} → {t.upperCourtyard}</span>
      </div>

      {/* ── حیاط دوم ── */}
      <section>
        <h3 className="mb-2 flex items-center justify-between text-sm font-bold text-ink">
          <span className="flex items-center gap-1.5">
            <Music4 size={14} aria-hidden className="text-brand" />
            {t.upperCourtyard}
          </span>
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">
            {t.stepsBadge} · <span dir="ltr">{upperCount}</span> {lang === 'fa' ? 'کابین شیشه‌ای' : 'glass cabins'}
          </span>
        </h3>
        <div className={`${styles.panel} ${styles.panelUpper} ${styles.canvas} ${styles.canvasUpper}`}>
          <span aria-hidden className={styles.string} style={{ left: '16%', top: '40%', width: '66%', height: '18%' }} />
          {upper.map(renderUnit)}
        </div>
      </section>

      {/* ── راهنمای رنگ‌ها ── */}
      <div className={styles.legend}>
        <span className={styles.legendChip}><i aria-hidden className={`${styles.legendSwatch} ${styles.swGazebo}`} />{t.legendRoofed}</span>
        <span className={styles.legendChip}><i aria-hidden className={`${styles.legendSwatch} ${styles.swOpen}`} />{t.legendOpen}</span>
        <span className={styles.legendChip}><i aria-hidden className={`${styles.legendSwatch} ${styles.swGlass}`} />{t.legendGlass}</span>
        <span className={styles.legendChip}><i aria-hidden className={`${styles.legendSwatch} ${styles.swBed}`} />{t.legendBed}</span>
        <span className={styles.legendChip}><Users size={11} aria-hidden />{t.mapHint}</span>
      </div>
    </div>
  );
}
