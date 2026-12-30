'use client';
import { type ReactNode, useContext, useId, useState } from 'react';
import type { FieldErrors } from '@/lib/forms';
import { toPaise } from '@/lib/format';
import { AdjustPhoto } from './AdjustPhoto';
import { CategoryBox } from './CategoryBox';
import { PiecesButton } from './PiecesButton';
import { PlaceBox } from './PlaceBox';
import { TextTools } from './TextTools';
import { OfferBox } from './OfferBox';
import { type FieldSpec, type Offer, type Values, isEmpty, newItem } from './fields';
import { Rules, isRequired } from './required';
import type { Shape } from './shapes';
import { type Sent, sendPhoto } from './upload';
import { Select } from '@/components/Select';
import { Star } from '@/components/Star';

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
  const rules = useContext(Rules);
  const must = isRequired(s, all, rules, path);
  const shared = { id, 'aria-required': must || undefined, 'aria-invalid': !!error, 'aria-describedby': error || s.hint ? `${id}-note` : undefined };
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const wrap = (box: ReactNode, group = false) => (
    <div className="field" role={group ? 'group' : undefined} aria-label={group ? s.label : undefined}>
      {group ? (
        <span className="name">
          {s.label}
          {must && <Star />}
        </span>
      ) : (
        <label htmlFor={id}>
          {s.label}
          {must && <Star />}
        </label>
      )}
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
      return wrap(
        <>
          {s.tools && <TextTools box={id} kind={s.tools} set={set} />}
          <textarea {...shared} rows={s.rows ?? 4} value={text} onChange={(e) => set(e.target.value)} />
        </>,
      );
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
    case 'place':
      return wrap(<PlaceBox shared={shared} label={s.label} options={s.options} value={text} set={set} />);
    case 'category':
      return <CategoryBox rows={s.rows} value={text || null} set={set} error={error} must={must} />;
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
    case 'offer':
      return (
        <OfferBox
          value={value as Offer}
          set={set}
          price={(all[s.on] as number | null | undefined) ?? null}
          error={error}
          label={s.short ? s.label : undefined}
        />
      );
    case 'choice':
      return wrap(
        <div className="choice">
          {s.options.map((o) => (
            <label key={o.value}>
              <input type="radio" name={id} checked={text === o.value} onChange={() => set(o.value)} />
              <span>
                {o.label}
                {o.note && <small>{o.note}</small>}
              </span>
            </label>
          ))}
        </div>,
        true,
      );
    case 'pieces':
      return wrap(
        <div>
          <PiecesButton collection={s.collections.find((c) => c.value === all[s.of])} saved={s.saved} />
        </div>,
        true,
      );
    case 'colour':
      return wrap(
        <div className="colours">
          {s.options.map((o) => (
            <label key={o.value}>
              <input type="radio" name={id} checked={(text || s.usual) === o.value} onChange={() => set(o.value)} />
              <span className="swatch" style={{ background: `var(--${o.value})` }} />
              {o.label}
            </label>
          ))}
        </div>,
        true,
      );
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
      return wrap(<PhotoBox shape={s.shape} value={value as Values | null} set={set} errors={errors} path={path} />, true);
    case 'group':
      return (
        <div className="group-box" role="group" aria-label={s.label}>
          <span className="title">
            {s.label}
            {must && <Star />}
          </span>
          {s.hint && <span className="quiet">{s.hint}</span>}
          {/* A group that may stay empty asks for nothing until something is written in it. */}
          <Rules.Provider value={must || !isEmpty(value) ? rules : undefined}>
            <Boxes specs={s.fields} values={(value as Values | null) ?? {}} onChange={set} errors={errors} prefix={`${path}.`} />
          </Rules.Provider>
          {error && <span className="wrong">{error}</span>}
        </div>
      );
    case 'list':
    case 'photos':
      return <Items spec={s} value={(value as Values[] | null) ?? []} set={set} errors={errors} path={path} must={must} />;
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
function Items(p: { spec: FieldSpec & { type: 'list' | 'photos' }; value: Values[]; set: (v: Values[]) => void; errors: FieldErrors; path: string; must: boolean }) {
  const { spec: s, value, set, errors, path } = p;
  // Rows keep their own number, so a box never shows the text of the row that was above it.
  const [keys, setKeys] = useState(() => value.map((_, i) => i));
  const [next, setNext] = useState(value.length);
  const fields = s.fields ?? [];
  const table = s.type === 'list' && s.table;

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
    <div className={`group-box ${table ? 'table' : ''}`} role="group" aria-label={s.label}>
      <span className="title">
        {s.label}
        {p.must && <Star />}
      </span>
      {s.hint && <span className="quiet">{s.hint}</span>}
      {value.map((row, i) => {
        const change = (v: Values) => set(value.map((x, n) => (n === i ? v : x)));
        const at = `${path}[${i}]`;
        const wrong = errors[at] ?? errors[`${at}.key`];
        const shape = s.type === 'photos' ? (typeof s.shape === 'function' ? s.shape(row) : s.shape) : undefined;
        const boxes = (
          <div className="cells">
            {s.type === 'photos' && (
              <Box
                spec={{ type: 'text', name: 'alt', label: 'What the photo shows', must: false }}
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
            {shape ? (
              <div className="with-photo">
                <Thumb url={row.url as string} shape={shape} />
                {boxes}
              </div>
            ) : (
              boxes
            )}
            {wrong && <span className="wrong">{wrong}</span>}
            <div className="move">
              {shape && <AdjustPhoto photo={row as unknown as Sent} shape={shape} done={(made) => change({ ...row, ...made })} />}
              <button type="button" className="btn outline small" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                {table ? '↑' : 'Move up'}
              </button>
              <button
                type="button"
                className="btn outline small"
                aria-label="Move down"
                disabled={i === value.length - 1}
                onClick={() => move(i, i + 1)}
              >
                {table ? '↓' : 'Move down'}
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
function Thumb({ url, shape }: { url?: string; shape: Shape }) {
  return (
    <div className={`photo ${shape.ratio > 1.5 ? 'wide' : ''}`} style={{ aspectRatio: shape.ratio }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" style={{ width: '100%', height: '100%' }} />}
    </div>
  );
}

function PhotoBox({ shape, value, set, errors, path }: { shape: Shape; value: Values | null; set: (v: unknown) => void; errors: FieldErrors; path: string }) {
  return (
    <div className="photo-field">
      <Thumb url={value?.url as string | undefined} shape={shape} />
      <div>
        <Upload many={1} label={value ? 'Replace photo' : 'Choose photo'} done={([f]) => set({ alt: value?.alt ?? '', ...f })} />
        {value && (
          <>
            <Box
              spec={{ type: 'text', name: 'alt', label: 'What the photo shows', must: false }}
              all={value}
              value={value.alt}
              set={(alt) => set({ ...value, alt })}
              errors={errors}
              path={`${path}.alt`}
            />
            <div className="move">
              <AdjustPhoto photo={value as unknown as Sent} shape={shape} done={(made) => set({ ...value, ...made })} />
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
function Upload({ many, label, done }: { many: number; label: string; done: (found: Sent[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
            const results = await Promise.allSettled(files.map(sendPhoto));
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
