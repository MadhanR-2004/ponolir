'use client';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { listProducts } from '@/api/sdk.gen';
import type { ProductRow } from '@/api/types.gen';
import { Mini, Modal } from './ui';
import { useLeaving } from './useLeaving';
import { useLoad } from './useLoad';

const MAX = 200;

interface Props {
  start: ProductRow[];
  /** Sends the chosen pieces in their order, and answers with what went wrong or an empty text. */
  save: (ids: string[]) => Promise<string>;
  /** Where "Go back" leads, on a page of its own. */
  back?: string;
  /** Opens in a window with this title instead, and closes after saving. */
  window?: { title: string; close: () => void };
}

/** Pieces chosen and arranged by hand, for a collection and for New arrivals. */
export function PieceChooser({ start, save: send, back = '/admin', window }: Props) {
  const [rows, setRows] = useState(start);
  const [typed, setTyped] = useState('');
  const [state, setState] = useState<'ready' | 'changed' | 'saved'>('ready');
  const { question, leave } = useLeaving(state === 'changed');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useDeferredValue(typed.trim());
  const { data: found } = useLoad(() => listProducts({ query: { q: q || undefined, status: 'published', limit: 12 } }), q);
  const others = found?.items.filter((p) => !rows.some((r) => r.id === p.id)) ?? [];

  const change = (next: ProductRow[]) => {
    setRows(next);
    setState('changed');
  };
  const move = (from: number, to: number) => {
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  async function save() {
    setBusy(true);
    const wrong = await send(rows.map((r) => r.id));
    setBusy(false);
    setProblem(wrong);
    setState(wrong ? 'changed' : 'saved');
    if (!wrong) window?.close();
  }

  const way = window?.close ?? back;
  const body = (
    <>
      <section className="panel">
        <h2>Chosen, in this order</h2>
        {rows.length === 0 && <p className="quiet">Nothing chosen yet. Add pieces from the list below.</p>}
        {rows.length > 0 && (
          <div className="table-box pieces">
            <table>
              <tbody>
                {rows.map((p, i) => (
                  <Row key={p.id} p={p}>
                    <button type="button" className="btn outline small" disabled={i === 0} onClick={() => move(i, i - 1)}>
                      Up<span className="hidden-text"> {p.name}</span>
                    </button>{' '}
                    <button type="button" className="btn outline small" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>
                      Down<span className="hidden-text"> {p.name}</span>
                    </button>{' '}
                    <button type="button" className="btn small danger" onClick={() => change(rows.filter((r) => r.id !== p.id))}>
                      Remove<span className="hidden-text"> {p.name}</span>
                    </button>
                  </Row>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel">
        <h2>Add pieces</h2>
        <div className="tools-row">
          <div className="field">
            <label htmlFor="q">Find by name</label>
            <input id="q" type="search" maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        </div>
        <div className="table-box pieces">
          <table>
            <tbody>
              {others.map((p) => (
                <Row key={p.id} p={p}>
                  <button type="button" className="btn outline small" disabled={rows.length >= MAX} onClick={() => change([...rows, p])}>
                    Add<span className="hidden-text"> {p.name}</span>
                  </button>
                </Row>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="save-bar">
        <button type="button" className="btn" onClick={save} disabled={busy}>
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" className="btn outline" onClick={() => leave(way)} disabled={busy}>
          {state === 'changed' ? 'Discard changes' : window ? 'Close' : 'Go back'}
        </button>
        <span role="status">{state === 'changed' ? 'Not saved yet' : state === 'saved' && 'Saved'}</span>
        {problem && <span className="wrong">{problem}</span>}
      </div>
    </>
  );
  return (
    <>
      {window ? (
        <Modal title={window.title} close={() => !busy && leave(way)}>
          {body}
        </Modal>
      ) : (
        body
      )}
      {question}
    </>
  );
}

function Row({ p, children }: { p: ProductRow; children: ReactNode }) {
  return (
    <tr>
      <td style={{ width: 72 }}>
        <Mini url={p.image?.url} />
      </td>
      <td>
        {p.name}
        <div className="quiet">
          {p.category}
          {p.status !== 'published' && ', not in the shop now'}
        </div>
      </td>
      <td className="end">{children}</td>
    </tr>
  );
}
