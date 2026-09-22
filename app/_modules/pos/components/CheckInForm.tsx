'use client';

import { useState } from 'react';
import type { TableRefContract } from '@contracts';
import { useLang } from '@ui';
import { checkIn, getTables } from '../data/sessions';
import type { SessionsState } from '../data/sessions';
import { getPosStrings } from '../lib/i18n';
import styles from './pos.module.css';

export interface CheckInFormProps {
  state: SessionsState;
  /** Prefill from a barcode scan that found no active session. */
  prefilledRefId?: string;
  onDone: () => void;
}

/**
 * Guest check-in: name + phone + one FREE table. Free = no ACTIVE
 * session on that refId (closed history never blocks a re-use). The
 * submit guard mirrors the store's double-booking rule, so the button
 * simply cannot open a second folio on an occupied table.
 */
export function CheckInForm({ state, prefilledRefId, onDone }: CheckInFormProps) {
  const { lang } = useLang();
  const strings = getPosStrings(lang);
  const tables = getTables();
  const free = tables.filter((table) =>
    state.sessions.every(
      (session) => session.status !== 'ACTIVE' || session.tableRef.refId !== table.refId,
    ),
  );

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const initialRef = prefilledRefId ?? free[0]?.refId ?? '';
  const [refId, setRefId] = useState(initialRef);

  const chosen: TableRefContract | undefined =
    tables.find((table) => table.refId === refId) ?? free[0];
  const valid =
    name.trim() !== '' && phone.trim() !== '' && chosen !== undefined;

  return (
    <section className={styles.formCard}>
      <h2 className={styles.formHeading}>{strings.session.checkinHeading}</h2>
      <label className={styles.fieldLabel} htmlFor="guest-name">{strings.session.nameLabel}</label>
      <input
        id="guest-name"
        className={styles.numberInput}
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <label className={styles.fieldLabel} htmlFor="guest-phone">{strings.session.phoneLabel}</label>
      <input
        id="guest-phone"
        className={styles.numberInput}
        inputMode="tel"
        autoComplete="off"
        dir="ltr"
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      <label className={styles.fieldLabel} htmlFor="guest-table">{strings.session.chooseTable}</label>
      <select
        id="guest-table"
        className={styles.numberInput}
        value={chosen?.refId ?? ''}
        onChange={(event) => setRefId(event.target.value)}
      >
        {free.length === 0 && <option value="">{strings.session.noFreeTables}</option>}
        {free.map((table) => (
          <option key={table.refId} value={table.refId}>
            {table.displayName}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={styles.primaryButton}
        disabled={!valid}
        onClick={() => {
          if (chosen === undefined) return;
          checkIn(chosen, name.trim(), phone.trim());
          setName('');
          setPhone('');
          onDone();
        }}
      >
        {strings.session.submit}
      </button>
    </section>
  );
}
