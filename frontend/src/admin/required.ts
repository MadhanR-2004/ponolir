import { createContext } from 'react';
import type { z } from 'zod';
import type { FieldSpec, Values } from './fields';

/** The rules of the form that is open. The boxes read them to know which of them must be filled in. */
export const Rules = createContext<z.ZodType | undefined>(undefined);

interface Inside {
  type: string;
  innerType?: z.ZodType;
  in?: z.ZodType;
  element?: z.ZodType;
  shape?: Record<string, z.ZodType>;
}
const inside = (schema: z.ZodType) => schema._zod.def as unknown as Inside;

function bare(schema: z.ZodType): z.ZodType {
  const next = inside(schema).innerType ?? inside(schema).in;
  return next ? bare(next) : schema;
}

/** The rule for one box: 'sizes[0].quantity' */
export function ruleFor(schema: z.ZodType | undefined, path: string): z.ZodType | undefined {
  return path
    .split(/[.[\]]+/)
    .filter(Boolean)
    .reduce<z.ZodType | undefined>((at, key) => {
      if (!at) return undefined;
      const { element, shape } = inside(bare(at));
      return /^\d+$/.test(key) ? element : shape?.[key];
    }, schema);
}

/** Must this box be filled in? Yes when the API refuses it empty. `must` in the description decides when the rule depends on other boxes. */
export function isRequired(s: FieldSpec, all: Values, schema: z.ZodType | undefined, path: string): boolean {
  if (s.must !== undefined) return typeof s.must === 'function' ? s.must(all) : s.must;
  if (['toggle', 'colour', 'choice', 'pieces'].includes(s.type)) return false; // these always have an answer
  const rule = ruleFor(schema, path);
  if (!rule) return false;
  const empty = ['list', 'photos', 'ticks', 'lines'].includes(s.type) ? [] : 'keepEmpty' in s && s.keepEmpty ? '' : null;
  return !rule.safeParse(empty).success;
}
