'use client';
import Link from 'next/link';
import { Crud } from '@/admin/Crud';
import type { Values } from '@/admin/fields';
import { SHAPES } from '@/admin/shapes';
import { Mini } from '@/admin/ui';
import { addCollections, deleteCollections, editCollections, listCollections } from '@/api/sdk.gen';
import { zCollectionIn } from '@/api/zod.gen';

const shape = ({ image, ...v }: Values) => ({
  ...v,
  imageKey: (image as Values | null)?.key ?? null,
  imageAlt: (image as Values | null)?.alt || null,
});

export default function Collections() {
  return (
    <Crud
      title="Collections"
      one="collection"
      intro="A collection is a set of pieces you choose by hand. It has its own page and can be shown on the homepage."
      schema={zCollectionIn}
      load={listCollections}
      add={(body) => addCollections({ body })}
      edit={(id, body) => editCollections({ path: { id }, body })}
      remove={(id) => deleteCollections({ path: { id } })}
      start={{ isActive: true, sortOrder: 0 }}
      shape={shape}
      label={(r) => r.name}
      columns={[
        { name: 'Photo', show: (r) => <Mini url={r.image?.url} /> },
        { name: 'Order', show: (r) => r.sortOrder },
        { name: 'Shown', show: (r) => (r.isActive ? 'Yes' : 'No') },
      ]}
      more={(r) => (
        <Link href={`/admin/collections/${r.id}`} className="btn outline small">
          Choose pieces
        </Link>
      )}
      fields={() => [
        { type: 'text', name: 'name', label: 'Name' },
        { type: 'textarea', name: 'description', label: 'Description' },
        { type: 'image', name: 'image', label: 'Photo', shape: SHAPES.collection },
        { type: 'number', name: 'sortOrder', label: 'Order', hint: 'Smaller numbers come first' },
        { type: 'toggle', name: 'isActive', label: 'Show in the shop' },
      ]}
    />
  );
}
