'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addProduct, archiveProduct, editProduct, listCategories } from '@/api/sdk.gen';
import type { ProductAdminOut } from '@/api/types.gen';
import { zProductIn } from '@/api/zod.gen';
import { RecordForm, type Panel } from './RecordForm';
import type { Values } from './fields';
import { METAL_OPTIONS, OCCASION_OPTIONS, PURITY_OF, STATUS_OPTIONS, categoryOptions } from './options';
import { Head, Waiting } from './ui';
import { act, useLoad } from './useLoad';

const hasSizes = (v: Values) => ((v.sizes as unknown[] | undefined)?.length ?? 0) > 0;
const START: Values = {
  status: 'draft', metal: 'gold', purity: '22K', sizes: [], occasions: [], images: [], quantity: 0, isNewArrival: false,
}; // prettier-ignore

function panels(categories: { value: string; label: string }[]): Panel[] {
  return [
    {
      title: 'The piece',
      fields: [
        { type: 'text', name: 'name', label: 'Name' },
        { type: 'select', name: 'categoryId', label: 'Category', options: categories },
        { type: 'text', name: 'shortDescription', label: 'Short description', hint: 'One line, shown under the price' },
        { type: 'textarea', name: 'description', label: 'Description' },
        {
          type: 'photos', name: 'images', label: 'Photos', max: 20,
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
      title: 'Metal and weight',
      fields: [
        { type: 'select', name: 'metal', label: 'Metal', options: METAL_OPTIONS },
        {
          type: 'select', name: 'purity', label: 'Purity', empty: 'Not stated',
          options: (v) => (PURITY_OF[String(v.metal)] ?? []).map((x) => ({ value: x, label: x })),
        },
        { type: 'text', name: 'metalColour', label: 'Colour', hint: 'For example Yellow, White or Rose' },
        { type: 'number', name: 'grossWeightG', label: 'Gross weight in grams' },
        { type: 'number', name: 'netWeightG', label: 'Net weight in grams' },
      ],
    },
    {
      title: 'Price and stock',
      fields: [
        { type: 'money', name: 'pricePaise', label: 'Price in rupees', hint: 'Leave empty to show "Price on request"' },
        { type: 'money', name: 'salePricePaise', label: 'Offer price in rupees', hint: 'Fill this to put the piece on offer' },
        { type: 'time', name: 'saleEndsAt', label: 'Offer ends', hint: 'Leave empty for no end', when: (v) => !!v.salePricePaise },
        {
          type: 'list', name: 'sizes', label: 'Sizes', add: 'Add size', max: 50,
          hint: 'Leave this empty for a piece without sizes. Give a size a price only when it differs.',
          fields: [
            { type: 'text', name: 'size', label: 'Size' },
            { type: 'number', name: 'quantity', label: 'In stock' },
            { type: 'money', name: 'pricePaise', label: 'Own price' },
            { type: 'money', name: 'salePricePaise', label: 'Own offer price' },
          ],
        },
        { type: 'number', name: 'quantity', label: 'In stock', when: (v) => !hasSizes(v) },
      ],
    },
    {
      title: 'Where it is shown',
      fields: [
        { type: 'select', name: 'status', label: 'Status', options: STATUS_OPTIONS },
        { type: 'toggle', name: 'isNewArrival', label: 'Show in New arrivals' },
        { type: 'ticks', name: 'occasions', label: 'Occasions', options: OCCASION_OPTIONS },
        {
          type: 'text', name: 'designCode', label: 'Design code',
          hint: 'Give the same code to one design in several metals. Shoppers can then switch between them.',
        },
        { type: 'textarea', name: 'careNotes', label: 'Care' },
      ],
    },
  ]; // prettier-ignore
}

export function ProductForm({ product }: { product?: ProductAdminOut }) {
  const router = useRouter();
  const { data: categories, error } = useLoad(listCategories);
  const [problem, setProblem] = useState('');
  if (!categories) return <Waiting error={error} />;
  return (
    <>
      <Head title={product?.name ?? 'Add product'}>
        {product?.status === 'published' && (
          <Link href={`/products/${product.slug}`} target="_blank" className="btn outline">
            See it in the shop
          </Link>
        )}
      </Head>
      <RecordForm
        panels={panels(categoryOptions(categories))}
        schema={zProductIn}
        initial={product ? { ...product } : START}
        isNew={!product}
        shape={(v) => ({
          ...v,
          quantity: hasSizes(v) ? 0 : v.quantity, // the API adds up the sizes
          saleEndsAt: v.salePricePaise ? v.saleEndsAt : null,
        })}
        save={(body) => (product ? editProduct({ path: { id: product.id }, body }) : addProduct({ body }))}
        done={(saved) => router.push(product ? '/admin/products' : `/admin/products/${saved.id}`)}
      >
        {product && product.status !== 'archived' && (
          <button
            type="button"
            className="btn danger"
            onClick={async () => {
              if (!confirm(`Archive "${product.name}"? It leaves the shop. You can bring it back later.`)) return;
              const wrong = await act(archiveProduct({ path: { id: product.id } }));
              if (wrong) setProblem(wrong);
              else router.push('/admin/products');
            }}
          >
            Archive
          </button>
        )}
        {problem && <span className="wrong">{problem}</span>}
      </RecordForm>
    </>
  );
}
