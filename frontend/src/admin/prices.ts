import type { ProductAdminOut } from '@/api/types.gen';
import type { FieldErrors } from '@/lib/forms';
import { type Offer, type Values, offerPaise } from './fields';

// Two answers that exist only in this form. The record itself holds just the prices.
export const hasSizes = (v: Values) => v.sized === 'yes';
export const bySize = (v: Values) => hasSizes(v) && v.pricing === 'own';
const rows = (v: Values) => (v.sizes as Values[] | undefined) ?? [];
export const hasOffer = (v: Values) =>
  (bySize(v) ? rows(v) : [v]).some(
    (x) => offerPaise(x.salePricePaise as Offer, (x.pricePaise as number | null) ?? null) !== null,
  );

/** A saved piece -> the form. When only some sizes have a price, the others show the price of the piece. */
export function toForm(p: ProductAdminOut): Values {
  const own = p.sizes.some((s) => s.pricePaise);
  const main = { pricePaise: p.pricePaise, salePricePaise: p.salePricePaise };
  return {
    ...p,
    sized: p.sizes.length ? 'yes' : 'no',
    pricing: own ? 'own' : 'same',
    sizes: own ? p.sizes.map((s) => (s.pricePaise ? s : { ...s, ...main })) : p.sizes,
  };
}

/** The form -> the record. With a price for each size, the piece itself gets the lowest one. */
export function toRecord({ sized, pricing, ...v }: Values): Values {
  const form = { sized, pricing, ...v };
  const price = (x: Values) => (x.salePricePaise ?? x.pricePaise ?? Infinity) as number;
  const sizes = !hasSizes(form)
    ? []
    : bySize(form)
      ? rows(v)
      : rows(v).map((s) => ({ ...s, pricePaise: null, salePricePaise: null }));
  const main = bySize(form) && sizes.length ? sizes.reduce((a, b) => (price(b) < price(a) ? b : a)) : v;
  return {
    ...v,
    sizes,
    pricePaise: main.pricePaise,
    salePricePaise: main.salePricePaise,
    quantity: sizes.length ? 0 : v.quantity, // the API adds up the sizes
    saleEndsAt: hasOffer(form) ? v.saleEndsAt : null,
  };
}

export function sizeRules(v: Values): FieldErrors {
  if (hasSizes(v) && !rows(v).length) return { sizes: 'Add at least one size, or choose "No, one size" above' };
  if (!bySize(v)) return {};
  return Object.fromEntries(
    rows(v).flatMap((s, i) =>
      s.pricePaise === null || s.pricePaise === undefined ? [[`sizes[${i}].pricePaise`, 'Give this size a price']] : [],
    ),
  );
}
