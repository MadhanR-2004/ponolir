import 'server-only';
import { notFound } from 'next/navigation';
import { createClient } from '@/api/client';
import * as api from '@/api/sdk.gen';
import type { CategoryNode, ProductsData } from '@/api/types.gen';

export const SHOP_TAG = 'shop';

/** What visitors see is kept for a minute, and refreshed at once when an admin saves (see app/api/refresh). */
const client = createClient({
  baseUrl: process.env.PONOLIR_API_URL ?? 'http://127.0.0.1:8000',
  fetch: (request) => fetch(request, { next: { revalidate: 60, tags: [SHOP_TAG] } }),
});

async function read<T>(call: Promise<{ data?: T; error?: unknown; response?: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (response?.status === 404 || response?.status === 400) notFound(); // 400 = an address that cannot exist
  if (data === undefined) throw new Error('The shop could not be reached', { cause: error });
  return data;
}

export const getSite = () => read(api.site({ client }));
export const getHomepage = () => read(api.homepage({ client }));
export const getCategories = () => read(api.categories({ client }));
export const getCollections = () => read(api.collections({ client }));
export const getCollection = (slug: string) => read(api.collection({ client, path: { slug } }));
export const getProducts = (query: ProductsData['query']) => read(api.products({ client, query }));
export const getProduct = (slug: string) => read(api.product({ client, path: { slug } }));
export const getPage = (slug: string) => read(api.page({ client, path: { slug } }));

/** The full category for an address like ['rings', 'daily-wear'], with the ones above it. */
export async function getCategoryChain(path: string[]): Promise<CategoryNode[]> {
  let level = await getCategories();
  const chain: CategoryNode[] = [];
  for (let i = 0; i < path.length; i++) {
    const found = level.find((c) => c.path === path.slice(0, i + 1).join('/'));
    if (!found) notFound();
    chain.push(found);
    level = found.children ?? [];
  }
  return chain;
}
