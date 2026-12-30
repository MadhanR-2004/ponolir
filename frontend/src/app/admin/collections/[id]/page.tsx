'use client';
import Link from 'next/link';
import { use } from 'react';
import { PieceChooser } from '@/admin/PieceChooser';
import { Head, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { collectionProducts, setCollectionProducts } from '@/api/sdk.gen';

export default function CollectionPieces({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLoad(() => collectionProducts({ path: { id } }), id);
  if (!data) return <Waiting error={error} />;
  return (
    <>
      <Link href="/admin/collections" className="back underlined">
        Back to the collections
      </Link>
      <Head title="Pieces in this collection" />
      <PieceChooser
        start={data}
        save={(ids) => act(setCollectionProducts({ path: { id }, body: { ids } }))}
        back="/admin/collections"
      />
    </>
  );
}
