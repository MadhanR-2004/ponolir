'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useState } from 'react';
import { z } from 'zod';
import { RecordForm } from '@/admin/RecordForm';
import type { Values } from '@/admin/fields';
import { categoryOptions } from '@/admin/options';
import { SECTIONS } from '@/admin/sections';
import { Head, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import {
  addSection,
  discardSection,
  editSection,
  listCategories,
  listCollections,
  publishSection,
  sections,
} from '@/api/sdk.gen';
import type { SectionOut, SectionType } from '@/api/types.gen';
import { zSectionType } from '@/api/zod.gen';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <Editor id={use(params).id} />
    </Suspense>
  );
}

function Editor({ id }: { id: string }) {
  const wanted = zSectionType.safeParse(useSearchParams().get('type')).data;
  const { data, error, reload } = useLoad(async () => {
    const [all, categories, collections] = await Promise.all([sections(), listCategories(), listCollections()]);
    const wrong = all.error ?? categories.error ?? collections.error;
    if (!all.data || !categories.data || !collections.data) return { error: wrong ?? {} };
    const choices = {
      categories: categoryOptions(categories.data),
      collections: collections.data.map((c) => ({ value: c.id, label: c.name })),
    };
    return { data: { section: all.data.find((s) => s.id === id), choices } };
  }, id);
  if (!data) return <Waiting error={error} />;
  const type = data.section?.type ?? wanted;
  if (!type || (id !== 'new' && !data.section)) return <Waiting error="This section no longer exists" />;
  return <SectionForm key={`${data.section?.id}${JSON.stringify(data.section?.draftContent)}`} {...data} type={type} reload={reload} />;
}

interface FormProps {
  type: SectionType;
  section?: SectionOut;
  choices: Parameters<(typeof SECTIONS)['hero']['fields']>[0];
  reload: () => void;
}

function SectionForm({ type, section, choices, reload }: FormProps) {
  const router = useRouter();
  const [problem, setProblem] = useState('');
  const kind = SECTIONS[type];
  const content = (section?.draftContent ?? section?.content ?? {}) as Values;
  const run = async (call: Promise<{ error?: unknown }>) => {
    const wrong = await act(call);
    setProblem(wrong);
    if (!wrong) reload();
  };

  return (
    <>
      <Head title={section?.name ?? `Add: ${kind.name.toLowerCase()}`} />
      {section?.draftContent && (
        <div className="notice move" style={{ marginBottom: 20, alignItems: 'center' }}>
          <span>These changes are saved but visitors do not see them yet.</span>
          <button className="btn small" onClick={() => run(publishSection({ path: { id: section.id } }))}>
            Publish
          </button>
          {Object.keys(section.content).length > 0 && (
            <button
              className="btn outline small"
              onClick={() => confirm('Go back to what visitors see now?') && run(discardSection({ path: { id: section.id } }))}
            >
              Throw away changes
            </button>
          )}
        </div>
      )}
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      <RecordForm
        panels={[
          { fields: [{ type: 'text', name: 'sectionName', label: 'Name in this admin', hint: 'Visitors do not see this' }] },
          { fields: kind.fields(choices) },
        ]}
        schema={z.intersection(z.object({ sectionName: z.string().max(200) }), kind.schema as z.ZodObject)}
        initial={{ ...(section ? content : kind.start), sectionName: section?.name ?? kind.name }}
        isNew
        errorPrefix="content."
        label={section ? 'Save changes' : 'Save as a draft'}
        save={(all) => {
          const { sectionName: name, ...body } = all as Values;
          return section
            ? editSection({ path: { id: section.id }, body: { name: name as string, content: body } })
            : addSection({ body: { type, name: name as string, content: body } });
        }}
        done={(saved) => (section ? reload() : router.replace(`/admin/homepage/${saved.id}`))}
      />
    </>
  );
}
