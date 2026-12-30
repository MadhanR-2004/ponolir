'use client';
import { useId } from 'react';
import { rupees, toPaise } from '@/lib/format';
import { type Offer, offerPaise } from './fields';

interface Props {
  value: Offer;
  set: (v: Offer) => void;
  /** The usual price, in paise */
  price: number | null;
  error?: string;
  /** In a row of a table: this name, and only the words that are needed. */
  label?: string;
}

const isPercent = (v: Offer): v is { percent: number | null } => typeof v === 'object' && v !== null;

/** An offer typed as a price or as a percentage. Only the price is saved. */
export function OfferBox({ value, set, price, error, label }: Props) {
  const id = useId();
  const percent = isPercent(value);
  const pays = offerPaise(value, price);
  const works = pays !== null && price !== null && pays > 0 && pays < price;
  const off = works ? Math.round(((price - pays) / price) * 100) : 0;
  const filled = percent ? value.percent !== null : value !== null && value !== undefined;
  const note = !filled
    ? label
      ? ''
      : 'Leave empty for no offer'
    : price === null
      ? 'Fill in the usual price first'
      : works
        ? label
          ? `Pays ${rupees(pays)}${off ? `, ${off}% off` : ''}`
          : `Customers pay ${rupees(pays)} instead of ${rupees(price)}${off ? ` (${off}% off)` : ''}`
        : percent
          ? 'Use a number from 1 to 99'
          : label
            ? 'Must be lower than the price'
            : 'The offer price must be lower than the usual price';
  const shared = { id, inputMode: 'decimal' as const, 'aria-describedby': `${id}-note`, 'aria-invalid': !!error };
  return (
    <div className="field">
      <label htmlFor={id}>{label ?? (percent ? 'Offer in percent' : 'Offer price in rupees')}</label>
      <div className="offer">
        {percent ? (
          <input
            key="percent"
            {...shared}
            placeholder="%"
            defaultValue={value.percent ?? ''}
            onChange={(e) => set({ percent: e.target.value.trim() === '' ? null : Number(e.target.value.replace('%', '')) })}
          />
        ) : (
          <input
            key="rupees"
            {...shared}
            placeholder="₹"
            defaultValue={typeof value === 'number' ? (value / 100).toLocaleString('en-IN') : ''}
            onChange={(e) => set(toPaise(e.target.value) ?? null)}
          />
        )}
        <div className="unit" role="group" aria-label="How to write the offer">
          <button type="button" aria-pressed={!percent} aria-label="In rupees" onClick={() => percent && set(works ? pays : null)}>
            ₹
          </button>
          <button type="button" aria-pressed={percent} aria-label="In percent" onClick={() => !percent && set({ percent: off || null })}>
            %
          </button>
        </div>
      </div>
      <span id={`${id}-note`} className={error ? 'wrong' : 'hint'} role="status">
        {error ?? note}
      </span>
    </div>
  );
}
