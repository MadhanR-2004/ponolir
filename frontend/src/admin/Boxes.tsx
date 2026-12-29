'use client';
import { type ReactNode, useId, useState } from 'react';
import { startUpload } from '@/api/sdk.gen';
import type { UploadIn } from '@/api/types.gen';
import { zUploadIn } from '@/api/zod.gen';
import { type FieldErrors, check, errorsFrom } from '@/lib/forms';
import { toPaise } from '@/lib/format';
import { type FieldSpec, type Values, newItem } from './fields';
import { Select } from '@/components/Select';

interface Props {
  specs: FieldSpec[];
  values: Values;
  onChange: (next: Values) => void;
  errors: FieldErrors;
  prefix?: string;
}

/** Draws every box in a form description, and shows each error under its own box. */
export function Boxes({ specs, values, onChange, errors, prefix = '' }: Props) {
  return specs
    .filter((s) => !s.when || s.when(values))
    .map((s) => (
      <Box
        key={s.name}
        spec={s}
        all={values}
        value={values[s.name]}
        set={(v) => onChange({ ...values, [s.name]: v })}
        errors={errors}
        path={prefix + s.name}
      />
    ));
}

interface BoxProps {
  spec: FieldSpec;
  all: Values;
  value: unknown;
  set: (v: unknown) => void;
  errors: FieldErrors;
  path: string;
}

function Box({ spec: s, all, value, set, errors, path }: BoxProps) {
  const id = useId();
  const error = errors[path];
  const shared = { id, 'aria-invalid': !!error, 'aria-describedby': error || s.hint ? `${id}-note` : undefined };
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const wrap = (box: ReactNode, group = false) => (
    <div className="field" role={group ? 'group' : undefined} aria-label={group ? s.label : undefined}>
      {group ? <span className="name">{s.label}</span> : <label htmlFor={id}>{s.label}</label>}
      {box}
      <Note id={`${id}-note`} error={error} hint={s.hint} />
    </div>
  );

  switch (s.type) {
    case 'text':
      return wrap(<input {...shared} value={text} onChange={(e) => set(e.target.value)} />);
    case 'password':
      return wrap(<input {...shared} type="password" autoComplete="new-password" value={text} onChange={(e) => set(e.target.value)} />);
    case 'textarea':
      return wrap(<textarea {...shared} rows={s.rows ?? 4} value={text} onChange={(e) => set(e.target.value)} />);
    case 'number':
      return wrap(
        <input
          {...shared}
          inputMode="decimal"
          defaultValue={text}
          onChange={(e) => set(e.target.value.trim() === '' ? null : Number(e.target.value))}
        />,
      );
    case 'money':
      return wrap(
        <input
          {...shared}
          inputMode="decimal"
          placeholder="₹"
          defaultValue={typeof value === 'number' ? (value / 100).toLocaleString('en-IN') : ''}
          onChange={(e) => set(toPaise(e.target.value) ?? null)}
        />,
      );
    case 'time':
      return wrap(
        <input
          {...shared}
          type="datetime-local"
          defaultValue={text ? localTime(text) : ''}
          onChange={(e) => set(e.target.value ? new Date(e.target.value).toISOString() : null)}
        />,
      );
    case 'toggle':
      return (
        <div className="field">
          <label className="tick">
            <input type="checkbox" checked={value === true} onChange={(e) => set(e.target.checked)} />
            <span>{s.label}</span>
          </label>
          <Note id={`${id}-note`} error={error} hint={s.hint} />
        </div>
      );
    case 'select': {
      const options = typeof s.options === 'function' ? s.options(all) : s.options;
      const known = options.some((o) => o.value === text);
      return wrap(
        <Select
          {...shared}
          value={known ? text : ''}
          onChange={(v) => set(v || null)}
          options={[...(s.empty !== undefined || !known ? [{ value: '', label: s.empty ?? 'Choose' }] : []), ...options]}
        />,
      );
    }
    case 'ticks': {
      const on = (value as string[] | undefined) ?? [];
      return wrap(
        <div className="ticks">
          {s.options.map((o) => (
            <label key={o.value} className="tick">
              <input
                type="checkbox"
                checked={on.includes(o.value)}
                onChange={(e) => set(e.target.checked ? [...on, o.value] : on.filter((x) => x !== o.value))}
              />
              {o.label}
            </label>
          ))}
        </div>,
        true,
      );
    }
    case 'lines':
      return wrap(
        <textarea
          {...shared}
          rows={Math.min(s.max, 7)}
          value={((value as string[] | undefined) ?? []).join('\n')}
          onChange={(e) => set(e.target.value.split('\n'))}
        />,
      );
    case 'image':
      return wrap(<PhotoBox value={value as Values | null} set={set} errors={errors} path={path} />, true);
    case 'group':
      return (
        <div className="group-box" role="group" aria-label={s.label}>
          <span className="title">{s.label}</span>
          {s.hint && <span className="quiet">{s.hint}</span>}
          <Boxes specs={s.fields} values={(value as Values | null) ?? {}} onChange={set} errors={errors} prefix={`${path}.`} />
          {error && <span className="wrong">{error}</span>}
        </div>
      );
    case 'list':
    case 'photos':
      return <Items spec={s} value={(value as Values[] | null) ?? []} set={set} errors={errors} path={path} />;
  }
}

