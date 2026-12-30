import type { CategoryOut } from '@/api/types.gen';
import { priceAfter } from '@/lib/format';
import type { Shape } from './shapes';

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
  /** Must be filled in. Known from the rules of the API, so only needed when it depends on other boxes. */
  must?: boolean | ((all: Values) => boolean);
  /** Rarely needed, so it is folded away under "More options". */
  more?: boolean;
}
export type FieldSpec = Common &
  (
    | { type: 'textarea'; tools?: 'title' | 'page'; keepEmpty?: boolean; rows?: number }
    | { type: 'text' | 'number' | 'money' | 'time' | 'toggle' | 'password'; keepEmpty?: boolean }
    | { type: 'select'; options: Option[] | ((all: Values) => Option[]); empty?: string }
    | { type: 'category'; rows: CategoryOut[] }
    /** Where a link goes: chosen from the shop's own pages, or typed. */
    | { type: 'place'; options: Option[] }
    | { type: 'ticks'; options: Option[] }
    /** One of the shop's pastel colours. `usual` is what it is until another one is chosen. */
    | { type: 'colour'; options: Option[]; usual: string }
    /** `shape` is the frame the photo gets in the shop. */
    | { type: 'image'; shape: Shape }
    | { type: 'photos'; max: number; fields?: FieldSpec[]; shape: Shape | ((row: Values) => Shape) }
    | { type: 'group'; fields: FieldSpec[] }
    /** `table` puts every row on one line, with the names of the boxes above the first. */
    | { type: 'list'; fields: FieldSpec[]; add: string; max: number; table?: boolean }
    /** A question with a few answers, all in view. */
    | { type: 'choice'; options: (Option & { note?: string })[] }
    | { type: 'lines'; max: number }
    /** An offer on the price in the box `on`, typed in rupees or as a percentage. */
    | { type: 'offer'; on: string; short?: boolean }
    /** A button for the pieces of the collection chosen in the box `of`, or of the new arrivals. They are saved at once. */
    | { type: 'pieces'; of: string; collections: Option[]; saved: () => void }
  );

/** In paise, or as a percentage of the usual price. */
export type Offer = number | null | undefined | { percent: number | null };

export function offerPaise(offer: Offer, price: number | null): number | null {
  if (typeof offer !== 'object' || offer === null) return offer ?? null;
  return offer.percent === null || price === null ? null : priceAfter(price, offer.percent);
}

export const newItem = (specs: FieldSpec[]): Values =>
  Object.fromEntries(
    specs.map((s) => [s.name, s.type === 'toggle' ? false : ['list', 'photos', 'ticks', 'lines'].includes(s.type) ? [] : null]),
  );

export const isEmpty = (v: unknown): boolean =>
  v === null || v === undefined || v === '' || (typeof v === 'object' && Object.values(v).every(isEmpty));

/** What is on the screen -> what the API expects: empty boxes become null, and empty groups disappear. */
export function toSend(specs: FieldSpec[], values: Values): Values {
  const out: Values = { ...values };
  for (const s of specs) {
    if (s.type === 'pieces') continue; // a button, not something to send
    const v = values[s.name];
    if (s.when && !s.when(values)) {
      if (s.type === 'select' || s.type === 'money' || s.type === 'time') out[s.name] = null;
    } else if (s.type === 'offer') out[s.name] = offerPaise(v as Offer, (values[s.on] as number | null | undefined) ?? null);
    else if (s.type === 'colour') out[s.name] = v ?? s.usual;
    else if (s.type === 'select' && typeof s.options === 'function')
      out[s.name] = s.options(values).some((o) => o.value === v) ? v : null;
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
