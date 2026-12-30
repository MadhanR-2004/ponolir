'use client';
import { useState } from 'react';
import { Select } from '@/components/Select';
import type { Option } from './fields';

interface Props {
  shared: { id: string; 'aria-invalid': boolean; 'aria-required'?: boolean; 'aria-describedby'?: string };
  label: string;
  options: Option[];
  value: string;
  set: (value: string | null) => void;
}

/** Where a link goes: a place in the shop by its name, or any other address typed by hand. */
export function PlaceBox({ shared, label, options, value, set }: Props) {
  const known = options.some((o) => o.value === value);
  const [other, setOther] = useState(!!value && !known);
  return (
    <>
      <Select
        {...shared}
        value={other ? 'other' : value}
        onChange={(v) => {
          setOther(v === 'other');
          set(v === 'other' ? null : v || null);
        }}
        options={[{ value: '', label: 'No link' }, ...options, { value: 'other', label: 'Another address' }]}
      />
      {other && (
        <input
          aria-label={`${label}: address`}
          aria-invalid={shared['aria-invalid']}
          placeholder="https://"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      )}
    </>
  );
}
