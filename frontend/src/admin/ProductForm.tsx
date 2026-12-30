'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addProduct, archiveProduct, editProduct, listCategories } from '@/api/sdk.gen';
import type { CategoryOut, ProductAdminOut } from '@/api/types.gen';
import { zProductIn } from '@/api/zod.gen';
import { RecordForm, type Panel } from './RecordForm';
import type { FieldSpec, Values } from './fields';
import { OCCASION_OPTIONS, STATUS_OPTIONS } from './options';
import { bySize, hasOffer, hasSizes, sizeRules, toForm, toRecord } from './prices';
import { SHAPES, USUAL } from './shapes';
import { Confirm, Head, Waiting } from './ui';
import { act, useLoad } from './useLoad';

const START: Values = {
  sized: 'no', pricing: 'same', status: 'draft', sizes: [], occasions: [], images: [], quantity: 0, weightGrams: 100, isNewArrival: false,
}; // prettier-ignore
const SIZES = { type: 'list', name: 'sizes', label: 'Sizes', add: 'Add a size', max: 50, table: true, must: true } as const;
const SIZE: FieldSpec = { type: 'text', name: 'size', label: 'Size' };
const STOCK: FieldSpec = { type: 'number', name: 'quantity', label: 'In stock' };

function panels(categories: CategoryOut[]): Panel[] {
  return [
    {
      title: 'The piece',
      fields: [
        { type: 'text', name: 'name', label: 'Name' },
        { type: 'category', name: 'categoryId', label: 'Category', rows: categories },
        { type: 'text', name: 'shortDescription', label: 'Short description', hint: 'One line, shown under the price' },
        { type: 'textarea', name: 'description', label: 'Description' },
        {
          type: 'photos', name: 'images', label: 'Photos', max: 20, must: (v) => v.status === 'published',
          shape: (row) => (row.role === 'worn' ? SHAPES.worn : { ...SHAPES.piece, ratio: (row.aspectRatio as number | null) ?? USUAL }),
          hint: 'The first photo is shown in lists. JPG, PNG, WebP or AVIF, up to 15 MB each.',
          fields: [
            {
              type: 'select', name: 'role', label: 'Where it is shown',
              options: [{ value: 'gallery', label: 'With the other photos' }, { value: 'worn', label: 'Large, under "Worn & to scale"' }],
            },
            { type: 'textarea', name: 'caption', label: 'Words on the large photo', rows: 2, when: (v) => v.role === 'worn' },
          ],
        },
      ],
    },
    {
      title: 'Price and stock',
      fields: [
        {
          type: 'choice', name: 'sized', label: 'Does this piece come in sizes?',
          options: [{ value: 'no', label: 'No, one size' }, { value: 'yes', label: 'Yes, in sizes' }],
        },
        {
          type: 'choice', name: 'pricing', label: 'How is it priced?', when: hasSizes,
          options: [
            { value: 'same', label: 'One price', note: 'Every size costs the same' },
            { value: 'own', label: 'A price for each size', note: 'For example, size 14 costs more than size 12' },
          ],
        },
        { type: 'money', name: 'pricePaise', label: 'Price in rupees', hint: 'Leave empty to show "Price on request"', when: (v) => !bySize(v) },
        { type: 'offer', name: 'salePricePaise', label: 'Offer', on: 'pricePaise', when: (v) => !bySize(v) },
        { ...SIZES, hint: 'Write each size and how many you have.', fields: [SIZE, STOCK], when: (v) => hasSizes(v) && !bySize(v) },
        {
          ...SIZES, hint: 'Write each size with its price. The offer may stay empty.', when: bySize,
          fields: [
            SIZE,
            { type: 'money', name: 'pricePaise', label: 'Price', must: true },
            { type: 'offer', name: 'salePricePaise', label: 'Offer', on: 'pricePaise', short: true },
            STOCK,
          ],
        },
        { type: 'time', name: 'saleEndsAt', label: 'Offer ends', hint: 'Leave empty for no end', when: hasOffer },
        { type: 'number', name: 'quantity', label: 'In stock', when: (v) => !hasSizes(v) },
        { type: 'number', name: 'weightGrams', label: 'Parcel weight in grams', hint: 'The packed piece with its box. Used for delivery, not shown in the shop.' },
      ],
    },
    {
      title: 'Where it is shown',
      fields: [
        { type: 'select', name: 'status', label: 'Status', options: STATUS_OPTIONS },
        { type: 'toggle', name: 'isNewArrival', label: 'Show in New arrivals' },
        { type: 'ticks', name: 'occasions', label: 'Occasions', options: OCCASION_OPTIONS },
        { type: 'textarea', name: 'careNotes', label: 'Care' },
      ],
    },
  ]; // prettier-ignore
}

export function ProductForm({ product }: { product?: ProductAdminOut }) {
  const router = useRouter();
  const { data: categories, error } = useLoad(listCategories);
  const [archiving, setArchiving] = useState(false);
  if (!categories) return <Waiting error={error} />;
  return (
    <>
      <Link href="/admin/products" className="back underlined">
        Back to the products
      </Link>
      <Head title={product?.name ?? 'Add product'}>
        {product?.status === 'published' && (
          <Link href={`/products/${product.slug}`} target="_blank" className="btn outline">
            See it in the shop
          </Link>
        )}
      </Head>
      <RecordForm
        panels={panels(categories)}
        schema={zProductIn}
        initial={product ? toForm(product) : START}
        isNew={!product}
        back="/admin/products"
        shape={toRecord}
        rules={sizeRules}
        save={(body) => (product ? editProduct({ path: { id: product.id }, body: { ...body, stockSeen: product.quantity } }) : addProduct({ body }))}
        done={(saved) => router.push(product ? '/admin/products' : `/admin/products/${saved.id}`)}
      >
        {product && product.status !== 'archived' && (
          <button type="button" className="btn danger" onClick={() => setArchiving(true)}>
            Archive
          </button>
        )}
      </RecordForm>
      {product && archiving && (
        <Confirm
          title="Archive this product?"
          yes="Archive"
          close={() => setArchiving(false)}
          run={async () => {
            const wrong = await act(archiveProduct({ path: { id: product.id } }));
            if (!wrong) router.push('/admin/products');
            return wrong;
          }}
        >
          <strong>{product.name}</strong> will leave the shop. You can bring it back later by changing its status.
        </Confirm>
      )}
    </>
  );
}
