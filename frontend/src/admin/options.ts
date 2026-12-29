import type { CategoryOut, ProductStatusOption } from './types';
import { METAL_NAMES, OCCASION_NAMES } from '@/lib/filters';
import type { Option } from './fields';

const options = <T extends string>(names: Record<T, string>): Option[] =>
  Object.entries(names).map(([value, label]) => ({ value, label: label as string }));

export const METAL_OPTIONS = options(METAL_NAMES);
export const OCCASION_OPTIONS = options(OCCASION_NAMES);
export const PURITY_OF: Record<string, string[]> = { gold: ['18K', '22K'], silver: ['925'], platinum: ['950'] };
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

/** Main categories in their order, each followed by its own sub-categories. */
export function inTreeOrder(rows: CategoryOut[], parent: string | null = null): CategoryOut[] {
  return rows
    .filter((r) => r.parentId === parent)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .flatMap((r) => [r, ...inTreeOrder(rows, r.id)]);
}

export const categoryOptions = (rows: CategoryOut[]): Option[] =>
  inTreeOrder(rows).map((r) => ({ value: r.id, label: categoryPath(r, rows) }));
