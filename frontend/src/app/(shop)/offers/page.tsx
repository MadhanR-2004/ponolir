import type { Metadata } from 'next';
import { Crumbs } from '@/components/Crumbs';
import { Listing } from '@/components/Listing';
import type { SearchParams } from '@/lib/filters';

export const metadata: Metadata = { title: 'Pieces on offer' };

export default function Offers({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Listing searchParams={searchParams} only={{ onOffer: true }}>
      <Crumbs items={[{ name: 'Offers' }]} />
      <h1>
        Pieces on <em>offer</em>
      </h1>
    </Listing>
  );
}
