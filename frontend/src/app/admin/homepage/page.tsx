'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SECTIONS } from '@/admin/sections';
import { Head, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { deleteSection, editSection, orderSections, sections } from '@/api/sdk.gen';
import type { SectionOut, SectionType } from '@/api/types.gen';
import { Select } from '@/components/Select';

export default function Homepage() {
  const router = useRouter();
  const { data, error, reload } = useLoad(sections);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (call: Promise<{ error?: unknown }>) => {
    setBusy(true);
    setProblem(await act(call));
    setBusy(false);
    reload();
  };
  if (!data) return <Waiting error={error} />;
  const move = (from: number, to: number) => {
    const ids = data.map((s) => s.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(orderSections({ body: { ids } }));
  };
  const state = (s: SectionOut) => {
    if (!s.isActive) return <span className="tag">Hidden</span>;
    if (!Object.keys(s.content).length) return <span className="tag wait">New, not published</span>;
    if (s.draftContent) return <span className="tag wait">Changes not published</span>;
    return <span className="tag good">On the homepage</span>;
  };

  return (
    <>
      <Head title="Homepage">
        <Link href="/admin/homepage/preview" className="btn outline">
          Preview
        </Link>
        <Select
          className="btn light"
          aria-label="Add a section"
          value=""
          onChange={(type) => router.push(`/admin/homepage/new?type=${type}`)}
          options={[
            { value: '', label: 'Add section' },
            ...(Object.keys(SECTIONS) as SectionType[]).map((t) => ({ value: t, label: SECTIONS[t].name })),
          ]}
        />
      </Head>
      <p className="quiet" style={{ marginBottom: 20 }}>
        Visitors see the sections in this order. Changes to the words and photos stay private until you publish them.
      </p>
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      <div className="table-box">
        <table>
          <tbody>
            {data.map((s, i) => (
              <tr key={s.id}>
                <td>
                  <Link className="name" href={`/admin/homepage/${s.id}`}>
                    {s.name}
                  </Link>
                  <div className="quiet">{SECTIONS[s.type].name}</div>
                </td>
                <td>{state(s)}</td>
                <td className="end">
                  <button className="btn outline small" disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                    Up<span className="hidden-text"> {s.name}</span>
                  </button>{' '}
                  <button className="btn outline small" disabled={busy || i === data.length - 1} onClick={() => move(i, i + 1)}>
                    Down<span className="hidden-text"> {s.name}</span>
                  </button>{' '}
                  <button
                    className="btn outline small"
                    disabled={busy}
                    onClick={() => run(editSection({ path: { id: s.id }, body: { isActive: !s.isActive } }))}
                  >
                    {s.isActive ? 'Hide' : 'Show'}
                    <span className="hidden-text"> {s.name}</span>
                  </button>{' '}
                  <button
                    className="btn small danger"
                    disabled={busy}
                    onClick={() => confirm(`Remove "${s.name}" for good?`) && run(deleteSection({ path: { id: s.id } }))}
                  >
                    Remove<span className="hidden-text"> {s.name}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
