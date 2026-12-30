import type { z } from 'zod';
import type { ErrorBody } from '@/api/types.gen';

/** One message for each wrong field. The empty name '' holds a message about the whole form. */
export type FieldErrors = Record<string, string>;

/** ['sizes', 0, 'quantity'] -> 'sizes[0].quantity', the same names the API uses. */
export function fieldName(path: PropertyKey[]): string {
  return path.reduce<string>(
    (out, part) => (typeof part === 'number' ? `${out}[${part}]` : out ? `${out}.${String(part)}` : String(part)),
    '',
  );
}

function message(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'invalid_type':
    case 'invalid_value':
      if (Number.isNaN(issue.input)) return 'Enter a number, for example 24500';
      if (typeof issue.input === 'number') return 'Enter a whole number';
      return issue.input === undefined || issue.input === null || issue.input === false
        ? 'This is required'
        : 'Choose one of the options';
    case 'too_small':
      if (issue.origin !== 'string') return `This must be ${issue.minimum} or more`;
      return Number(issue.minimum) <= 1 ? 'This is required' : `Use at least ${issue.minimum} characters`;
    case 'too_big':
      return issue.origin === 'string' ? `Use at most ${issue.maximum} characters` : `This must be ${issue.maximum} or less`;
    case 'invalid_format':
      return issue.format === 'email' ? 'Enter a valid email address' : 'This is not in the right format';
    default:
      return issue.message;
  }
}

/** Removes spaces around every text, and turns an empty text into "not filled in". */
export function clean(value: unknown): unknown {
  if (typeof value === 'string') return value.trim() || undefined;
  if (Array.isArray(value)) return value.map(clean);
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
  return value;
}

/** Checks a form before it is sent, with the rules generated from the API. `exact` keeps empty values as they are. */
export function check<T extends z.ZodType>(
  schema: T,
  values: unknown,
  exact = false,
): { data: z.output<T>; errors: null } | { data: null; errors: FieldErrors } {
  const result = schema.safeParse(exact ? values : clean(values), { reportInput: true });
  if (result.success) return { data: result.data, errors: null };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) errors[fieldName(issue.path)] ??= message(issue);
  return { data: null, errors };
}

/** The API checks everything again, and also rules between fields. Its answer is shown in the same places. */
export function errorsFrom(error: unknown): FieldErrors {
  const info = (error as Partial<ErrorBody> | undefined)?.error;
  if (!info) return { '': 'We could not reach the shop. Please try again' };
  return Object.keys(info.fields).length ? info.fields : { '': info.message };
}
