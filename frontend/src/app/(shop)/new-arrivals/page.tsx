import type { Metadata } from 'next';
import { Crumbs } from '@/components/Crumbs';
import { Listing } from '@/components/Listing';
import type { SearchParams } from '@/lib/filters';

export const metadata: Metadata = { title: 'New arrivals' };

export default function NewArrivals({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Listing searchParams={searchParams} only={{ newArrivals: true }}>
      <Crumbs items={[{ name: 'New arrivals' }]} />
      <h1>
        New <em>arrivals</em>
      </h1>
    </Listing>
  );
}
