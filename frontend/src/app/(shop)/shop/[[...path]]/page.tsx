import type { Metadata } from 'next';
import Link from 'next/link';
import { Crumbs } from '@/components/Crumbs';
import { Listing } from '@/components/Listing';
import { OCCASION_NAMES, type SearchParams, readFilters } from '@/lib/filters';
import { getCategories, getCategoryChain } from '@/lib/shop';

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const chain = await getCategoryChain((await params).path ?? []);
  const last = chain.at(-1);
  return { title: chain.length ? chain.map((c) => c.name).reverse().join(' · ') : 'All pieces', description: last?.description };
}

export default async function Shop({ params, searchParams }: Props) {
  const chain = await getCategoryChain((await params).path ?? []);
  const current = chain.at(-1);
  const above = chain.at(-2); // the title names two levels; the links above it show the whole way
  const subs = (current ? (current.children ?? []) : await getCategories()).filter((c) => c.productCount > 0);
  const occasion = readFilters(await searchParams).occasion;
  return (
    <Listing searchParams={searchParams} only={{ category: current?.path }}>
      <Crumbs
        items={
          chain.length
            ? chain.map((c, i) => ({ name: c.name, url: i < chain.length - 1 ? `/shop/${c.path}` : undefined }))
            : [{ name: 'All pieces' }]
        }
      />
      <h1>
        {(above ?? current)?.name ?? (occasion ? 'Pieces for ' : 'All ')}
        {!current && <em>{occasion ? OCCASION_NAMES[occasion].toLowerCase() : 'pieces'}</em>}
        {above && current && (
          <>
            {' '}
            — <em>{current.name}</em>
          </>
        )}
      </h1>
      {current?.description && <p>{current.description}</p>}
      {subs.length > 0 && (
        <nav className="subs" aria-label="Narrow down">
          {subs.map((c) => (
            <Link key={c.id} href={`/shop/${c.path}`} className="label strong">
              {c.name}
            </Link>
          ))}
        </nav>
      )}
    </Listing>
  );
}
