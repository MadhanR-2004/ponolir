'use client';
import { type FormEvent, useRef, useState } from 'react';
import type { z } from 'zod';
import { type FieldErrors, check, errorsFrom } from './forms';

/** Checks a form with the API's own rules, sends it, and puts every error next to its field. */
export function useForm<S extends z.ZodType, R>(options: {
  schema: S;
  /** Turns what was typed into what the API expects. */
  read?: (form: FormData) => unknown;
  send: (body: z.output<S>) => Promise<{ data?: R; error?: unknown }>;
  done: (data: R | undefined, body: z.output<S>) => void;
}) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // a fast double click must not send twice

  function show(form: HTMLFormElement, found: FieldErrors) {
    setErrors(found);
    const first = Object.keys(found).map((name) => form.elements.namedItem(name)).find((x) => x instanceof HTMLElement);
    // A dropdown keeps its value in a hidden input, with the button right after it.
    const box = first instanceof HTMLInputElement && first.type === 'hidden' ? first.nextElementSibling : first;
    (box as HTMLElement | null | undefined)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    const form = e.currentTarget;
    const values = new FormData(form);
    const { data: body, errors: wrong } = check(options.schema, options.read?.(values) ?? Object.fromEntries(values));
    if (wrong) return show(form, wrong);
    sending.current = true;
    setBusy(true);
    setErrors({});
    try {
      const { data, error } = await options.send(body);
      if (error !== undefined) show(form, errorsFrom(error));
      else options.done(data, body);
    } catch {
      show(form, errorsFrom(undefined));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return { errors, busy, form: { onSubmit, noValidate: true } };
}
