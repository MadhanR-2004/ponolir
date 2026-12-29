import type { Metal, Purity } from '@/api/types.gen';

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** 3840000 paise -> '₹ 38,400' */
export function rupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return 'Price on request';
  return (paise % 100 ? exact : whole).format(paise / 100).replace('₹', '₹\u00a0'); // the space is in the design
}

/** '38,400' or '38400.50' typed by the admin -> paise. NaN when it is not an amount, undefined when empty. */
export function toPaise(text: string): number | undefined {
  const value = text.replace(/[₹,\s]/g, '');
  if (!value) return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return NaN;
  const [r, p = ''] = value.split('.');
  return Number(r) * 100 + Number(p.padEnd(2, '0'));
}

const METALS: Record<Metal, string> = { gold: 'Gold', silver: 'Silver', platinum: 'Platinum' };

/** 'gold', '22K' -> '22K Gold' */
export const metalName = (metal: Metal, purity?: Purity | null) => [purity, METALS[metal]].filter(Boolean).join(' ');
