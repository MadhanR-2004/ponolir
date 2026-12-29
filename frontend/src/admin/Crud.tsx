'use client';
import { type ReactNode, useState } from 'react';
import type { z } from 'zod';
import { RecordForm } from './RecordForm';
import type { FieldSpec, Values } from './fields';
import { Head, Modal, Waiting } from './ui';
import { act, useLoad } from './useLoad';

type Answer<T> = Promise<{ data?: T; error?: unknown }>;

interface Props<T extends { id: string }, S extends z.ZodType> {
  title: string;
  /** "category", as in "Add category" */
  one: string;
  schema: S;
  fields: (rows: T[], row?: T) => FieldSpec[];
  columns: { name: string; show: (row: T, rows: T[]) => ReactNode }[];
  sort?: (rows: T[]) => T[];
  label: (row: T, rows: T[]) => string;
  load: () => Answer<T[]>;
  add: (body: z.output<S>) => Answer<T>;
  edit: (id: string, body: z.output<S>) => Answer<T>;
  remove: (id: string) => Promise<{ error?: unknown }>;
  start: Values;
  open?: (row: T) => Values;
  shape?: (values: Values) => Values;
  more?: (row: T) => ReactNode;
  intro?: string;
}

/** A table with add, edit and remove. Used for categories, collections and pages. */
export function Crud<T extends { id: string }, S extends z.ZodType>(p: Props<T, S>) {
  const { data, error, reload } = useLoad(p.load);
  const [open, setOpen] = useState<T | 'new'>();
  const [problem, setProblem] = useState('');
  if (!data) return <Waiting error={error} />;
  const rows = p.sort ? p.sort(data) : data;
  const row = open === 'new' ? undefined : open;

  return (
    <>
      <Head title={p.title}>
        <button className="btn" onClick={() => setOpen('new')}>
          Add {p.one}
        </button>
      </Head>
      {p.intro && <p className="quiet" style={{ marginBottom: 20 }}>{p.intro}</p>}
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              {p.columns.map((c) => (
                <th key={c.name}>{c.name}</th>
              ))}
              <th className="end">
                <span className="hidden-text">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <button className="link-button name" onClick={() => setOpen(r)}>
                    {p.label(r, rows)}
                  </button>
                </td>
                {p.columns.map((c) => (
                  <td key={c.name}>{c.show(r, rows)}</td>
                ))}
                <td className="end">
                  {p.more?.(r)}{' '}
                  <button
                    className="btn small danger"
                    onClick={async () => {
                      if (!confirm(`Remove "${p.label(r, rows)}"?`)) return;
                      setProblem(await act(p.remove(r.id)));
                      reload();
                    }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal title={row ? `Edit ${p.one}` : `Add ${p.one}`} close={() => setOpen(undefined)}>
          <RecordForm
            panels={[{ fields: p.fields(rows, row) }]}
            schema={p.schema}
            initial={row ? (p.open?.(row) ?? { ...row }) : p.start}
            isNew={!row}
            shape={p.shape}
            save={(body) => (row ? p.edit(row.id, body) : p.add(body))}
            done={() => {
              setOpen(undefined);
              setProblem('');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
