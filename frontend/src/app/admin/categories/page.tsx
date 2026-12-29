'use client';
import { Crud } from '@/admin/Crud';
import type { Values } from '@/admin/fields';
import { categoryOptions, categoryPath, inTreeOrder } from '@/admin/options';
import { Mini } from '@/admin/ui';
import { addCategories, deleteCategories, editCategories, listCategories } from '@/api/sdk.gen';
import { zCategoryIn } from '@/api/zod.gen';

/** The form shows one photo box; the API has the key and the description side by side. */
const shape = ({ image, ...v }: Values) => ({
  ...v,
  imageKey: (image as Values | null)?.key ?? null,
  imageAlt: (image as Values | null)?.alt || null,
});

export default function Categories() {
  return (
    <Crud
      title="Categories"
      one="category"
      intro="A category with products shows in the website's menu. Put a category inside another one to make a sub-category. A sub-category can have its own too."
      schema={zCategoryIn}
      load={listCategories}
      add={(body) => addCategories({ body })}
      edit={(id, body) => editCategories({ path: { id }, body })}
      remove={(id) => deleteCategories({ path: { id } })}
      start={{ isActive: true, sortOrder: 0, parentId: null }}
      shape={shape}
      sort={inTreeOrder}
      label={(r, rows) => categoryPath(r, rows)}
      columns={[
        { name: 'Photo', show: (r) => <Mini url={r.image?.url} /> },
        { name: 'Order', show: (r) => r.sortOrder },
        { name: 'Shown', show: (r) => (r.isActive ? 'Yes' : 'No') },
      ]}
      fields={(rows, row) => [
        { type: 'text', name: 'name', label: 'Name' },
        {
          type: 'select',
          name: 'parentId',
          label: 'Inside',
          empty: 'Nothing, this is a main category',
          options: categoryOptions(rows).filter((o) => o.value !== row?.id),
        },
        { type: 'textarea', name: 'description', label: 'Description', hint: 'Shown at the top of its page' },
        { type: 'image', name: 'image', label: 'Photo' },
        { type: 'number', name: 'sortOrder', label: 'Order', hint: 'Smaller numbers come first' },
        { type: 'toggle', name: 'isActive', label: 'Show in the shop' },
      ]}
    />
  );
}
