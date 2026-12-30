'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useCallback, useEffect, useRef, useState } from 'react';
import { Preview, type Told } from '@/admin/Preview';
import { RecordForm } from '@/admin/RecordForm';
import type { Values } from '@/admin/fields';
import { categoryOptions, placeOptions } from '@/admin/options';
import { type Choices, SECTIONS } from '@/admin/sections';
import { Confirm, Head, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import {
  addSection,
  discardSection,
  editSection,
  listCategories,
  listCollections,
  listPages,
  publishSection,
  sections,
  trySection,
} from '@/api/sdk.gen';
import type { SectionOut, SectionType } from '@/api/types.gen';
import { zSectionType } from '@/api/zod.gen';
import { plain } from '@/components/Rich';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <Editor id={use(params).id} />
    </Suspense>
  );
}

function Editor({ id }: { id: string }) {
  const wanted = zSectionType.safeParse(useSearchParams().get('type')).data;
  const [round, setRound] = useState(0); // a new form after changes are thrown away
  const { data, error, reload } = useLoad(async () => {
    const [all, categories, collections, pages] = await Promise.all([sections(), listCategories(), listCollections(), listPages()]);
    if (!all.data || !categories.data || !collections.data || !pages.data)
      return { error: all.error ?? categories.error ?? collections.error ?? pages.error ?? {} };
    const choices = {
      categories: categoryOptions(categories.data),
      collections: collections.data.map((c) => ({ value: c.id, label: c.name })),
      places: placeOptions(categories.data, collections.data, pages.data),
    };
    return { data: { section: all.data.find((s) => s.id === id), choices, round } };
  }, `${id}${round}`);
  if (!data) return <Waiting error={error} />;
  const type = data.section?.type ?? wanted;
  if (!type || (id !== 'new' && !data.section)) return <Waiting error="This section no longer exists" />;
  return (
    <SectionForm
      key={`${data.section?.id}${data.round}`}
      section={data.section}
      choices={data.choices}
      type={type}
      reload={reload}
      restart={() => setRound((n) => n + 1)}
    />
  );
}

interface FormProps {
  type: SectionType;
  section?: SectionOut;
  choices: Omit<Choices, 'arranged'>;
  reload: () => void;
  restart: () => void;
}

function SectionForm({ type, section, choices, reload, restart }: FormProps) {
  const router = useRouter();
  const [discarding, setDiscarding] = useState(false);
  const { told, empty, watch, again } = useTry(type);
  const added = useRef<string>(undefined); // so that a second press never adds the section twice
  const kind = SECTIONS[type];
  const fields = kind.fields({ ...choices, arranged: again });
  const more = fields.filter((f) => f.more);

  async function save(content: Values, now: boolean) {
    const id = section?.id ?? added.current;
    const name = (typeof content.title === 'string' && plain(content.title).slice(0, 200)) || kind.name;
    const result = id
      ? await editSection({ path: { id }, body: { name, content, ...(now && { isActive: true }) } })
      : await addSection({ body: { type, name, content } });
    if (!result.data) return result;
    added.current = result.data.id;
    return now ? publishSection({ path: { id: result.data.id } }) : result;
  }

  return (
    <>
      <Link href="/admin/homepage" className="back underlined">
        Back to the homepage sections
      </Link>
      <Head title={section ? kind.name : `Add: ${kind.name.toLowerCase()}`} />
      {section && (section.draftContent || !section.isActive) && (
        <div className="notice move" style={{ marginBottom: 20, alignItems: 'center' }}>
          <span>
            {section.isActive
              ? 'You saved changes that visitors do not see yet.'
              : 'This section is hidden. Save and show it to put it in the shop.'}
          </span>
          {section.draftContent && Object.keys(section.content).length > 0 && (
            <button className="btn outline small" onClick={() => setDiscarding(true)}>
              Throw away changes
            </button>
          )}
        </div>
      )}
      {section && discarding && (
        <Confirm
          title="Throw away your changes?"
          yes="Throw away"
          close={() => setDiscarding(false)}
          run={async () => {
            const wrong = await act(discardSection({ path: { id: section.id } }));
            if (!wrong) restart();
            return wrong;
          }}
        >
          This section goes back to what visitors see now. The changes they do not see yet will be lost.
        </Confirm>
      )}
      <div className="with-preview">
        <RecordForm
          panels={[
            { fields: fields.filter((f) => !f.more) },
            ...(more.length ? [{ title: 'More options', folded: true, fields: more }] : []),
          ]}
          schema={kind.schema}
          initial={section ? ((section.draftContent ?? section.content) as Values) : kind.start}
          isNew
          errorPrefix="content."
          label="Save and show in the shop"
          second="Save for later"
          saved={(button) => (button === 'main' ? 'Saved. Visitors see it now.' : 'Saved. Visitors do not see it yet.')}
          watch={watch}
          save={(content, button) => save(content as Values, button === 'main')}
          done={(saved) => (section ? reload() : router.replace(`/admin/homepage/${saved.id}`))}
        />
        <Preview told={told} empty={empty} />
      </div>
    </>
  );
}

/** Asks the API how the section looks with what is typed now. Nothing is saved. */
function useTry(type: SectionType) {
  const [told, setTold] = useState<Told>();
  const [empty, setEmpty] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef(0);
  const latest = useRef<Values>({});
  useEffect(() => () => clearTimeout(timer.current), []);
  const watch = useCallback(
    (content: Values) => {
      clearTimeout(timer.current);
      latest.current = content;
      const round = ++last.current;
      timer.current = setTimeout(async () => {
        const { data, error } = await trySection({ body: { type, content } }).catch(() => ({ data: undefined, error: {} }));
        if (round !== last.current) return; // something newer is on its way
        if (data) setTold({ sections: [data] });
        setEmpty(
          data ? '' : error ? 'Fill in the rest of the form to see it here.' : 'There are no pieces to show here yet, so the shop leaves this section out.',
        );
      }, 350);
    },
    [type],
  );
  return { told, empty, watch, again: () => watch(latest.current) };
}
