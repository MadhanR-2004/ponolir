'use client';
import { useId } from 'react';
import type { CategoryOut } from '@/api/types.gen';
import { Select } from '@/components/Select';
import { Star } from '@/components/Star';
import { childrenOf } from './options';

interface Props {
  rows: CategoryOut[];
  value: string | null;
  set: (id: string | null) => void;
  error?: string;
  must?: boolean;
}

/** Picks a category step by step: the main one first, then only what is inside it. */
export function CategoryBox({ rows, value, set, error, must }: Props) {
  const id = useId();
  const chain: CategoryOut[] = [];
  for (let c = rows.find((r) => r.id === value); c; c = rows.find((r) => r.id === c!.parentId)) chain.unshift(c);
  const steps = [undefined, ...chain].map((parent) => ({ parent, inside: childrenOf(rows, parent?.id ?? null) }));

  return (
    <div className="category-steps">
      {steps.map(({ parent, inside }, i) => {
        if (parent && !inside.length) return null;
        const chosen = chain[i]?.id ?? '';
        const first = parent ? `None, just ${parent.name}` : 'Choose';
        return (
          <div className="field" key={parent?.id ?? 'main'}>
            <label htmlFor={`${id}${i}`}>
              {parent ? `Sub-category of ${parent.name}` : 'Category'}
              {!parent && must && <Star />}
            </label>
            <Select
              id={`${id}${i}`}
              value={chosen}
              onChange={(v) => set(v || parent?.id || null)}
              aria-required={(!parent && must) || undefined}
              aria-invalid={!parent && !!error}
              aria-describedby={!parent && error ? `${id}-note` : undefined}
              options={[
                ...(parent || !chosen ? [{ value: '', label: first }] : []),
                ...inside.map((c) => ({ value: c.id, label: c.isActive ? c.name : `${c.name} (hidden)` })),
              ]}
            />
            {!parent && error && (
              <span id={`${id}-note`} className="wrong">
                {error}
              </span>
            )}
          </div>
        );
      })}
      {chain.length > 0 && (
        <p className="hint" role="status">
          Shoppers find it under {chain.map((c) => c.name).join(' › ')}
        </p>
      )}
    </div>
  );
}