function Note({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (!error && !hint) return null;
  return (
    <span id={id} className={error ? 'wrong' : 'hint'}>
      {error ?? hint}
    </span>
  );
}

const localTime = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** A list whose rows can be added, moved and removed. Photos are a list too, filled by uploading. */
function Items(p: { spec: FieldSpec & { type: 'list' | 'photos' }; value: Values[]; set: (v: Values[]) => void; errors: FieldErrors; path: string }) {
  const { spec: s, value, set, errors, path } = p;
  // Rows keep their own number, so a box never shows the text of the row that was above it.
  const [keys, setKeys] = useState(() => value.map((_, i) => i));
  const [next, setNext] = useState(value.length);
  const fields = s.fields ?? [];

  const add = (rows: Values[]) => {
    set([...value, ...rows]);
    setKeys([...keys, ...rows.map((_, i) => next + i)]);
    setNext(next + rows.length);
  };
  const move = (from: number, to: number) => {
    const swap = <T,>(list: T[]) => {
      const out = [...list];
      const [x] = out.splice(from, 1);
      out.splice(to, 0, x as T);
      return out;
    };
    set(swap(value));
    setKeys(swap(keys));
  };
  const drop = (i: number) => {
    set(value.filter((_, n) => n !== i));
    setKeys(keys.filter((_, n) => n !== i));
  };

  return (
    <div className="group-box" role="group" aria-label={s.label}>
      <span className="title">{s.label}</span>
      {s.hint && <span className="quiet">{s.hint}</span>}
      {value.map((row, i) => {
        const change = (v: Values) => set(value.map((x, n) => (n === i ? v : x)));
        const at = `${path}[${i}]`;
        const wrong = errors[at] ?? errors[`${at}.key`];
        const boxes = (
          <div className="cells">
            {s.type === 'photos' && (
              <Box
                spec={{ type: 'text', name: 'alt', label: 'What the photo shows' }}
                all={row}
                value={row.alt}
                set={(alt) => change({ ...row, alt })}
                errors={errors}
                path={`${at}.alt`}
              />
            )}
            <Boxes specs={fields} values={row} onChange={change} errors={errors} prefix={`${at}.`} />
          </div>
        );
        return (
          <div key={keys[i]} className="item">
            {s.type === 'photos' ? (
              <div className="with-photo">
                <Thumb url={row.url as string} />
                {boxes}
              </div>
            ) : (
              boxes
            )}
            {wrong && <span className="wrong">{wrong}</span>}
            <div className="move">
              <button type="button" className="btn outline small" disabled={i === 0} onClick={() => move(i, i - 1)}>
                Move up
              </button>
              <button type="button" className="btn outline small" disabled={i === value.length - 1} onClick={() => move(i, i + 1)}>
                Move down
              </button>
              <button type="button" className="btn small danger" onClick={() => drop(i)}>
                Remove
              </button>
            </div>
          </div>
        );
      })}
      {errors[path] && (
        <span className="wrong" role="alert">
          {errors[path]}
        </span>
      )}
      {value.length < s.max &&
        (s.type === 'photos' ? (
          <Upload many={s.max - value.length} label="Add photos" done={(found) => add(found.map((f) => ({ ...newItem(fields), role: 'gallery', ...f })))} />
        ) : (
          <div>
            <button type="button" className="btn outline small" onClick={() => add([newItem(fields)])}>
              {s.add}
            </button>
          </div>
        ))}
    </div>
  );
}

// A plain <img>: the photo may exist only in this browser until the form is saved.
function Thumb({ url }: { url?: string }) {
  return (
    <div className="photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" style={{ width: '100%', height: '100%' }} />}
    </div>
  );
}

