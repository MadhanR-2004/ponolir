'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Preview } from '@/admin/Preview';
import { SECTIONS } from '@/admin/sections';
import { Confirm, Head, Modal, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { deleteSection, editSection, orderSections, preview, sections } from '@/api/sdk.gen';
import type { SectionOut, SectionType } from '@/api/types.gen';
import { plain } from '@/components/Rich';

/** What tells two sections of the same kind apart: their title, or their first words. */
function words(s: SectionOut): string {
  const c = s.draftContent ?? s.content;
  if (typeof c.title === 'string') return plain(c.title);
  return Array.isArray(c.items) ? c.items.slice(0, 3).join(', ') : '';
}

export default function Homepage() {
  const router = useRouter();
  const { data, error, reload } = useLoad(async () => {
    const [all, shown] = await Promise.all([sections(), preview()]);
    if (!all.data || !shown.data) return { error: all.error ?? shown.error ?? {} };
    return { data: { rows: all.data, shown: shown.data } };
  });
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<SectionOut>();
  const shown = data?.shown;
  const told = useMemo(() => shown && { sections: shown }, [shown]);
  if (!data) return <Waiting error={error} />;
  const { rows } = data;
  const run = async (call: Promise<{ error?: unknown }>) => {
    setBusy(true);
    setProblem(await act(call));
    setBusy(false);
    reload();
  };
  const move = (from: number, to: number) => {
    const ids = rows.map((s) => s.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(orderSections({ body: { ids } }));
  };
  const state = (s: SectionOut) => {
    if (!s.isActive) return <span className="tag">Hidden</span>;
    if (!Object.keys(s.content).length) return <span className="tag wait">New, not in the shop yet</span>;
    if (s.draftContent) return <span className="tag wait">Has changes visitors do not see yet</span>;
    if (!data.shown.some((x) => x.id === s.id)) return <span className="tag wait">Left out: it has no pieces to show</span>;
    return <span className="tag good">In the shop</span>;
  };

  return (
    <>
      <Head title="Homepage">
        <Link href="/" target="_blank" className="btn outline">
          See it in the shop
        </Link>
        <button className="btn" onClick={() => setAdding(true)}>
          Add section
        </button>
      </Head>
      <p className="quiet" style={{ marginBottom: 20 }}>
        The homepage is made of these sections, from top to bottom. Choose one here, or click it in the preview, to change it.
      </p>
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      <div className="with-preview">
        <ol className="section-list">
          {rows.map((s, i) => {
            const name = `${SECTIONS[s.type].name}${words(s) && `, ${words(s)}`}`;
            return (
              <li key={s.id} className={s.isActive ? undefined : 'off'}>
                <Link href={`/admin/homepage/${s.id}`} className="what">
                  <strong>{SECTIONS[s.type].name}</strong>
                  {words(s) && <span className="quiet">{words(s)}</span>}
                </Link>
                {state(s)}
                <div className="move">
                  <Link href={`/admin/homepage/${s.id}`} className="btn small">
                    Edit<span className="hidden-text"> {name}</span>
                  </Link>
                  <button className="btn outline small" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                    Up<span className="hidden-text"> {name}</span>
                  </button>
                  <button className="btn outline small" disabled={busy || i === rows.length - 1} onClick={() => move(i, i + 1)}>
                    Down<span className="hidden-text"> {name}</span>
                  </button>
                  <button
                    className="btn outline small"
                    disabled={busy}
                    onClick={() => run(editSection({ path: { id: s.id }, body: { isActive: !s.isActive } }))}
                  >
                    {s.isActive ? 'Hide' : 'Show'}
                    <span className="hidden-text"> {name}</span>
                  </button>
                  <button className="btn small danger" disabled={busy} onClick={() => setRemoving(s)}>
                    Remove<span className="hidden-text"> {name}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        <Preview told={told} onPick={(id) => router.push(`/admin/homepage/${id}`)} />
      </div>
      {adding && (
        <Modal title="What do you want to add?" close={() => setAdding(false)}>
          <ul className="choices">
            {(Object.keys(SECTIONS) as SectionType[]).map((t) => (
              <li key={t}>
                <Link href={`/admin/homepage/new?type=${t}`}>
                  <strong>{SECTIONS[t].name}</strong>
                  <span className="quiet">{SECTIONS[t].about}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {removing && (
        <Confirm
          title="Remove this section?"
          yes="Remove"
          close={() => setRemoving(undefined)}
          run={async () => {
            const wrong = await act(deleteSection({ path: { id: removing.id } }));
            if (!wrong) reload();
            return wrong;
          }}
        >
          <strong>{words(removing) || SECTIONS[removing.type].name}</strong> will be removed from the homepage for good. To take it
          off for a while, choose Hide instead.
        </Confirm>
      )}
    </>
  );
}
