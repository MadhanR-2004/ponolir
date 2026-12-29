'use client';
import { use } from 'react';
import { ProductForm } from '@/admin/ProductForm';
import { Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { getProduct } from '@/api/sdk.gen';

export default function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLoad(() => getProduct({ path: { id } }), id);
  return data ? <ProductForm key={data.id} product={data} /> : <Waiting error={error} />;
}
