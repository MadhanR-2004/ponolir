'use client';
import { useState } from 'react';
import { products } from '@/api/sdk.gen';
import type { PageProductCard, ProductsData } from '@/api/types.gen';
import { ProductCard } from './ProductCard';

/** The first page comes with the website's own page; "Load more" adds the next ones below it. */
export function Results({ first, query }: { first: PageProductCard; query: ProductsData['query'] }) {
  const [items, setItems] = useState(first.items);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const more = page * first.limit < first.total;

  async function load() {
    setState('busy');
    const { data } = await products({ query: { ...query, page: page + 1, limit: first.limit } });
    if (!data) return setState('failed');
    const known = new Set(items.map((p) => p.id));
    setItems([...items, ...data.items.filter((p) => !known.has(p.id))]);
    setPage(page + 1);
    setState('ready');
  }

  return (
    <>
      <div className="grid">
        {items.map((p, i) => (
          <ProductCard key={p.id} product={p} soon={i < 4} />
        ))}
      </div>
      <div className="more">
        <p className="label" role="status">
          Showing {items.length} of {first.total}
        </p>
        {state === 'failed' && <p role="alert">That did not work. Please try again.</p>}
        {more && (
          <button className="btn light" onClick={load} disabled={state === 'busy'}>
            {state === 'busy' ? 'Loading' : 'Load more'}
          </button>
        )}
      </div>
    </>
  );
}
