'use client';
import NextImage from 'next/image';
import { type ReactNode, useEffect, useRef, useState } from 'react';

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

interface ModalProps {
  title: string;
  close: () => void;
  children: ReactNode;
  /** A short question instead of a form: smaller, and without the cross. */
  question?: boolean;
}

export function Modal({ title, close, children, question }: ModalProps) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className={`modal admin-modal ${question ? 'question' : ''}`}
      role={question ? 'alertdialog' : undefined}
      aria-label={title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // closing a file picker is not closing the form
        e.preventDefault();
        close();
      }}
    >
      {!question && (
        <button className="close" aria-label="Close" onClick={close}>
          ×
        </button>
      )}
      <h2 style={{ marginBottom: question ? 10 : 20 }}>{title}</h2>
      {children}
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  /** The word on the button that does it, for example "Remove" */
  yes: string;
  /** The word on the button that does nothing */
  no?: string;
  /** Does it, and answers with what went wrong or an empty text. */
  run: () => Promise<string>;
  close: () => void;
}

/** Asks before something is removed. Stays open with the reason when it is refused. */
export function Confirm({ title, children, yes, no = 'Cancel', run, close }: ConfirmProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  return (
    <Modal question title={title} close={() => !busy && close()}>
      <p className="about">{children}</p>
      {problem && (
        <p className="wrong" role="alert">
          {problem}
        </p>
      )}
      <div className="answers">
        <button type="button" className="btn outline" disabled={busy} onClick={close}>
          {no}
        </button>
        <button
          type="button"
          className="btn remove"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const wrong = await run();
            if (!wrong) return close();
            setProblem(wrong);
            setBusy(false);
          }}
        >
          {busy ? 'One moment' : yes}
        </button>
      </div>
    </Modal>
  );
}

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const when = (iso: string | null | undefined) => (iso ? date.format(new Date(iso)) : '');