function PhotoBox({ value, set, errors, path }: { value: Values | null; set: (v: unknown) => void; errors: FieldErrors; path: string }) {
  return (
    <div className="photo-field">
      <Thumb url={value?.url as string | undefined} />
      <div>
        <Upload many={1} label={value ? 'Replace photo' : 'Choose photo'} done={([f]) => set({ alt: value?.alt ?? '', ...f })} />
        {value && (
          <>
            <Box
              spec={{ type: 'text', name: 'alt', label: 'What the photo shows' }}
              all={value}
              value={value.alt}
              set={(alt) => set({ ...value, alt })}
              errors={errors}
              path={`${path}.alt`}
            />
            <div>
              <button type="button" className="btn small danger" onClick={() => set(null)}>
                Remove photo
              </button>
            </div>
          </>
        )}
        {errors[`${path}.key`] && <span className="wrong">{errors[`${path}.key`]}</span>}
      </div>
    </div>
  );
}

/** Sends photos straight from the browser to the photo storage, and hands back their keys. */
function Upload({ many, label, done }: { many: number; label: string; done: (found: { key: string; url: string }[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function one(file: File): Promise<{ key: string; url: string }> {
    const { data: body, errors } = check(zUploadIn, { mimeType: file.type, sizeBytes: file.size });
    if (errors)
      throw new Error(errors.mimeType ? `${file.name}: use a JPG, PNG, WebP or AVIF photo` : `${file.name} is larger than 15 MB`);
    const { data, error: refused } = await startUpload({ body: body as UploadIn });
    if (!data) throw new Error(Object.values(errorsFrom(refused))[0]);
    const sent = await fetch(data.url, { method: 'PUT', body: file, headers: data.headers });
    if (!sent.ok) throw new Error(`${file.name} could not be uploaded. Please try again`);
    return { key: data.key, url: URL.createObjectURL(file) };
  }

  return (
    <div>
      <span className="file">
        <span className="btn outline small">{busy ? 'Uploading' : label}</span>
        <input
          type="file"
          aria-label={label}
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple={many > 1}
          disabled={busy}
          onChange={async (e) => {
            const input = e.currentTarget;
            const files = [...(input.files ?? [])].slice(0, many);
            if (!files.length) return;
            setBusy(true);
            setError('');
            const results = await Promise.allSettled(files.map(one));
            const good = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
            const bad = results.find((r) => r.status === 'rejected');
            if (good.length) done(good);
            if (bad) setError(bad.reason instanceof Error ? bad.reason.message : 'The upload did not work');
            input.value = '';
            setBusy(false);
          }}
        />
      </span>
      {error && (
        <p className="wrong" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
