'use client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { type FieldErrors, check, errorsFrom } from '@/lib/forms';
import { Boxes } from './Boxes';
import { type FieldSpec, type Values, toSend } from './fields';
import { useLeaving } from './useLeaving';
import { Rules } from './required';
import { refreshShop } from './useLoad';
import { StarNote } from '@/components/Star';

export interface Panel {
  title?: string;
  /** Closed until it is opened, or until something inside needs attention. */
  folded?: boolean;
  fields: FieldSpec[];
}

type Button = 'main' | 'second';

interface Props<S extends z.ZodType, R> {
  panels: Panel[];
  /** The rules for the whole record, made from the API. */
  schema: S;
  initial: Values;
  /** Called with only the changes when something exists already, and with everything when it is new. */
  save: (body: z.output<S>, button: Button) => Promise<{ data?: R; error?: unknown }>;
  isNew?: boolean;
  done?: (data: R) => void;
  label?: string;
  /** Words of a second button, for example "Save for later". */
  second?: string;
  /** What is said after saving. */
  saved?: (button: Button) => string;
  /** Called with the record on every change, for a preview. */
  watch?: (record: Values) => void;
  /** Turns what is on the screen into the record, when their shapes differ. */
  shape?: (values: Values) => Values;
  /** Rules that depend on the answers in the form. */
  rules?: (values: Values) => FieldErrors;
  /** Errors from the API start with this, for example "content." */
  errorPrefix?: string;
  /** Where "Go back" leads, for a form with a page of its own. */
  back?: string;
  children?: ReactNode;
}

export function RecordForm<S extends z.ZodType, R>(p: Props<S, R>) {
  const [values, setValues] = useState(p.initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, setState] = useState<'ready' | 'changed' | 'busy' | 'saved'>('ready');
  const [pressed, setPressed] = useState<Button>('main');
  const { question, leave } = useLeaving(state === 'changed');
  const form = useRef<HTMLFormElement>(null);
  const specs = p.panels.flatMap((x) => x.fields);
  const record = (v: Values) => {
    const sent = toSend(specs, v);
    return p.shape ? p.shape(sent) : sent;
  };

  useEffect(() => {
    p.watch?.(record(values));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what is filled in matters
  }, [values]);

  function fail(found: FieldErrors) {
    setErrors(found);
    setState('changed');
    requestAnimationFrame(() => {
      const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], .wrong');
      first?.scrollIntoView({ block: 'center' });
      first?.focus();
    });
  }

  async function submit(button: Button) {
    if (state === 'busy') return;
    setPressed(button);
    const { data: all, errors: wrong } = check(p.schema, record(values), true);
    const more = p.rules?.(values) ?? {};
    if (wrong || Object.keys(more).length) return fail({ ...wrong, ...more });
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
      const { data, error } = await p.save(body as z.output<S>, button);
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
  const hasError = (x: Panel) => Object.keys(errors).some((path) => x.fields.some((f) => f.name === path.split(/[.[]/)[0]));
  return (
    <>
      <form
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const by = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          void submit(by?.value === 'second' ? 'second' : 'main');
        }}
      >
        <StarNote />
        <Rules.Provider value={p.schema}>
          {p.panels.map((x, i) => (
            <Box key={i} panel={x} plain={p.panels.length === 1} wrong={hasError(x)}>
              <div className="form">
                <Boxes
                  specs={x.fields}
                  values={values}
                  errors={errors}
                  onChange={(v) => {
                    setValues((now) => ({ ...now, ...v }));
                    // A message goes away as soon as its field is changed: "sizes[0].size" belongs to "sizes".
                    const changed = (path: string) => v[path.split(/[.[]/)[0]!] !== values[path.split(/[.[]/)[0]!];
                    setErrors((now) => Object.fromEntries(Object.entries(now).filter(([path]) => !changed(path))));
                    setState('changed');
                  }}
                />
              </div>
            </Box>
          ))}
        </Rules.Provider>
        <div className="save-bar">
          <button className="btn" disabled={state === 'busy'}>
            {state === 'busy' && pressed === 'main' ? 'Saving' : (p.label ?? 'Save')}
          </button>
          {p.second && (
            <button className="btn outline" value="second" disabled={state === 'busy'}>
              {state === 'busy' && pressed === 'second' ? 'Saving' : p.second}
            </button>
          )}
          {p.back && (
            <button
              type="button"
              className="btn outline"
              disabled={state === 'busy'}
              onClick={() => leave(p.back!)}
            >
              {state === 'changed' ? 'Discard changes' : 'Go back'}
            </button>
          )}
          {p.children}
          <span role="status">{state === 'saved' && (p.saved?.(pressed) ?? 'Saved')}</span>
          {count > 0 && (
            <span className="wrong" role="alert">
              {errors[''] ?? (count === 1 ? Object.values(errors)[0] : `${count} fields need your attention`)}
            </span>
          )}
        </div>
      </form>
      {question}
    </>
  );
}

function Box({ panel, plain, wrong, children }: { panel: Panel; plain: boolean; wrong: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (panel.folded)
    return (
      <details className="panel folded" open={open || wrong} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{panel.title}</summary>
        {children}
      </details>
    );
  return (
    <section className={plain ? undefined : 'panel'}>
      {panel.title && <h2>{panel.title}</h2>}
      {children}
    </section>
  );
}
