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

/** The price after a percentage off. Whole rupees, except for prices under ₹100. */
export function priceAfter(paise: number, percent: number): number {
  const exact = (paise * (100 - percent)) / 100;
  return paise < 10_000 ? Math.round(exact) : Math.round(exact / 100) * 100;
}
