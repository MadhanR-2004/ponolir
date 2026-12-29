import type { Metadata } from 'next';
import { Crumbs } from '@/components/Crumbs';
import { Listing } from '@/components/Listing';
import type { SearchParams } from '@/lib/filters';
import { getCollection } from '@/lib/shop';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCollection((await params).slug);
  return { title: c.name, description: c.description };
}

export default async function Collection({ params, searchParams }: Props) {
  const c = await getCollection((await params).slug);
  return (
    <Listing searchParams={searchParams} only={{ collection: c.slug }}>
      <Crumbs items={[{ name: 'Collections', url: '/collections' }, { name: c.name }]} />
      <h1>{c.name}</h1>
      {c.description && <p>{c.description}</p>}
    </Listing>
  );
}
