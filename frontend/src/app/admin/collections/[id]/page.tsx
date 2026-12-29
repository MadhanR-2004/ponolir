'use client';
import { use, useDeferredValue, useState } from 'react';
import { Head, Mini, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { collectionProducts, listProducts, setCollectionProducts } from '@/api/sdk.gen';
import type { ProductRow } from '@/api/types.gen';
import { metalName } from '@/lib/format';

const MAX = 200;

export default function CollectionPieces({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLoad(() => collectionProducts({ path: { id } }), id);
  return data ? <Chooser id={id} start={data} /> : <Waiting error={error} />;
}

function Chooser({ id, start }: { id: string; start: ProductRow[] }) {
  const [rows, setRows] = useState(start);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useDeferredValue(typed.trim());
  const { data: found } = useLoad(() => listProducts({ query: { q: q || undefined, status: 'published', limit: 12 } }), q);
  const others = found?.items.filter((p) => !rows.some((r) => r.id === p.id)) ?? [];

  const change = (next: ProductRow[]) => {
    setRows(next);
    setMessage('Not saved yet');
  };
  const move = (from: number, to: number) => {
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  async function save() {
    setBusy(true);
    const wrong = await act(setCollectionProducts({ path: { id }, body: { ids: rows.map((r) => r.id) } }));
    setBusy(false);
    setProblem(wrong);
    setMessage(wrong ? 'Not saved yet' : 'Saved');
  }

  return (
    <>
      <Head title="Pieces in this collection" />
      <section className="panel">
        <h2>Chosen, in this order</h2>
        {rows.length === 0 && <p className="quiet">Nothing chosen yet. Add pieces from the list below.</p>}
        {rows.length > 0 && (
          <div className="table-box">
            <table>
              <tbody>
                {rows.map((p, i) => (
                  <Row key={p.id} p={p}>
                    <button className="btn outline small" disabled={i === 0} onClick={() => move(i, i - 1)}>
                      Up<span className="hidden-text"> {p.name}</span>
                    </button>{' '}
                    <button className="btn outline small" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>
                      Down<span className="hidden-text"> {p.name}</span>
                    </button>{' '}
                    <button className="btn small danger" onClick={() => change(rows.filter((r) => r.id !== p.id))}>
                      Remove<span className="hidden-text"> {p.name}</span>
                    </button>
                  </Row>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="save-bar">
          <button className="btn" onClick={save} disabled={busy}>
            {busy ? 'Saving' : 'Save'}
          </button>
          <span role="status">{message}</span>
          {problem && <span className="wrong">{problem}</span>}
        </div>
      </section>
      <section className="panel">
        <h2>Add pieces</h2>
        <div className="tools-row">
          <div className="field">
            <label htmlFor="q">Find by name</label>
            <input id="q" type="search" maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        </div>
        <div className="table-box">
          <table>
            <tbody>
              {others.map((p) => (
                <Row key={p.id} p={p}>
                  <button className="btn outline small" disabled={rows.length >= MAX} onClick={() => change([...rows, p])}>
                    Add<span className="hidden-text"> {p.name}</span>
                  </button>
                </Row>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Row({ p, children }: { p: ProductRow; children: React.ReactNode }) {
  return (
    <tr>
      <td style={{ width: 72 }}>
        <Mini url={p.image?.url} />
      </td>
      <td>
        {p.name}
        <div className="quiet">
          {metalName(p.metal, p.purity)}
          {p.status !== 'published' && ', not in the shop now'}
        </div>
      </td>
      <td className="end">{children}</td>
    </tr>
  );
}
