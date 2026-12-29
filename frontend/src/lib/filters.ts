import type { Metal, Occasion, ProductsData, Purity } from '@/api/types.gen';
import { zMetal, zOccasion, zPurity } from '@/api/zod.gen';

export type SearchParams = Record<string, string | string[] | undefined>;
export type Sort = 'newest' | 'price_asc' | 'price_desc';

/** What a visitor chose, as it is written in the page address. Prices are whole rupees. */
export interface Filters {
  metal: Metal[];
  purity: Purity[];
  occasion?: Occasion;
  min?: number;
  max?: number;
  sort?: Sort;
  q?: string;
}

export const METAL_NAMES: Record<Metal, string> = { gold: 'Gold', silver: 'Silver', platinum: 'Platinum' };
export const OCCASION_NAMES: Record<Occasion, string> = { everyday: 'Everyday', gifting: 'Gifting', bridal: 'Bridal' };
export const SORT_NAMES: Record<Sort, string> = {
  newest: 'Newest',
  price_asc: 'Price, low to high',
  price_desc: 'Price, high to low',
};
export const METALS = zMetal.options;
export const PURITIES = zPurity.options;
export const OCCASIONS = zOccasion.options;

const all = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const pick = <T extends string>(options: readonly T[], v: string | string[] | undefined): T[] =>
  options.filter((o) => all(v).includes(o));
const amount = (v: string | string[] | undefined): number | undefined => {
  const text = all(v)[0] ?? '';
  return /^\d{1,9}$/.test(text) ? Number(text) : undefined;
};

/** Reads the address. Anything we do not know is ignored, so an old or wrong link still opens the page. */
export function readFilters(p: SearchParams): Filters {
  let [min, max] = [amount(p.min), amount(p.max)];
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  const q = (all(p.q)[0] ?? '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 80);
  return {
    metal: pick(METALS, p.metal),
    purity: pick(PURITIES, p.purity),
    occasion: pick(OCCASIONS, p.occasion)[0],
    min,
    max,
    sort: pick(Object.keys(SORT_NAMES) as Sort[], p.sort)[0],
    q: q.length >= 2 ? q : undefined,
  };
}

export function toAddress(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  f.metal.forEach((x) => p.append('metal', x));
  f.purity.forEach((x) => p.append('purity', x));
  if (f.occasion) p.set('occasion', f.occasion);
  if (f.min !== undefined) p.set('min', String(f.min));
  if (f.max !== undefined) p.set('max', String(f.max));
  if (f.sort) p.set('sort', f.sort);
  const text = p.toString();
  return text ? `?${text}` : '?';
}

export function toQuery(f: Filters): NonNullable<ProductsData['query']> {
  return {
    metal: f.metal.length ? f.metal : undefined,
    purity: f.purity.length ? f.purity : undefined,
    occasion: f.occasion,
    minPrice: f.min === undefined ? undefined : f.min * 100,
    maxPrice: f.max === undefined ? undefined : f.max * 100,
    sort: f.sort,
    q: f.q,
  };
}
