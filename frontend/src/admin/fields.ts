/** Describes a form. One description gives the boxes, the empty values and what is sent. */
export type Values = Record<string, unknown>;
export interface Option {
  value: string;
  label: string;
}
interface Common {
  name: string;
  label: string;
  hint?: string;
  /** Shown only when this is true for what is filled in now. */
  when?: (all: Values) => boolean;
}
export type FieldSpec = Common &
  (
    | { type: 'text' | 'textarea' | 'number' | 'money' | 'time' | 'toggle' | 'password'; keepEmpty?: boolean; rows?: number }
    | { type: 'select'; options: Option[] | ((all: Values) => Option[]); empty?: string }
    | { type: 'ticks'; options: Option[] }
    | { type: 'image' }
    | { type: 'photos'; max: number; fields?: FieldSpec[] }
    | { type: 'group'; fields: FieldSpec[] }
    | { type: 'list'; fields: FieldSpec[]; add: string; max: number }
    | { type: 'lines'; max: number }
  );

export const newItem = (specs: FieldSpec[]): Values =>
  Object.fromEntries(
    specs.map((s) => [s.name, s.type === 'toggle' ? false : ['list', 'photos', 'ticks', 'lines'].includes(s.type) ? [] : null]),
  );

const isEmpty = (v: unknown): boolean =>
  v === null || v === undefined || v === '' || (typeof v === 'object' && Object.values(v).every(isEmpty));

/** What is on the screen -> what the API expects: empty boxes become null, and empty groups disappear. */
export function toSend(specs: FieldSpec[], values: Values): Values {
  const out: Values = { ...values };
  for (const s of specs) {
    const v = values[s.name];
    if (s.when && !s.when(values)) {
      if (s.type === 'select' || s.type === 'money' || s.type === 'time') out[s.name] = null;
    } else if (s.type === 'select' && typeof s.options === 'function')
      out[s.name] = s.options(values).some((o) => o.value === v) ? v : null; // 22K is dropped when gold becomes silver
    else if (s.type === 'group') out[s.name] = isEmpty(v) ? null : toSend(s.fields, v as Values);
    else if (s.type === 'list') out[s.name] = ((v as Values[]) ?? []).map((x) => toSend(s.fields, x));
    else if (s.type === 'photos') out[s.name] = ((v as Values[]) ?? []).map((x) => ({ ...toSend(s.fields ?? [], x), alt: x.alt ?? '' }));
    else if (s.type === 'image') out[s.name] = v ? { ...(v as Values), alt: (v as Values).alt ?? '' } : null;
    else if (s.type === 'lines') out[s.name] = ((v as string[]) ?? []).map((x) => x.trim()).filter(Boolean);
    else if (typeof v === 'string') out[s.name] = v.trim() || (('keepEmpty' in s && s.keepEmpty) ? '' : null);
    else if (v === undefined || v === null) out[s.name] = 'keepEmpty' in s && s.keepEmpty ? '' : v ?? null;
  }
  return out;
}
