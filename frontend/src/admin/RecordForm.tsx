'use client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { type FieldErrors, check, errorsFrom } from '@/lib/forms';
import { Boxes } from './Boxes';
import { type FieldSpec, type Values, toSend } from './fields';
import { refreshShop } from './useLoad';

export interface Panel {
  title?: string;
  fields: FieldSpec[];
}

interface Props<S extends z.ZodType, R> {
  panels: Panel[];
  /** The rules for the whole record, made from the API. */
  schema: S;
  initial: Values;
  /** Called with only the changes when something exists already, and with everything when it is new. */
  save: (body: z.output<S>) => Promise<{ data?: R; error?: unknown }>;
  isNew?: boolean;
  done?: (data: R) => void;
  label?: string;
  /** Turns what is on the screen into the record, when their shapes differ. */
  shape?: (values: Values) => Values;
  /** Errors from the API start with this, for example "content." */
  errorPrefix?: string;
  children?: ReactNode;
}

export function RecordForm<S extends z.ZodType, R>(p: Props<S, R>) {
  const [values, setValues] = useState(p.initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, setState] = useState<'ready' | 'changed' | 'busy' | 'saved'>('ready');
  const form = useRef<HTMLFormElement>(null);
  const specs = p.panels.flatMap((x) => x.fields);
  const record = (v: Values) => {
    const sent = toSend(specs, v);
    return p.shape ? p.shape(sent) : sent;
  };

  useEffect(() => {
    if (state !== 'changed') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [state]);

  function fail(found: FieldErrors) {
    setErrors(found);
    setState('changed');
    requestAnimationFrame(() => {
      const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], .wrong');
      first?.scrollIntoView({ block: 'center' });
      first?.focus();
    });
  }

  async function submit() {
    if (state === 'busy') return;
    const { data: all, errors: wrong } = check(p.schema, record(values), true);
    if (wrong) return fail(wrong);
    let body = all as Values;
    if (!p.isNew) {
      const before = (p.schema.safeParse(record(p.initial)).data ?? {}) as Values;
      body = Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
      if (!Object.keys(body).length) {
        setState('saved');
        return p.done?.(p.initial as R); // nothing changed, so there is nothing to send
      }
    }
    setState('busy');
    setErrors({});
    try {
      const { data, error } = await p.save(body as z.output<S>);
      if (error !== undefined || data === undefined) {
        const cut = p.errorPrefix ?? '';
        const found = Object.entries(errorsFrom(error)).map(([k, v]) => [k.startsWith(cut) ? k.slice(cut.length) : k, v]);
        return fail(Object.fromEntries(found));
      }
      void refreshShop();
      setState('saved');
      p.done?.(data);
    } catch {
      fail(errorsFrom(undefined));
    }
  }

  const count = Object.keys(errors).length;
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {p.panels.map((x, i) => (
        <section key={i} className={p.panels.length > 1 ? 'panel' : undefined}>
          {x.title && <h2>{x.title}</h2>}
          <div className="form">
            <Boxes
              specs={x.fields}
              values={values}
              errors={errors}
              onChange={(v) => {
                setValues((now) => ({ ...now, ...v }));
                setState('changed');
              }}
            />
          </div>
        </section>
      ))}
      <div className="save-bar">
        <button className="btn" disabled={state === 'busy'}>
          {state === 'busy' ? 'Saving' : (p.label ?? 'Save')}
        </button>
        {p.children}
        <span role="status">{state === 'saved' && 'Saved'}</span>
        {count > 0 && (
          <span className="wrong" role="alert">
            {errors[''] ?? (count === 1 ? Object.values(errors)[0] : `${count} fields need your attention`)}
          </span>
        )}
      </div>
    </form>
  );
}
