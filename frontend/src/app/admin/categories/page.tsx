'use client';
import { useState } from 'react';
import { RecordForm } from '@/admin/RecordForm';
import type { FieldSpec, Values } from '@/admin/fields';
import { categoryOptions, categoryPath, childrenOf, inTreeOrder } from '@/admin/options';
import { SHAPES } from '@/admin/shapes';
import { Confirm, Head, Mini, Modal, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { addCategories, deleteCategories, editCategories, listCategories } from '@/api/sdk.gen';
import type { CategoryOut } from '@/api/types.gen';
import { zCategoryIn } from '@/api/zod.gen';

/** The form shows one photo box; the API has the key and the description side by side. */
const shape = ({ image, ...v }: Values) => ({
  ...v,
  imageKey: (image as Values | null)?.key ?? null,
  imageAlt: (image as Values | null)?.alt || null,
});

const BASIC: FieldSpec[] = [
  { type: 'text', name: 'name', label: 'Name' },
  { type: 'textarea', name: 'description', label: 'Description', hint: 'Optional. Shown at the top of its page', rows: 3 },
  { type: 'image', name: 'image', label: 'Photo', shape: SHAPES.category },
];

/** Main categories, each with its own sub-categories under it. */
export default function Categories() {
  const { data: rows, error, reload } = useLoad(listCategories);
  const [open, setOpen] = useState<string[]>([]);
  const [adding, setAdding] = useState<{ under?: CategoryOut }>();
  const [editing, setEditing] = useState<CategoryOut>();
  const [removing, setRemoving] = useState<CategoryOut>();
  if (!rows) return <Waiting error={error} />;

  const under = adding?.under;
  const toggle = (id: string) => setOpen(open.includes(id) ? open.filter((x) => x !== id) : [...open, id]);

  const branch = (parent: string | null, level: number) => (
    <ul>
      {childrenOf(rows, parent).map((c) => {
        const inside = childrenOf(rows, c.id).length;
        const isOpen = open.includes(c.id);
        return (
          <li key={c.id}>
            <div className={`tree-row ${level ? '' : 'main'}`} style={{ paddingLeft: 14 + level * 32 }}>
              {(level === 0 || c.image) && <Mini url={c.image?.url} />}
              <div className="what">
                {inside ? (
                  <button className="link-button name" aria-expanded={isOpen} onClick={() => toggle(c.id)}>
                    {c.name}
                    <span className="count">
                      {inside} {inside === 1 ? 'sub-category' : 'sub-categories'}
                    </span>
                  </button>
                ) : (
                  <span className="name">{c.name}</span>
                )}
                {!c.isActive && <span className="tag">Hidden</span>}
              </div>
              <div className="move">
                <button className="btn outline small" onClick={() => setAdding({ under: c })}>
                  Add sub-category<span className="hidden-text"> to {c.name}</span>
                </button>
                <button className="btn outline small" onClick={() => setEditing(c)}>
                  Edit<span className="hidden-text"> {c.name}</span>
                </button>
                <button className="btn small danger" onClick={() => setRemoving(c)}>
                  Remove<span className="hidden-text"> {c.name}</span>
                </button>
              </div>
            </div>
            {isOpen && inside > 0 && branch(c.id, level + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <Head title="Categories">
        <button className="btn" onClick={() => setAdding({})}>
          Add main category
        </button>
      </Head>
      <p className="quiet" style={{ marginBottom: 20 }}>
        Click a category to see what is inside it. A category appears in the shop once it has a product.
      </p>
      <div className="tree">{branch(null, 0)}</div>

      {adding && (
        <Modal
          title={under ? `Add sub-category to ${under.name}` : 'Add main category'}
          close={() => setAdding(undefined)}
        >
          <RecordForm
            panels={[{ fields: BASIC }]}
            schema={zCategoryIn}
            initial={{
              isActive: true,
              parentId: under?.id ?? null,
              sortOrder: Math.max(0, ...childrenOf(rows, under?.id ?? null).map((c) => c.sortOrder)) + 1, // comes last
            }}
            isNew
            shape={shape}
            save={(body) => addCategories({ body })}
            done={() => {
              if (under && !open.includes(under.id)) setOpen([...open, under.id]);
              setAdding(undefined);
              reload();
            }}
          />
        </Modal>
      )}
      {editing && (
        <Modal title={`Edit ${editing.name}`} close={() => setEditing(undefined)}>
          <RecordForm
            panels={[
              {
                fields: [
                  ...BASIC,
                  {
                    type: 'select',
                    name: 'parentId',
                    label: 'Belongs to',
                    hint: 'Change this only to move it somewhere else',
                    empty: 'Nothing, it is a main category',
                    options: categoryOptions(rows).filter(
                      (o) => o.value !== editing.id && !inTreeOrder(rows, editing.id).some((c) => c.id === o.value),
                    ),
                  },
                  { type: 'number', name: 'sortOrder', label: 'Order', hint: 'Smaller numbers come first' },
                  { type: 'toggle', name: 'isActive', label: 'Show in the shop' },
                ],
              },
            ]}
            schema={zCategoryIn}
            initial={{ ...editing }}
            shape={shape}
            save={(body) => editCategories({ path: { id: editing.id }, body })}
            done={() => {
              setEditing(undefined);
              reload();
            }}
          />
        </Modal>
      )}
      {removing && (
        <Confirm
          title="Remove this category?"
          yes="Remove"
          close={() => setRemoving(undefined)}
          run={async () => {
            const wrong = await act(deleteCategories({ path: { id: removing.id } }));
            if (!wrong) reload();
            return wrong;
          }}
        >
          <strong>{categoryPath(removing, rows)}</strong> will be removed for good. This only works when it has no products and no
          sub-categories.
        </Confirm>
      )}
    </>
  );
}
