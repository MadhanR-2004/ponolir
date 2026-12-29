'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import {
  type Filters as Chosen,
  METAL_NAMES,
  METALS,
  OCCASION_NAMES,
  OCCASIONS,
  PURITIES,
  SORT_NAMES,
  readFilters,
  toAddress,
} from '@/lib/filters';
import { rupees } from '@/lib/format';
import { Select, optionsOf } from './Select';

/** `first` names the order used until a visitor picks another one, when that is not the newest first. */
export function Filters({ chosen: f, total, first }: { chosen: Chosen; total: number; first?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const go = (next: Chosen) => start(() => router.push(path + toAddress(next), { scroll: false }));

  const chips: [string, Chosen][] = [
    ...f.metal.map((m): [string, Chosen] => [METAL_NAMES[m], { ...f, metal: f.metal.filter((x) => x !== m) }]),
    ...f.purity.map((p): [string, Chosen] => [p, { ...f, purity: f.purity.filter((x) => x !== p) }]),
  ];
  if (f.occasion) chips.push([OCCASION_NAMES[f.occasion], { ...f, occasion: undefined }]);
  if (f.min !== undefined) chips.push([`Above ${rupees(f.min * 100)}`, { ...f, min: undefined }]);
  if (f.max !== undefined) chips.push([`Under ${rupees(f.max * 100)}`, { ...f, max: undefined }]);

  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const digits = (name: string) => String(form.get(name) ?? '').replace(/[^\d]/g, '');
    const all = (name: string) => form.getAll(name).map(String);
    const next = { metal: all('metal'), purity: all('purity'), occasion: all('occasion') };
    go({ ...readFilters({ ...next, min: digits('min'), max: digits('max') }), sort: f.sort, q: f.q });
    setOpen(false);
  }

  return (
    <section className="filters" aria-label="Filter and sort" aria-busy={busy}>
      <div className="wrap">
        <div className="bar">
          <div className="chips">
            <button className="chip" aria-expanded={open} aria-controls="filter-panel" onClick={() => setOpen(!open)}>
              Filter &nbsp;•&nbsp; <span role="status">{total === 1 ? '1 result' : `${total} results`}</span>
            </button>
            {chips.map(([name, without]) => (
              <Link key={name} className="chip on" href={path + toAddress(without)} scroll={false}>
                <span className="hidden-text">Remove </span>
                {name} <span aria-hidden="true">×</span>
              </Link>
            ))}
            {chips.length > 0 && (
              <Link
                className="label strong"
                href={path + toAddress({ metal: [], purity: [], sort: f.sort, q: f.q })}
                scroll={false}
              >
                Clear all
              </Link>
            )}
          </div>
          <div className="sort">
            <label className="label" htmlFor="sort">
              Sort
            </label>
            <Select
              id="sort"
              value={f.sort ?? (first ? '' : 'newest')}
              onChange={(sort) => go({ ...f, sort: readFilters({ sort }).sort })}
              options={[...(first ? [{ value: '', label: first }] : []), ...optionsOf(SORT_NAMES)]}
            />
          </div>
        </div>
        {open && (
          <form id="filter-panel" className="filter-panel" onSubmit={apply}>
            <Options name="metal" title="Metal" options={METALS} names={METAL_NAMES} on={f.metal} />
            <Options name="purity" title="Purity" options={PURITIES} on={f.purity} />
            <fieldset>
              <legend className="label">Occasion</legend>
              <div className="field">
                <Select
                  name="occasion"
                  aria-label="Occasion"
                  defaultValue={f.occasion}
                  options={[{ value: '', label: 'Any' }, ...OCCASIONS.map((o) => ({ value: o, label: OCCASION_NAMES[o] }))]}
                />
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">Price in rupees</legend>
              <div className="prices">
                <div className="field">
                  <input name="min" inputMode="numeric" maxLength={11} placeholder="From" aria-label="Lowest price" defaultValue={f.min} />
                </div>
                <div className="field">
                  <input name="max" inputMode="numeric" maxLength={11} placeholder="To" aria-label="Highest price" defaultValue={f.max} />
                </div>
              </div>
            </fieldset>
            <div className="end">
              <button className="btn">Show results</button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

function Options<T extends string>(p: { name: string; title: string; options: readonly T[]; names?: Record<T, string>; on: T[] }) {
  return (
    <fieldset>
      <legend className="label">{p.title}</legend>
      <div className="options">
        {p.options.map((o) => (
          <label key={o} className="tick">
            <input type="checkbox" name={p.name} value={o} defaultChecked={p.on.includes(o)} />
            {p.names?.[o] ?? o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
