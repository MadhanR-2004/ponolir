import type { CollectionOut, PageOut } from '@/api/types.gen';
import type { CategoryOut, ProductStatusOption } from './types';
import { OCCASION_NAMES } from '@/lib/filters';
import type { Option } from './fields';

const options = <T extends string>(names: Record<T, string>): Option[] =>
  Object.entries(names).map(([value, label]) => ({ value, label: label as string }));

export const OCCASION_OPTIONS = options(OCCASION_NAMES);
export const STATUS_NAMES: ProductStatusOption = { draft: 'Draft', published: 'In the shop', archived: 'Archived' };
export const STATUS_OPTIONS = options(STATUS_NAMES);
export const BACKGROUND_OPTIONS = options({
  pearl: 'Pearl',
  blush: 'Blush',
  sage: 'Sage',
  lavender: 'Lavender',
  sandal: 'Sandal',
});

/** "Rings / Daily wear" */
export function categoryPath(row: CategoryOut, rows: CategoryOut[]): string {
  const parent = rows.find((r) => r.id === row.parentId);
  return parent ? `${categoryPath(parent, rows)} / ${row.name}` : row.name;
}

/** What is directly inside a category, in the shop's order. `null` gives the main categories. */
export const childrenOf = (rows: CategoryOut[], parent: string | null): CategoryOut[] =>
  rows.filter((r) => r.parentId === parent).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

/** Main categories in their order, each followed by its own sub-categories. */
export const inTreeOrder = (rows: CategoryOut[], parent: string | null = null): CategoryOut[] =>
  childrenOf(rows, parent).flatMap((r) => [r, ...inTreeOrder(rows, r.id)]);

/** "rings/daily-wear", the address of a category in the shop */
const categoryAddress = (row: CategoryOut, rows: CategoryOut[]): string => {
  const parent = rows.find((r) => r.id === row.parentId);
  return parent ? `${categoryAddress(parent, rows)}/${row.slug}` : row.slug;
};

/** Every place in the shop a link can go to, by name. */
export const placeOptions = (categories: CategoryOut[], collections: CollectionOut[], pages: PageOut[]): Option[] => [
  { value: '/', label: 'Homepage' },
  { value: '/shop', label: 'All pieces' },
  { value: '/new-arrivals', label: 'New arrivals' },
  { value: '/offers', label: 'Offers' },
  ...inTreeOrder(categories).map((r) => ({
    value: `/shop/${categoryAddress(r, categories)}`,
    label: `Category: ${categoryPath(r, categories)}`,
  })),
  ...collections.map((c) => ({ value: `/collections/${c.slug}`, label: `Collection: ${c.name}` })),
  ...pages.map((p) => ({
    value: `/pages/${p.slug}`,
    label: `Page: ${p.title}${p.status === 'published' ? '' : ' (hidden now)'}`,
  })),
];

export const categoryOptions = (rows: CategoryOut[]): Option[] =>
  inTreeOrder(rows).map((r) => ({ value: r.id, label: categoryPath(r, rows) }));
