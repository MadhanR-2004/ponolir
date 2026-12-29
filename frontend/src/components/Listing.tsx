import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ProductsData } from '@/api/types.gen';
import { type SearchParams, readFilters, toQuery } from '@/lib/filters';
import { getProducts } from '@/lib/shop';
import { Filters } from './Filters';
import { Results } from './Results';

interface Props {
  searchParams: Promise<SearchParams>;
  /** What this page always shows, such as one category or the offers. */
  only?: NonNullable<ProductsData['query']>;
  children: ReactNode;
}

/** The title band (children), the filters and the products. Used by every page that lists products. */
export async function Listing({ searchParams, only, children }: Props) {
  const chosen = readFilters(await searchParams);
  const query = { ...toQuery(chosen), ...only };
  const first = await getProducts(query);
  return (
    <>
      <section className="title-band">
        <div className="wrap">{children}</div>
      </section>
      <Filters
        chosen={chosen}
        total={first.total}
        first={chosen.q ? 'Best match' : only?.collection ? 'Our order' : undefined}
      />
      <section className="results" aria-label="Products">
        <div className="wrap">
          {first.total > 0 ? (
            <Results key={JSON.stringify(query)} first={first} query={query} />
          ) : (
            <div className="empty">
              <h2>Nothing here yet</h2>
              <p>Try fewer filters, or tell us what you are looking for and we will help you find it.</p>
              <Link href="/book-a-call" className="btn">
                Book a call
              </Link>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
