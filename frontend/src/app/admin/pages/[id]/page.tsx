'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useState } from 'react';
import { Preview, type Told } from '@/admin/Preview';
import { RecordForm } from '@/admin/RecordForm';
import type { FieldSpec, Values } from '@/admin/fields';
import { Head, Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { addPages, editPages, listPages } from '@/api/sdk.gen';
import type { PageOut } from '@/api/types.gen';
import { zPageIn } from '@/api/zod.gen';

const FIELDS: FieldSpec[] = [
  { type: 'text', name: 'title', label: 'Title' },
  {
    type: 'textarea',
    name: 'body',
    label: 'Text',
    rows: 18,
    keepEmpty: true,
    tools: 'page',
    hint: 'Click a line and press Heading or List to change it. Leave an empty line between paragraphs.',
  },
];

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, reload } = useLoad(listPages, id);
  if (!data) return <Waiting error={error} />;
  const page = data.find((r) => r.id === id);
  if (!page && id !== 'new') return <Waiting error="This page no longer exists" />;
  return <PageForm key={id} page={page} reload={reload} />;
}

function PageForm({ page, reload }: { page?: PageOut; reload: () => void }) {
  const router = useRouter();
  const [told, setTold] = useState<Told>();
  const watch = useCallback(
    (v: Values) => setTold({ page: { title: String(v.title ?? ''), body: String(v.body ?? '') } }),
    [],
  );
  return (
    <>
      <Link href="/admin/pages" className="back underlined">
        Back to the pages
      </Link>
      <Head title={page?.title ?? 'Add page'}>
        {page?.status === 'published' && (
          <Link href={`/pages/${page.slug}`} target="_blank" className="btn outline">
            See it in the shop
          </Link>
        )}
      </Head>
      <div className="with-preview">
        <RecordForm
          panels={[{ fields: FIELDS }]}
          schema={zPageIn}
          initial={{ title: page?.title ?? '', body: page?.body ?? '' }}
          isNew
          label="Save and show in the shop"
          second={page?.status === 'published' ? 'Save and hide' : 'Save and keep hidden'}
          saved={(button) => (button === 'main' ? 'Saved. Visitors see it now.' : 'Saved. Visitors do not see this page.')}
          watch={watch}
          back="/admin/pages"
          save={(v, button) => {
            const body = { ...v, status: button === 'main' ? ('published' as const) : ('draft' as const) };
            return page ? editPages({ path: { id: page.id }, body }) : addPages({ body });
          }}
          done={(saved) => (page ? reload() : router.replace(`/admin/pages/${saved.id}`))}
        />
        <Preview told={told} />
      </div>
    </>
  );
}
