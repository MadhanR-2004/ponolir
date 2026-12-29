'use client';
import NextImage from 'next/image';
import { type ReactNode, useEffect, useRef } from 'react';

export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="admin-head">
      <h1>{title}</h1>
      <div className="move">{children}</div>
    </div>
  );
}

export function Waiting({ error }: { error?: string }) {
  return error ? (
    <p className="wrong" role="alert">
      {error}
    </p>
  ) : (
    <p role="status" className="quiet">
      Loading
    </p>
  );
}

export function Mini({ url }: { url?: string | null }) {
  return <div className="photo mini">{url && <NextImage src={url} alt="" fill sizes="44px" />}</div>;
}

export function Pager({ page, limit, total, go }: { page: number; limit: number; total: number; go: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pager">
      <span className="quiet">
        {total} in total{last > 1 && `, page ${page} of ${last}`}
      </span>
      {last > 1 && (
        <span className="move">
          <button className="btn outline small" disabled={page <= 1} onClick={() => go(page - 1)}>
            Previous
          </button>
          <button className="btn outline small" disabled={page >= last} onClick={() => go(page + 1)}>
            Next
          </button>
        </span>
      )}
    </div>
  );
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="modal admin-modal"
      aria-label={title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // closing a file picker is not closing the form
        e.preventDefault();
        close();
      }}
    >
      <button className="close" aria-label="Close" onClick={close}>
        ×
      </button>
      <h2 style={{ marginBottom: 20 }}>{title}</h2>
      {children}
    </dialog>
  );
}

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const when = (iso: string | null | undefined) => (iso ? date.format(new Date(iso)) : '');
