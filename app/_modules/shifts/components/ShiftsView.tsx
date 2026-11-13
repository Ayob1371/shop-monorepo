'use client';

import { useEffect, useState } from 'react';
import type { ShiftClosePreviewContract } from '@contracts';
import { cx, formatPrice, LanguageToggle, LiveClock, useLang } from '@ui';
import { closeShift, openShift, previewClose, seedDemoShifts } from '../data/shifts';
import { useShifts } from '../hooks/useShifts';
import { getShiftStrings } from '../lib/i18n';
import { ShiftHero } from './ShiftHero';
import { ShiftHistoryCard } from './ShiftHistoryCard';
import styles from './shifts.module.css';
import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';

/** Local close-flow phases: hero → count the drawer → reconciliation preview. */
type ClosePhase = 'idle' | 'counting' | 'preview';

/**
 * The cashier shift surface, three mutually exclusive states: an open
 * form when no shift is running, the live hero (or the close flow on
 * top of it), and the history list beneath everything. The close flow
 * is two-phase BY DESIGN — the reconciliation preview mirrors the exact
 * math of ShiftService.closeShift so a discrepancy is never a surprise
 * after commit.
 */
export function ShiftsView() {
  const { lang } = useLang();
  const strings = getShiftStrings(lang);
  const state = useShifts();
  const [floatInput, setFloatInput] = useState('');
  const [countedInput, setCountedInput] = useState('');
  const [closePhase, setClosePhase] = useState<ClosePhase>('idle');
  const [preview, setPreview] = useState<ShiftClosePreviewContract | null>(null);

  useEffect(() => {
    seedDemoShifts();
  }, []);

  const open = state.shifts.find((shift) => shift.status === 'OPEN');
  const history = state.shifts.filter((shift) => shift.status === 'CLOSED');

  const floatParsed = Number(floatInput);
  const floatValid = floatInput !== '' && Number.isFinite(floatParsed) && floatParsed >= 0;
  const countedParsed = Number(countedInput);
  const countedValid =
    countedInput !== '' && Number.isFinite(countedParsed) && countedParsed >= 0;

  const beginClose = () => {
    setCountedInput('');
    setClosePhase('counting');
  };
  const showPreview = () => {
    if (!countedValid) return;
    setPreview(previewClose(countedParsed));
    setClosePhase('preview');
  };
  const confirmClose = () => {
    if (preview === null) return;
    closeShift(preview.countedCash);
    setPreview(null);
    setCountedInput('');
    setClosePhase('idle');
  };

  const disc = preview?.discrepancy ?? 0;
  const discClass =
    disc > 0.01 ? styles.discOver : disc < -0.01 ? styles.discShort : styles.discZero;
  const discText =
    disc > 0.01
      ? strings.close.over(formatPrice(disc))
      : disc < -0.01
        ? strings.close.short(formatPrice(-disc))
        : strings.close.clean;

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>{strings.title}</h1>
          <p className={styles.subtitle}>{strings.subtitle}</p>
        </div>
        <div className={styles.toolbarActions}>
          <LiveClock />
          <LanguageToggle />
          <LogoutButton />
        </div>
      </div>

      {open === undefined ? (
        <section className={styles.formCard}>
          <h2 className={styles.formHeading}>{strings.openForm.heading}</h2>
          <label className={styles.fieldLabel} htmlFor="opening-float">
            {strings.openForm.floatLabel}
          </label>
          <input
            id="opening-float"
            className={styles.numberInput}
            inputMode="numeric"
            autoComplete="off"
            value={floatInput}
            placeholder="0"
            onChange={(event) => setFloatInput(event.target.value)}
          />
          <p className={styles.fieldHint}>{strings.openForm.floatHint}</p>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={!floatValid}
            onClick={() => {
              openShift(floatParsed);
              setFloatInput('');
            }}
          >
            {strings.openForm.start}
          </button>
        </section>
      ) : closePhase === 'idle' ? (
        <ShiftHero shift={open} summary={state.summary} onBeginClose={beginClose} />
      ) : (
        <section className={styles.closeCard}>
          {closePhase === 'counting' ? (
            <>
              <h2 className={styles.closeHeading}>{strings.hero.close}</h2>
              <label className={styles.fieldLabel} htmlFor="counted-cash">
                {strings.close.countedLabel}
              </label>
              <input
                id="counted-cash"
                className={styles.numberInput}
                inputMode="numeric"
                autoComplete="off"
                value={countedInput}
                placeholder="0"
                onChange={(event) => setCountedInput(event.target.value)}
              />
              <p className={styles.fieldHint}>{strings.close.countedHint}</p>
              <div className={styles.actionsRow}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={!countedValid}
                  onClick={showPreview}
                >
                  {strings.close.next}
                </button>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={() => setClosePhase('idle')}
                >
                  {strings.close.back}
                </button>
              </div>
            </>
          ) : preview !== null ? (
            <>
              <h2 className={styles.closeHeading}>{strings.close.previewTitle}</h2>
              <div className={styles.previewGrid}>
                <div className={styles.previewRow}>
                  <span className={styles.previewLabel}>{strings.close.expected}</span>
                  <span className={styles.previewValue}>
                    {formatPrice(preview.expectedCash)}
                  </span>
                </div>
                <div className={styles.previewRow}>
                  <span className={styles.previewLabel}>{strings.close.counted}</span>
                  <span className={styles.previewValue}>
                    {formatPrice(preview.countedCash)}
                  </span>
                </div>
                <div className={styles.previewRow}>
                  <span className={styles.previewLabel}>{strings.close.discrepancy}</span>
                  <span className={cx(styles.previewValue, discClass)} dir="auto">
                    {discText}
                  </span>
                </div>
              </div>
              {Math.abs(disc) > 0.01 && (
                <p className={styles.auditNote}>{strings.close.auditNote}</p>
              )}
              <div className={styles.actionsRow}>
                <button type="button" className={styles.dangerButton} onClick={confirmClose}>
                  {strings.close.confirm}
                </button>
                <button type="button" className={styles.ghostButton} onClick={() => setClosePhase('counting')}>
                  {strings.close.back}
                </button>
              </div>
            </>
          ) : null}
        </section>
      )}

      <section className={styles.historySection}>
        <h2 className={styles.historyHeading}>{strings.history.heading}</h2>
        {history.length === 0 ? (
          <p className={styles.historyEmpty}>{strings.history.empty}</p>
        ) : (
          <div className={styles.historyList}>
            {history.map((shift) => (
              <ShiftHistoryCard
                key={shift.id}
                shift={shift}
                discrepancy={state.discrepancies.get(shift.id)}
              />
            ))}
          </div>
        )}
      </section>

      <div className="mt-6 flex justify-center">
        <ChangePasswordCard />
      </div>
    </main>
  );
}
