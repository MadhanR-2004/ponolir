'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Confirm, Head, Waiting, when } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { deletePages, editPages, listPages } from '@/api/sdk.gen';
import type { PageOut } from '@/api/types.gen';

export default function Pages() {
  const { data, error, reload } = useLoad(listPages);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<PageOut>();
  if (!data) return <Waiting error={error} />;
  const show = async (r: PageOut) => {
    setBusy(true);
    const status = r.status === 'published' ? 'draft' : 'published';
    setProblem(await act(editPages({ path: { id: r.id }, body: { status } })));
    setBusy(false);
    reload();
  };

  return (
    <>
      <Head title="Pages">
        <Link href="/admin/pages/new" className="btn">
          Add page
        </Link>
      </Head>
      <p className="quiet" style={{ marginBottom: 20 }}>
        Pages with text, such as Care, Shipping and Privacy. The links at the bottom of the shop show only the pages that are in the
        shop.
      </p>
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      <div className="table-box">
        <table>
          <tbody>
            {data.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link className="name" href={`/admin/pages/${r.id}`}>
                    {r.title}
                  </Link>
                  <div className="quiet">{r.body.trim() ? `Changed ${when(r.updatedAt)}` : 'No text yet'}</div>
                </td>
                <td>
                  <span className={`tag ${r.status === 'published' ? 'good' : ''}`}>
                    {r.status === 'published' ? 'In the shop' : 'Hidden'}
                  </span>
                </td>
                <td className="end">
                  {r.status === 'published' && (
                    <>
                      <Link href={`/pages/${r.slug}`} target="_blank" className="btn outline small">
                        See it<span className="hidden-text"> {r.title}</span>
                      </Link>{' '}
                    </>
                  )}
                  <Link href={`/admin/pages/${r.id}`} className="btn small">
                    Edit<span className="hidden-text"> {r.title}</span>
                  </Link>{' '}
                  <button className="btn outline small" disabled={busy} onClick={() => show(r)}>
                    {r.status === 'published' ? 'Hide' : 'Show'}
                    <span className="hidden-text"> {r.title}</span>
                  </button>{' '}
                  <button className="btn small danger" disabled={busy} onClick={() => setRemoving(r)}>
                    Remove<span className="hidden-text"> {r.title}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {removing && (
        <Confirm
          title="Remove this page?"
          yes="Remove"
          close={() => setRemoving(undefined)}
          run={async () => {
            const wrong = await act(deletePages({ path: { id: removing.id } }));
            if (!wrong) reload();
            return wrong;
          }}
        >
          <strong>{removing.title}</strong> will be removed for good. To take it out of the shop for a while, choose Hide instead.
        </Confirm>
      )}
    </>
  );
}
