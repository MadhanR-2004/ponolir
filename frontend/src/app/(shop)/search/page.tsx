import type { Metadata } from 'next';
import Form from 'next/form';
import { Listing } from '@/components/Listing';
import { type SearchParams, readFilters } from '@/lib/filters';

export const metadata: Metadata = { title: 'Search', robots: { index: false } };

export default async function Search({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { q } = readFilters(await searchParams);
  const box = (
    <>
      <h1 className="hidden-text">Search</h1>
      <Form action="/search" className="search-box" role="search">
        <input
          key={q}
          name="q"
          type="search"
          defaultValue={q}
          autoFocus={!q}
          minLength={2}
          maxLength={80}
          required
          placeholder="Ring, jhumka, chain"
          aria-label="What are you looking for?"
        />
        <button className="link-button label strong">Search</button>
      </Form>
    </>
  );
  if (!q)
    return (
      <section className="title-band" style={{ minHeight: '50vh' }}>
        <div className="wrap">{box}</div>
      </section>
    );
  return <Listing searchParams={searchParams}>{box}</Listing>;
}
