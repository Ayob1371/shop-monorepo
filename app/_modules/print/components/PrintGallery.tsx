'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import JsBarcode from 'jsbarcode';
import { useLang } from '@ui';
import { DINE_IN_TABLES } from '@dinein';
import { getPrintStrings } from '../lib/i18n';
import styles from './print.module.css';

export interface PrintTableCardProps {
  refId: string;
  displayName: string;
  origin: string;
}

/**
 * One printed menu card. The QR carries an absolute URL the dine-in
 * module already parses (?table=<refId>); the CODE128 bars carry the
 * bare refId the POS scanner receives as if typed. JsBarcode renders
 * imperatively into the svg ref after mount (SVG needs the live DOM);
 * QR waits for window.location.origin so the code is always a real
 * absolute URL — hydration-safe like the wall clock.
 */
export function PrintTableCard({ refId, displayName, origin }: PrintTableCardProps) {
  const { lang } = useLang();
  const strings = getPrintStrings(lang);
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const node = barcodeRef.current;
    if (node === null) return;
    JsBarcode(node, refId, { format: 'CODE128', displayValue: true, height: 44, fontSize: 14 });
  }, [refId]);

  return (
    <article className={styles.card}>
      <h2 className={styles.cardName} dir="auto">{displayName}</h2>
      {origin === '' ? (
        <div className={styles.qrPlaceholder} aria-hidden="true" />
      ) : (
        <QRCodeSVG
          value={`${origin}/?table=${refId}`}
          size={168}
          className={styles.qr}
          role="img"
          aria-label={`${displayName} — ${strings.qrHint}`}
        />
      )}
      <p className={styles.qrHint}>{strings.qrHint}</p>
      <svg ref={barcodeRef} className={styles.barcode} />
    </article>
  );
}

/**
 * The print gallery: one card per canonical table from the dine-in
 * registry (single source). The toolbar is screen-only; @media print
 * hides it and keeps only the cards, page-break-safe.
 */
export function PrintGallery() {
  const { lang } = useLang();
  const strings = getPrintStrings(lang);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <h1 className={styles.title}>{strings.title}</h1>
        <div className={styles.toolbarActions}>
          <Link href="/pos" className={styles.backLink} dir="auto">{strings.back}</Link>
          <button type="button" className={styles.printButton} onClick={() => window.print()}>
            {strings.printButton}
          </button>
        </div>
      </div>
      <p className={styles.subtitle}>{strings.subtitle}</p>
      <div className={styles.cards}>
        {DINE_IN_TABLES.map((table) => (
          <PrintTableCard
            key={table.refId}
            refId={table.refId}
            displayName={table.displayName}
            origin={origin}
          />
        ))}
      </div>
    </main>
  );
}
